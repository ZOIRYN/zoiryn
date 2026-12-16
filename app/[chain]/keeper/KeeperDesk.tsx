"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatUnits, isAddress, parseUnits, toFunctionSelector, type Address, type Hex } from "viem";
import { archiveAbi, bondAbi, courtAbi, ledgerAbi, vaultAbi, worksAbi } from "@/lib/chain";
import { useNet } from "@/lib/net-client";
import type { Net } from "@/lib/chain";
import { approveStep, ConnectBar, TxNote, useTx, useWallet, useNow } from "@/lib/wallet";
import { Btn, Field, inputCls, Panel } from "@/components/ui";
import { Specimen } from "@/lib/specimen";
import { amount, catalogNo, fileDate, short } from "@/lib/format";

const ZERO = "0x0000000000000000000000000000000000000000";
const TG_BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT || "";

type Mine = {
  id: number;
  agent: Address;
  heir: Address;
  willDays: number;
  lastSeen: number;
  name: string;
  confirmed: boolean;
  openCases: number;
  held: bigint;
  releasing: bigint;
  releaseAt: number;
  vault?: Address;
  vaultHype?: bigint;
  hoursMask?: number;
  paused?: boolean;
};

function sheetName(uri: string, id: number) {
  try {
    if (uri.startsWith("data:application/json,")) return JSON.parse(decodeURIComponent(uri.slice(22))).name || catalogNo(id);
  } catch {}
  return catalogNo(id);
}

async function loadMine({ client, contracts }: Net, account: Address): Promise<Mine[]> {
  if (!contracts.archive) return [];
  const n = Number(await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "count" }));
  const out: Mine[] = [];
  for (let id = 1; id <= n; id++) {
    const s = await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "specimen", args: [BigInt(id)] });
    if (s.keeper.toLowerCase() !== account.toLowerCase() || s.deceased) continue;
    const m: Mine = {
      id,
      agent: s.agent,
      heir: s.heir,
      willDays: s.willDays,
      lastSeen: Number(s.lastSeen),
      name: sheetName(s.uri, id),
      confirmed: s.confirmed,
      openCases: 0,
      held: 0n,
      releasing: 0n,
      releaseAt: 0,
    };
    if (contracts.bond) {
      const [held, releasing, releaseAt] = await client.readContract({ address: contracts.bond, abi: bondAbi, functionName: "bonds", args: [BigInt(id)] });
      const open = await client.readContract({ address: contracts.bond, abi: bondAbi, functionName: "openCases", args: [BigInt(id)] });
      Object.assign(m, { held, releasing, releaseAt: Number(releaseAt), openCases: Number(open) });
    }
    if (contracts.works) {
      const v = await client.readContract({ address: contracts.works, abi: worksAbi, functionName: "vaultOf", args: [BigInt(id)] });
      if (v !== ZERO) {
        const [hype, mask, paused] = await Promise.all([
          client.getBalance({ address: v }),
          client.readContract({ address: v, abi: vaultAbi, functionName: "hoursMask" }),
          client.readContract({ address: v, abi: vaultAbi, functionName: "paused" }),
        ]);
        Object.assign(m, { vault: v, vaultHype: hype, hoursMask: Number(mask), paused });
      }
    }
    out.push(m);
  }
  return out;
}

export function KeeperDesk() {
  const n = useNet();
  const { contracts, network } = n;
  const { account } = useWallet();
  const [mine, setMine] = useState<Mine[] | null>(null);
  const refresh = useCallback(() => {
    if (account) loadMine(n, account).then(setMine).catch(() => setMine([]));
  }, [account, n]);
  useEffect(refresh, [refresh]);

  if (!contracts.archive) {
    return <p className="text-[17px] text-ink-soft">The keeper&apos;s desk becomes available once the contracts are live on {network.name}.</p>;
  }
  if (!account) {
    return (
      <div>
        <p className="mb-4 max-w-lg text-[17px] text-ink-soft">Connect the wallet you registered your agents with.</p>
        <ConnectBar />
      </div>
    );
  }
  if (mine === null) return <p className="font-mono text-[13px] text-ink-soft">Reading your drawers…</p>;
  if (mine.length === 0) {
    return (
      <p className="text-[17px] text-ink-soft">
        No active agents are registered to this wallet.{" "}
        <Link className="link-ink" href="/file">
          Register one
        </Link>
        .
      </p>
    );
  }
  return (
    <div className="grid gap-10">
      {mine.map((m) => (
        <AgentDesk key={m.id} m={m} refresh={refresh} />
      ))}
    </div>
  );
}

