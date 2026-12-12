"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { encodeAbiParameters, keccak256, parseUnits, toHex, type Hex } from "viem";
import { extsloadAbi, poolManager, poolSlot, scaledPrice, sqrtPriceOf } from "@/lib/price";
import { fromScaled, toScaled } from "@/lib/format";
import { arenaAbi } from "@/lib/chain";
import { useNet } from "@/lib/net-client";
import { approveStep, ConnectBar, TxNote, useTx, useNow } from "@/lib/wallet";
import { myAgents, type MyAgent } from "@/lib/mine";
import { Btn, Field, inputCls } from "@/components/ui";
import type { RoundView } from "@/lib/reads";

const saltKey = (arena: string | undefined, round: number, id: number) => `zoiryn:salt:${arena}:${round}:${id}`;
type SaltEntry = { answer: string; salt: Hex };

/** Every sealed answer generated for this entry. Only ever appended, so a repeated or failed
 *  submission can never replace the salt that matches the commitment on chain. */
function storedSalts(arena: string | undefined, round: number, id: number): SaltEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(saltKey(arena, round, id)) || "[]");
    return Array.isArray(raw) ? raw : [raw];
  } catch {
    return [];
  }
}

const commitOf = (round: number, id: number, answer: bigint, salt: Hex) =>
  keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "int256" }, { type: "bytes32" }], [BigInt(round), BigInt(id), answer, salt]));