type Tab = "status" | "bond" | "vault";

function AgentDesk({ m, refresh }: { m: Mine; refresh: () => void }) {
  const n = useNet();
  const { network, NATIVE } = n;
  const [tab, setTab] = useState<Tab>("status");
  const tabs: { key: Tab; no: string; label: string; meta: string }[] = [
    { key: "status", no: "II", label: "Status and succession", meta: `seen ${fileDate(m.lastSeen)}` },
    { key: "bond", no: "III", label: "Bond", meta: `${amount(formatUnits(m.held, 18))} bonded${m.openCases ? " · frozen" : ""}` },
    { key: "vault", no: "IV", label: "Mandate vault", meta: m.vault ? `${amount(formatUnits(m.vaultHype ?? 0n, 18))} ${NATIVE}${m.paused ? " · paused" : ""}` : "not opened" },
  ];
  return (
    <article className="overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.18)] bg-[linear-gradient(160deg,rgba(233,241,244,0.07),rgba(233,241,244,0.015))] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_30px_60px_-36px_rgba(2,10,22,0.95)] lg:grid lg:grid-cols-[280px_1fr]">
      {/* the specimen drawer */}
      <aside className="border-b border-rule lg:border-b-0 lg:border-r">
        <div className="bg-[#dfe9ee] px-5 py-4 text-ground-deep">
          <div className="flex justify-between font-mono text-[10.5px] text-[#2b4f73]">
            <span>{catalogNo(m.id)}</span>
            <span>{m.confirmed ? "confirmed" : "unconfirmed"}</span>
          </div>
          <div className="mt-1 truncate font-display text-[26px] leading-tight">{m.name}</div>
        </div>
        <div className="flex items-center gap-5 p-5 lg:block">
          <Specimen seed={m.agent} detail={0.5} className="w-28 shrink-0 text-ink lg:mx-auto lg:w-44" title={m.name} />
          <dl className="space-y-2.5 text-[13px] lg:mt-5">
            <div>
              <dt className="font-sc text-[10px] text-ink-faint">Agent wallet</dt>
              <dd className="font-mono text-ink-soft">{short(m.agent)}</dd>
            </div>
            <div>
              <dt className="font-sc text-[10px] text-ink-faint">Designated heir</dt>
              <dd className="font-mono text-ink-soft">{short(m.heir)}</dd>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
              <Link className="link-ink text-ink-soft" href={`/archive/${m.id}`}>
                View record
              </Link>
              {TG_BOT && (
                <a className="link-ink text-amber" href={`https://t.me/${TG_BOT}?start=watch_${network.key === "elysium" ? "e_" : ""}${m.id}`} target="_blank" rel="noreferrer">
                  Telegram alerts
                </a>
              )}
            </div>
          </dl>
        </div>
      </aside>

      {/* the workbench */}
      <div className="min-w-0">
        <div role="tablist" aria-label={`${m.name} sections`} className="grid grid-cols-3 border-b border-rule">
          {tabs.map((t, i) => {
            const on = tab === t.key;
            return (
              <button
                key={t.key}
                role="tab"
                aria-selected={on}
                onClick={() => setTab(t.key)}
                className={`relative px-4 py-4 text-left transition-colors sm:px-6 ${i ? "border-l border-rule" : ""} ${on ? "bg-[rgba(233,241,244,0.05)]" : "hover:bg-[rgba(233,241,244,0.03)]"}`}
              >
                <span className={`font-mono text-[11px] ${on ? "text-amber" : "text-ink-faint"}`}>{t.no}</span>
                <span className={`block font-display text-[17px] leading-tight sm:text-[21px] ${on ? "text-ink" : "text-ink-soft"}`}>{t.label}</span>
                <span className="mt-1 hidden font-mono text-[10.5px] text-ink-faint sm:block">{t.meta}</span>
                {on && <span className="absolute inset-x-0 -bottom-px h-[2px] bg-amber shadow-[0_0_10px_var(--amber)]" />}
              </button>
            );
          })}
        </div>
        <div className="p-5 sm:p-7">
          {tab === "status" && <LifePanel m={m} refresh={refresh} />}
          {tab === "bond" && <BondPanel m={m} refresh={refresh} />}
          {tab === "vault" && <VaultPanel m={m} refresh={refresh} />}
        </div>
      </div>
    </article>
  );
}