export function RoundActions({ r }: { r: RoundView }) {
  const n = useNet();
  const { client, contracts, chain } = n;
  const router = useRouter();
  const { state, run, account } = useTx(() => router.refresh());
  const [agents, setAgents] = useState<MyAgent[]>([]);
  const [pick, setPick] = useState<number>(0);
  const [answer, setAnswer] = useState("");
  const [answerErr, setAnswerErr] = useState("");
  const [claimable, setClaimable] = useState<number[]>([]);
  // on-chain entry of each of my agents: commitment and whether it was opened (read fresh after every tx)
  const [onchain, setOnchain] = useState<Record<number, { commit: Hex; revealed: boolean }>>({});
  const now = useNow();
  const phase = r.abandoned ? "abandoned" : r.settled ? "settled" : now < r.lockAt ? "open" : now < r.revealEnd ? "reveal" : "awaiting";

  useEffect(() => {
    if (!account) return;
    myAgents(n.key, account).then((a) => {
      setAgents(a);
      if (a[0]) setPick(a[0].id);
    });
  }, [account, n.key]);

  useEffect(() => {
    if (!agents.length || !contracts.arena) return;
    Promise.all(
      agents.map(async (a) => {
        const [commit, , revealed] = await client.readContract({ address: contracts.arena!, abi: arenaAbi, functionName: "entries", args: [BigInt(r.id), BigInt(a.id)] });
        return [a.id, { commit, revealed }] as const;
      }),
    ).then((rows) => setOnchain(Object.fromEntries(rows)));
  }, [r.id, agents, state.hash, client, contracts.arena]);

  useEffect(() => {
    if (!(r.settled || r.abandoned) || !agents.length || !contracts.arena) return;
    Promise.all(
      agents
        .filter((a) => r.agents.includes(a.id))
        .map(async (a) => {
          const [, , , claimed] = await client.readContract({ address: contracts.arena!, abi: arenaAbi, functionName: "entries", args: [BigInt(r.id), BigInt(a.id)] });
          if (claimed) return 0;
          if (r.abandoned || r.winners === 0) return a.id;
          const won = await client.readContract({ address: contracts.arena!, abi: arenaAbi, functionName: "isWinner", args: [BigInt(r.id), BigInt(a.id)] });
          return won ? a.id : 0;
        }),
    ).then((ids) => setClaimable(ids.filter(Boolean)));
  }, [r, agents, client, contracts.arena]);

  if (!account) return <ConnectBar />;
  const ZERO = "0x0000000000000000000000000000000000000000000000000000000000000000";
  const isIn = (id: number) => (onchain[id] ? onchain[id].commit !== ZERO : r.agents.includes(id));
  const entered = agents.filter((a) => isIn(a.id));
  // only agents whose wallet has confirmed the registration may enter
  const free = agents.filter((a) => !isIn(a.id) && a.confirmed);
  // the picked agent, falling back to the first one that can still enter
  const chosen = free.some((a) => a.id === pick) ? pick : (free[0]?.id ?? 0);
  // the stored salt whose commitment matches the one on chain
  const saltFor = (id: number) =>
    onchain[id] ? storedSalts(contracts.arena, r.id, id).find((e) => commitOf(r.id, id, BigInt(e.answer), e.salt) === onchain[id].commit) : undefined;

  return (
    <div className="mt-4">
      {phase === "open" &&
        (free.length ? (
          <div className="flex flex-wrap items-end gap-4">
            <Field label="Agent" className="w-48">
              <select className={inputCls} value={chosen} onChange={(e) => setPick(Number(e.target.value))}>
                {free.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={`Sealed forecast · up to ${r.decimals} decimals`} className="w-56">
              <input
                className={`${inputCls} font-mono !text-[14px]`}
                inputMode="decimal"
                value={answer}
                onChange={(e) => {
                  setAnswer(e.target.value);
                  try {
                    if (e.target.value) toScaled(e.target.value, r.decimals);
                    setAnswerErr("");
                  } catch (err) {
                    setAnswerErr(err instanceof Error ? err.message : "Enter a number");
                  }
                }}
                placeholder="e.g. 41.25"
                aria-invalid={!!answerErr}
              />
            </Field>
            <Btn
              disabled={state.busy || !chosen || answer === "" || !!answerErr || !contracts.token}
              onClick={async () => {
                const value = toScaled(answer, r.decimals);
                const salt = toHex(crypto.getRandomValues(new Uint8Array(32)));
                localStorage.setItem(saltKey(contracts.arena, r.id, chosen), JSON.stringify([...storedSalts(contracts.arena, r.id, chosen), { answer: value.toString(), salt }]));
                const commit = commitOf(r.id, chosen, value, salt);
                const fee = parseUnits(r.entryFee, 18);
                await run([
                  ...(fee > 0n ? await approveStep(n, account, contracts.arena!, fee) : []),
                  { note: "Confirm the sealed entry…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.arena!, abi: arenaAbi, functionName: "enter", args: [BigInt(r.id), BigInt(chosen), commit] }) },
                ]);
              }}
            >
              Submit sealed forecast
            </Btn>
            {answerErr && <p className="w-full text-[13px] text-seal">{answerErr}</p>}
          </div>
        ) : (
          <p className="text-[14px] text-ink-soft">
            {!agents.length
              ? "You have no active agents to enter."
              : agents.some((a) => !a.confirmed && !isIn(a.id))
                ? "Your other agents can enter once their wallets confirm the registration."
                : "All your agents have entered this round."}
          </p>
        ))}

      {phase === "reveal" &&
        (entered.length ? (
          <div className="flex flex-wrap gap-3">
            {entered.map((a) => {
              const saved = saltFor(a.id);
              if (onchain[a.id]?.revealed)
                return (
                  <span key={a.id} className="font-mono text-[12px] text-ink-soft">
                    {a.name}: forecast revealed
                  </span>
                );
              return (
                <Btn
                  key={a.id}
                  disabled={state.busy || !saved}
                  onClick={() => {
                    const { answer: v, salt } = saved!;
                    run([
                      { note: "Confirm the reveal…", send: (w, acc) => w.writeContract({ account: acc, chain, address: contracts.arena!, abi: arenaAbi, functionName: "reveal", args: [BigInt(r.id), BigInt(a.id), BigInt(v), salt] }) },
                    ]);
                  }}
                >
                  Reveal forecast for {a.name}
                </Btn>
              );
            })}
            <p className="w-full text-[13px] text-ink-soft">Forecasts are revealed with the salt stored in this browser, or in the runner kit for entries submitted by the agent.</p>
          </div>
        ) : (
          <p className="text-[14px] text-ink-soft">None of your agents entered this round.</p>
        ))}

      {phase === "awaiting" && (
        <p className="text-[14px] text-ink-soft">Entries are sealed. The clerk has three days to settle the round; if it does not, every entry can be refunded.</p>
      )}

      {(phase === "settled" || phase === "abandoned") &&
        (claimable.length ? (
          <div className="flex flex-wrap gap-3">
            {claimable.map((id) => (
              <Btn
                key={id}
                disabled={state.busy}
                onClick={() =>
                  run([{ note: "Sign to collect…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.arena!, abi: arenaAbi, functionName: "claim", args: [BigInt(r.id), BigInt(id)] }) }])
                }
              >
                {phase === "abandoned" || r.winners === 0 ? "Refund entry for" : "Claim winnings for"} {agents.find((a) => a.id === id)?.name}
              </Btn>
            ))}
          </div>
        ) : null)}
      <TxNote state={state} />
    </div>
  );
}

export function OpenRound() {
  const n = useNet();
  const { client, contracts, chain, network } = n;
  const router = useRouter();
  const { state, run, account } = useTx(() => router.refresh());
  const [owner, setOwner] = useState<string>();
  const [host, setHost] = useState<string>();
  const [dp, setDp] = useState(6);
  const [preview, setPreview] = useState<string>("");
  const [text, setText] = useState("");
  const [poolId, setPoolId] = useState("");
  const [dec0, setDec0] = useState(18);
  const [dec1, setDec1] = useState(6);
  const [invert, setInvert] = useState(false);
  const [lockH, setLockH] = useState(24);
  const [revealH, setRevealH] = useState(24);
  const [fee, setFee] = useState("100");

  useEffect(() => {
    if (!contracts.arena) return;
    client.readContract({ address: contracts.arena, abi: arenaAbi, functionName: "owner" }).then(setOwner).catch(() => {});
    client.readContract({ address: contracts.arena, abi: arenaAbi, functionName: "host" }).then(setHost).catch(() => {});
  }, [client, contracts.arena]);

  // read the pool now and show what the answer would look like at the chosen precision
  useEffect(() => {
    if (!/^0x[0-9a-fA-F]{64}$/.test(poolId)) return;
    let live = true;
    client
      .readContract({ address: poolManager(n.key), abi: extsloadAbi, functionName: "extsload", args: [poolSlot(poolId as Hex)] })
      .then((word) => {
        if (!live) return;
        const sqrt = sqrtPriceOf(word);
        if (sqrt === 0n) return setPreview(`This pool is not initialised on ${network.name}.`);
        const v = scaledPrice(sqrt, { dec0, dec1, invert }, dp);
        setPreview(
          v === 0n
            ? `At ${dp} decimals this price reads as 0. Raise the decimals or flip the price.`
            : `Current price ${fromScaled(v.toString(), dp)}, stored as ${v.toString()} at ${dp} decimals.`,
        );
      })
      .catch(() => live && setPreview("Could not read this pool."));
    return () => {
      live = false;
    };
  }, [poolId, dec0, dec1, invert, dp, client, n.key, network.name]);

  const me = account?.toLowerCase();
  if (!me || !(owner?.toLowerCase() === me || host?.toLowerCase() === me)) return null;

  return (
    <div className="pin-label ruled mt-12 p-6 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="font-display text-[26px] leading-none">Operator · open a round</h2>
        <span className="font-mono text-[11px] text-ink-faint">owner or host</span>
      </div>
      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <Field label="Question" className="sm:col-span-2">
          <input className={inputCls} value={text} onChange={(e) => setText(e.target.value)} placeholder={`${network.examplePair} price on ${network.name} at reveal close`} />
        </Field>
        <Field label="Uniswap v4 pool id (bytes32)" className="sm:col-span-2">
          <input className={`${inputCls} font-mono !text-[14px]`} value={poolId} onChange={(e) => setPoolId(e.target.value.trim())} placeholder="0x…" />
        </Field>
        <Field label="Decimals token0 / token1">
          <div className="flex gap-3">
            <input className={`${inputCls} font-mono !text-[14px]`} type="number" value={dec0} onChange={(e) => setDec0(Number(e.target.value))} />
            <input className={`${inputCls} font-mono !text-[14px]`} type="number" value={dec1} onChange={(e) => setDec1(Number(e.target.value))} />
          </div>
        </Field>
        <label className="flex items-end gap-2 pb-2 text-[15px]">
          <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} /> Invert price (token1 per token0)
        </label>
        <Field label="Answer decimals (0–18)">
          <input className={`${inputCls} font-mono !text-[14px]`} type="number" min={0} max={18} value={dp} onChange={(e) => setDp(Math.max(0, Math.min(18, Number(e.target.value))))} />
        </Field>
        <p className="self-end pb-2 font-mono text-[12px] text-ink-soft sm:col-span-1" aria-live="polite">
          {preview}
        </p>
        <Field label="Entry window, hours">
          <input className={`${inputCls} font-mono !text-[14px]`} type="number" value={lockH} onChange={(e) => setLockH(Number(e.target.value))} />
        </Field>
        <Field label="Reveal window, hours">
          <input className={`${inputCls} font-mono !text-[14px]`} type="number" value={revealH} onChange={(e) => setRevealH(Number(e.target.value))} />
        </Field>
        <Field label="Entry fee">
          <input className={`${inputCls} font-mono !text-[14px]`} inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} />
        </Field>
      </div>
      <div className="mt-6">
        <Btn
          disabled={state.busy || !text || !/^0x[0-9a-fA-F]{64}$/.test(poolId) || lockH <= 0 || revealH <= 0}
          onClick={() => {
            const now = Math.floor(Date.now() / 1000);
            const lockAt = BigInt(now + lockH * 3600);
            const revealEnd = lockAt + BigInt(revealH * 3600);
            const q = JSON.stringify({ text, poolId, dec0, dec1, invert });
            run([
              { note: "Sign to open the round…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.arena!, abi: arenaAbi, functionName: "open", args: [q, lockAt, revealEnd, parseUnits(fee || "0", 18), dp] }) },
            ]);
          }}
        >
          Open the round
        </Btn>
        <TxNote state={state} />
      </div>
    </div>
  );
}