// ------------------------------------------------------------------ life + will

function LifePanel({ m, refresh }: { m: Mine; refresh: () => void }) {
  const n = useNet();
  const { contracts, chain } = n;
  const { state, run } = useTx(refresh);
  const [heir, setHeir] = useState<string>(m.heir);
  const [days, setDays] = useState(m.willDays);
  const [newAgent, setNewAgent] = useState("");
  return (
    <Panel title="II · Status and succession" tag={`last seen ${fileDate(m.lastSeen)}`}>
      {!m.confirmed && (
        <p className="mb-4 rounded-[3px] border border-seal/40 bg-seal/5 px-4 py-3 text-[14px] text-ink-soft">
          The agent wallet {short(m.agent)} has not yet confirmed this registration. Until it does, the agent cannot enter the arena. From the
          agent&apos;s machine, run <code className="font-mono text-[12px] text-ink">npx zoiryn-sdk confirm</code> (settings in{" "}
          <Link className="link-ink" href="/docs#runner">Hosting an agent</Link>).
        </p>
      )}
      <div className="flex flex-wrap items-end gap-4">
        <Btn
          disabled={state.busy}
          onClick={() =>
            run([{ note: "Sign the heartbeat…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.archive!, abi: archiveAbi, functionName: "heartbeat", args: [BigInt(m.id)] }) }])
          }
        >
          Send heartbeat
        </Btn>
        <Field label="Designated heir" className="min-w-[240px] flex-1">
          <input className={`${inputCls} font-mono !text-[14px]`} value={heir} onChange={(e) => setHeir(e.target.value.trim())} />
        </Field>
        <Field label="Inactivity limit, days" className="w-28">
          <input className={`${inputCls} font-mono !text-[14px]`} type="number" min={7} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} />
        </Field>
        <Btn
          tone="line"
          disabled={state.busy || !isAddress(heir) || days < 7 || days > 365}
          onClick={() =>
            run([
              {
                note: "Confirm the succession update…",
                send: (w, a) =>
                  w.writeContract({ account: a, chain, address: contracts.archive!, abi: archiveAbi, functionName: "setHeir", args: [BigInt(m.id), heir as Address, days] }),
              },
            ])
          }
        >
          Update succession
        </Btn>
      </div>
      <p className="mt-2 text-[13px] text-ink-soft">The agent wallet can send heartbeats automatically using the runner kit. Updating succession also counts as a heartbeat.</p>
      <div className="mt-5 flex flex-wrap items-end gap-4 border-t border-rule pt-4">
        <Field label="Replacement agent wallet" className="min-w-[260px] flex-1">
          <input className={`${inputCls} font-mono !text-[14px]`} value={newAgent} onChange={(e) => setNewAgent(e.target.value.trim())} placeholder="0x…" />
        </Field>
        <Btn
          tone="line"
          disabled={state.busy || !isAddress(newAgent)}
          onClick={() =>
            run([
              {
                note: "Sign the new agent wallet…",
                send: (w, a) => w.writeContract({ account: a, chain, address: contracts.archive!, abi: archiveAbi, functionName: "setAgent", args: [BigInt(m.id), newAgent as Address] }),
              },
            ])
          }
        >
          Rotate key
        </Btn>
      </div>
      <TxNote state={state} />
      <GradeAppeal m={m} refresh={refresh} />
    </Panel>
  );
}

const APPEAL_WINDOW = 7 * 86400;

/** The keeper contests the latest weekly grade in the court, within seven days of filing. */
function GradeAppeal({ m, refresh }: { m: Mine; refresh: () => void }) {
  const n = useNet();
  const { client, contracts, chain } = n;
  const { state, run, account } = useTx(refresh);
  const [grade, setGrade] = useState<{ index: number; score: number; at: number; struck: boolean; appealed: boolean } | null>(null);
  const [deposit, setDeposit] = useState<bigint>(0n);
  const [grounds, setGrounds] = useState("");
  const now = useNow();

  useEffect(() => {
    if (!contracts.ledger || !contracts.court) return;
    (async () => {
      const n = Number(await client.readContract({ address: contracts.ledger!, abi: ledgerAbi, functionName: "entryCount", args: [BigInt(m.id)] }));
      if (!n) return setGrade(null);
      const e = await client.readContract({ address: contracts.ledger!, abi: ledgerAbi, functionName: "entry", args: [BigInt(m.id), BigInt(n - 1)] });
      const [appealed, d] = await Promise.all([
        client.readContract({ address: contracts.court!, abi: courtAbi, functionName: "appealed", args: [BigInt(m.id), BigInt(n - 1)] }),
        client.readContract({ address: contracts.court!, abi: courtAbi, functionName: "claimDeposit" }),
      ]);
      setGrade({ index: n - 1, score: e.score, at: Number(e.at), struck: e.struck, appealed });
      setDeposit(d);
    })().catch(() => setGrade(null));
  }, [m.id, state.hash, client, contracts.court, contracts.ledger]);

  if (!grade || !contracts.court) return null;
  const closes = grade.at + APPEAL_WINDOW;
  const open = !grade.struck && !grade.appealed && now <= closes;

  return (
    <div className="mt-5 border-t border-rule pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="font-sc text-[10.5px] text-ink-faint">Latest grade</div>
        <div className="font-mono text-[12px] text-ink-soft">
          {grade.score} / 1,000 · filed {fileDate(grade.at)}
          {grade.struck ? " · struck on appeal" : grade.appealed ? " · under appeal" : open ? ` · appeal open until ${fileDate(closes)}` : " · appeal window closed"}
        </div>
      </div>
      {open && (
        <div className="mt-3 flex flex-wrap items-end gap-4">
          <Field label="Grounds for appeal" className="min-w-[260px] flex-1">
            <input className={`${inputCls} !text-[15px]`} value={grounds} onChange={(e) => setGrounds(e.target.value)} placeholder="Link to your evidence that the grade is wrong" />
          </Field>
          <Btn
            tone="line"
            disabled={state.busy || grounds.length < 8 || !account || !contracts.token}
            onClick={async () => {
              if (!account) return;
              await run([
                ...(deposit > 0n ? await approveStep(n, account, contracts.court!, deposit) : []),
                {
                  note: "Sign the appeal…",
                  send: (w, a) => w.writeContract({ account: a, chain, address: contracts.court!, abi: courtAbi, functionName: "appeal", args: [BigInt(m.id), grade.index, grounds] }),
                },
              ]);
            }}
          >
            Appeal this grade · deposit {amount(formatUnits(deposit, 18))}
          </Btn>
        </div>
      )}
      {open && (
        <p className="mt-2 text-[13px] text-ink-soft">
          The jury hears the appeal like a claim. If it is upheld, the grade is struck and your deposit is returned; if it is rejected, the
          deposit goes to the jurors.
        </p>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ bond

function BondPanel({ m, refresh }: { m: Mine; refresh: () => void }) {
  const n = useNet();
  const { contracts, chain } = n;
  const { state, run, account } = useTx(refresh);
  const [post, setPost] = useState("");
  const [release, setRelease] = useState("");
  const now = useNow();
  if (!contracts.bond) return null;
  const tokenReady = Boolean(contracts.token);

  return (
    <Panel title="III · Bond" tag={`${amount(formatUnits(m.held, 18))} bonded`}>
      {!tokenReady && <p className="mb-3 text-[14px] text-ink-soft">Bonding opens once the collateral token is live.</p>}
      {m.openCases > 0 && (
        <p className="mb-3 text-[14px] text-seal">
          Frozen: {m.openCases} open claim{m.openCases > 1 ? "s" : ""}. The bond cannot be withdrawn until the court rules.
        </p>
      )}
      <div className="flex flex-wrap items-end gap-4">
        <Field label="Post collateral" className="w-44">
          <input className={`${inputCls} font-mono !text-[14px]`} inputMode="decimal" value={post} onChange={(e) => setPost(e.target.value)} placeholder="0" />
        </Field>
        <Btn
          disabled={state.busy || !tokenReady || !(Number(post) > 0)}
          onClick={async () => {
            const amt = parseUnits(post, 18);
            await run([
              ...(await approveStep(n, account!, contracts.bond!, amt)),
              { note: "Sign the bond…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.bond!, abi: bondAbi, functionName: "post", args: [BigInt(m.id), amt] }) },
            ]);
          }}
        >
          Post
        </Btn>
        <Field label="Withdrawal amount" className="w-44">
          <input className={`${inputCls} font-mono !text-[14px]`} inputMode="decimal" value={release} onChange={(e) => setRelease(e.target.value)} placeholder="0" />
        </Field>
        <Btn
          tone="line"
          disabled={state.busy || !(Number(release) > 0)}
          onClick={() =>
            run([
              {
                note: "Sign the release request…",
                send: (w, a) =>
                  w.writeContract({ account: a, chain, address: contracts.bond!, abi: bondAbi, functionName: "requestRelease", args: [BigInt(m.id), parseUnits(release, 18)] }),
              },
            ])
          }
        >
          Request withdrawal
        </Btn>
      </div>
      {m.releasing > 0n && (
        <div className="mt-4 flex flex-wrap items-center gap-4 text-[14px]">
          <span className="text-ink-soft">
            {amount(formatUnits(m.releasing, 18))} releasing {m.releaseAt > now ? `from ${fileDate(m.releaseAt)}` : "now"}.
          </span>
          <Btn
            disabled={state.busy || m.releaseAt > now || m.openCases > 0}
            onClick={() => run([{ note: "Sign the withdrawal…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.bond!, abi: bondAbi, functionName: "withdraw", args: [BigInt(m.id)] }) }])}
          >
            Withdraw
          </Btn>
          <Btn
            tone="line"
            disabled={state.busy}
            onClick={() => run([{ note: "Sign the cancellation…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.bond!, abi: bondAbi, functionName: "cancelRelease", args: [BigInt(m.id)] }) }])}
          >
            Cancel
          </Btn>
        </div>
      )}
      <TxNote state={state} />
    </Panel>
  );
}

// ------------------------------------------------------------------ vault

function parseSelector(v: string): Hex | null {
  const s = v.trim();
  if (/^0x[0-9a-fA-F]{8}$/.test(s)) return s as Hex;
  try {
    if (/^\w+\(.*\)$/.test(s)) return toFunctionSelector(s);
  } catch {}
  return null;
}

function VaultPanel({ m, refresh }: { m: Mine; refresh: () => void }) {
  const n = useNet();
  const { contracts, chain, explorer, NATIVE } = n;
  const { state, run } = useTx(refresh);
  const [target, setTarget] = useState("");
  const [fn, setFn] = useState("");
  const [asset, setAsset] = useState(NATIVE);
  const [perDay, setPerDay] = useState("");
  const [fund, setFund] = useState("");
  const [hoursMask, setHoursMask] = useState(m.hoursMask ?? 0);
  const [out, setOut] = useState("");
  const [spToken, setSpToken] = useState("");
  const [spender, setSpender] = useState("");
  const [spAmount, setSpAmount] = useState("");
  if (!contracts.works) return null;

  if (!m.vault) {
    return (
      <Panel title="IV · Mandate vault" tag="no vault yet">
        <p className="mb-3 max-w-xl text-[14px] text-ink-soft">
          A mandate vault holds funds on your behalf. The agent may use them only within the limits you set: approved contracts and
          functions, daily limits and operating hours. You can withdraw at any time.
        </p>
        <Btn
          disabled={state.busy}
          onClick={() => run([{ note: "Sign to open the vault…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.works!, abi: worksAbi, functionName: "open", args: [BigInt(m.id)] }) }])}
        >
          Open a mandate vault
        </Btn>
        <TxNote state={state} />
      </Panel>
    );
  }

  const v = m.vault;
  const sel = parseSelector(fn);
  const assetAddr: Address | null = asset.toUpperCase() === NATIVE ? ZERO : isAddress(asset) ? (asset as Address) : null;

  return (
    <Panel title="IV · Mandate vault" tag={`${amount(formatUnits(m.vaultHype ?? 0n, 18))} ${NATIVE} in vault${m.paused ? " · paused" : ""}`}>
      <p className="mb-4 font-mono text-[12px] text-ink-soft">
        Vault{" "}
        <a className="link-ink" href={explorer("address", v)} target="_blank" rel="noreferrer">
          {short(v)}
        </a>
      </p>

      <div className="grid gap-6">
        <div className="flex flex-wrap items-end gap-4">
          <Field label={`Deposit ${NATIVE}`} className="w-40">
            <input className={`${inputCls} font-mono !text-[14px]`} inputMode="decimal" value={fund} onChange={(e) => setFund(e.target.value)} placeholder="0" />
          </Field>
          <Btn disabled={state.busy || !(Number(fund) > 0)} onClick={() => run([{ note: `Send ${NATIVE} to the vault…`, send: (w, a) => w.sendTransaction({ account: a, chain, to: v, value: parseUnits(fund, 18) }) }])}>
            Deposit
          </Btn>
          <Field label={`Withdraw ${NATIVE}`} className="w-40">
            <input className={`${inputCls} font-mono !text-[14px]`} inputMode="decimal" value={out} onChange={(e) => setOut(e.target.value)} placeholder="0" />
          </Field>
          <Btn
            tone="line"
            disabled={state.busy || !(Number(out) > 0)}
            onClick={() =>
              run([
                { note: "Sign the withdrawal…", send: (w, a) => w.writeContract({ account: a, chain, address: v, abi: vaultAbi, functionName: "withdraw", args: [ZERO, parseUnits(out, 18), a] }) },
              ])
            }
          >
            Withdraw
          </Btn>
          <Btn
            tone="stamp"
            disabled={state.busy}
            onClick={() => run([{ note: "Sign…", send: (w, a) => w.writeContract({ account: a, chain, address: v, abi: vaultAbi, functionName: "setPaused", args: [!m.paused] }) }])}
          >
            {m.paused ? "Resume agent" : "Pause agent"}
          </Btn>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <Field label="Contract address" className="min-w-[220px] flex-1">
            <input className={`${inputCls} font-mono !text-[14px]`} value={target} onChange={(e) => setTarget(e.target.value.trim())} placeholder="0x…" />
          </Field>
          <Field label="Function signature or selector" className="min-w-[220px] flex-1">
            <input className={`${inputCls} font-mono !text-[14px]`} value={fn} onChange={(e) => setFn(e.target.value)} placeholder="name(types) or 0x12345678" />
          </Field>
          <Btn
            disabled={state.busy || !isAddress(target) || !sel}
            onClick={() =>
              run([{ note: "Sign the mandate…", send: (w, a) => w.writeContract({ account: a, chain, address: v, abi: vaultAbi, functionName: "allow", args: [target as Address, sel!, true] }) }])
            }
          >
            Permit
          </Btn>
          <Btn
            tone="line"
            disabled={state.busy || !isAddress(target) || !sel}
            onClick={() =>
              run([{ note: "Sign…", send: (w, a) => w.writeContract({ account: a, chain, address: v, abi: vaultAbi, functionName: "allow", args: [target as Address, sel!, false] }) }])
            }
          >
            Revoke
          </Btn>
        </div>

        <div className="flex flex-wrap items-end gap-4">
          <Field label={`Asset (${NATIVE} or token address)`} className="min-w-[220px] flex-1">
            <input className={`${inputCls} font-mono !text-[14px]`} value={asset} onChange={(e) => setAsset(e.target.value.trim())} />
          </Field>
          <Field label="Daily limit" className="w-40">
            <input className={`${inputCls} font-mono !text-[14px]`} inputMode="decimal" value={perDay} onChange={(e) => setPerDay(e.target.value)} placeholder="0" />
          </Field>
          <Btn
            disabled={state.busy || !assetAddr || perDay === ""}
            onClick={() =>
              run([
                {
                  note: "Sign the allowance…",
                  send: (w, a) => w.writeContract({ account: a, chain, address: v, abi: vaultAbi, functionName: "setLimit", args: [assetAddr!, parseUnits(perDay || "0", 18)] }),
                },
              ])
            }
          >
            Set limit
          </Btn>
        </div>
        <p className="-mt-3 text-[13px] text-ink-soft">
          {NATIVE} is metered by default with a limit of zero, so the agent cannot transfer {NATIVE} until a limit is set. Set a limit for every token
          the vault holds; unmetered tokens are protected only by the approved functions. The agent can never grant approvals, permits or
          operator rights.
        </p>

        <div className="flex flex-wrap items-end gap-4">
          <Field label="Token" className="min-w-[180px] flex-1">
            <input className={`${inputCls} font-mono !text-[14px]`} value={spToken} onChange={(e) => setSpToken(e.target.value.trim())} placeholder="0x…" />
          </Field>
          <Field label="Spender (e.g. router)" className="min-w-[180px] flex-1">
            <input className={`${inputCls} font-mono !text-[14px]`} value={spender} onChange={(e) => setSpender(e.target.value.trim())} placeholder="0x…" />
          </Field>
          <Field label="Amount" className="w-36">
            <input className={`${inputCls} font-mono !text-[14px]`} inputMode="decimal" value={spAmount} onChange={(e) => setSpAmount(e.target.value)} placeholder="0" />
          </Field>
          <Btn
            tone="line"
            disabled={state.busy || !isAddress(spToken) || !isAddress(spender) || spAmount === ""}
            onClick={() =>
              run([
                {
                  note: "Sign the spender allowance…",
                  send: (w, a) =>
                    w.writeContract({
                      account: a,
                      chain,
                      address: v,
                      abi: vaultAbi,
                      functionName: "approveSpender",
                      args: [spToken as Address, spender as Address, parseUnits(spAmount || "0", 18)],
                    }),
                },
              ])
            }
          >
            Approve spender
          </Btn>
        </div>

        <div>
          <span className="font-sc text-[11px] text-ink-faint">Operating hours, UTC (none selected: unrestricted)</span>
          <div className="mt-2 grid grid-cols-8 gap-1 sm:grid-cols-12 lg:grid-cols-24">
            {Array.from({ length: 24 }, (_, h) => {
              const on = (hoursMask >> h) & 1;
              return (
                <button
                  key={h}
                  type="button"
                  aria-pressed={Boolean(on)}
                  onClick={() => setHoursMask(hoursMask ^ (1 << h))}
                  className="chip justify-center !rounded-[6px] !px-0 !py-1.5 font-mono !text-[11px]"
                >
                  {String(h).padStart(2, "0")}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-3">
            <Btn
              disabled={state.busy || hoursMask === (m.hoursMask ?? 0)}
              onClick={() => run([{ note: "Sign the hours…", send: (w, a) => w.writeContract({ account: a, chain, address: v, abi: vaultAbi, functionName: "setHours", args: [hoursMask] }) }])}
            >
              Save hours
            </Btn>
            <Btn tone="line" onClick={() => setHoursMask(0xc0003f)}>
              Overnight 22:00–05:59
            </Btn>
            <Btn tone="line" onClick={() => setHoursMask(0)}>
              Unrestricted
            </Btn>
          </div>
        </div>
      </div>
      <TxNote state={state} />
    </Panel>
  );
}
