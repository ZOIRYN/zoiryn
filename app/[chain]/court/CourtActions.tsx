"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { encodeAbiParameters, formatUnits, keccak256, parseUnits, toHex, type Hex } from "viem";
import { archiveAbi, courtAbi, ledgerAbi } from "@/lib/chain";
import { useNet } from "@/lib/net-client";
import { approveStep, ConnectBar, TxNote, useTx, useNow, useWallet } from "@/lib/wallet";
import { Btn, Field, inputCls } from "@/components/ui";
import { amount, fileDate } from "@/lib/format";
import type { CaseView } from "@/lib/reads";

export function FileClaim({ deposit }: { deposit: string }) {
  const n = useNet();
  const { contracts, chain } = n;
  const router = useRouter();
  const { state, run, account } = useTx(() => router.refresh());
  const [agentId, setAgentId] = useState("");
  const [amt, setAmt] = useState("");
  const [evidence, setEvidence] = useState("");
  const ready = Boolean(contracts.court && contracts.token);

  return (
    <div>
      <div className="grid grid-cols-2 gap-6">
        <Field label="Agent number">
          <input className={`${inputCls} font-mono !text-[14px]`} inputMode="numeric" value={agentId} onChange={(e) => setAgentId(e.target.value.replace(/\D/g, ""))} placeholder="1" />
        </Field>
        <Field label="Claim amount">
          <input className={`${inputCls} font-mono !text-[14px]`} inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="0" />
        </Field>
        <Field label="Evidence (link or ipfs://)" className="col-span-2">
          <input className={`${inputCls} !text-[15px]`} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="Transactions, the mandate breached and the loss incurred" />
        </Field>
      </div>
      <p className="mt-4 text-[13px] text-ink-soft">
        If upheld, your deposit is returned and the bond is slashed in your favour. If rejected, the deposit is distributed to the majority jurors. If quorum is not reached, the claim is dismissed and the deposit returned.
      </p>
      <div className="mt-5">
        {account ? (
          <Btn
            disabled={state.busy || !ready || !agentId || !(Number(amt) > 0) || evidence.length < 8}
            onClick={async () => {
              const dep = parseUnits(deposit, 18);
              await run([
                ...(dep > 0n ? await approveStep(n, account, contracts.court!, dep) : []),
                {
                  note: "Sign the claim…",
                  send: (w, a) =>
                    w.writeContract({ account: a, chain, address: contracts.court!, abi: courtAbi, functionName: "file", args: [BigInt(agentId), parseUnits(amt, 18), evidence] }),
                },
              ]);
            }}
          >
            File the claim
          </Btn>
        ) : (
          <ConnectBar />
        )}
        {!ready && <p className="mt-2 text-[13px] text-ink-soft">Claims open once the court is live.</p>}
        <TxNote state={state} />
      </div>
    </div>
  );
}

export function JurorPanel() {
  const n = useNet();
  const { client, contracts, chain } = n;
  const router = useRouter();
  const [me, setMe] = useState<{ stake: bigint; stakedAt: number; pending: number; leaving: bigint; leaveAt: number; reserved: bigint; credit: bigint } | null>(null);
  const [stakeAmt, setStakeAmt] = useState("");
  const [leaveAmt, setLeaveAmt] = useState("");
  const { account: me0 } = useWallet();

  const load = useCallback(() => {
    if (!me0 || !contracts.court) return;
    Promise.all([
      client.readContract({ address: contracts.court, abi: courtAbi, functionName: "jurors", args: [me0] }),
      client.readContract({ address: contracts.court, abi: courtAbi, functionName: "credit", args: [me0] }),
    ]).then(([[stake, stakedAt, pending, leaving, leaveAt, reserved], credit]) =>
      setMe({ stake, stakedAt: Number(stakedAt), pending, leaving, leaveAt: Number(leaveAt), reserved, credit }),
    );
  }, [me0, client, contracts.court]);
  useEffect(load, [load]);

  const { state, run, account } = useTx(() => {
    load();
    router.refresh();
  });

  const now = useNow();
  return (
    <div>
      {me && (
        <p className="mb-3 font-mono text-[12px] text-amber">
          Your stake: {amount(formatUnits(me.stake, 18))}
          {me.reserved > 0n && <span className="text-ink-soft"> · at risk in open ballots {amount(formatUnits(me.reserved, 18))}</span>}
          {me.pending > 0 && (
            <span className="text-ink-soft">
              {" "}
              · {me.pending} {me.pending === 1 ? "ballot" : "ballots"} to settle
            </span>
          )}
        </p>
      )}
      <p className="text-[14px] leading-relaxed text-ink-soft">
        Stake collateral to serve as a juror. Every ballot weighs your full stake, as long as it was in place before the case was filed;
        adding stake later makes you eligible only for cases filed after that. A tenth of a ballot&apos;s weight is set aside while it is open
        and forfeited if it ends with the minority or is never opened, so you can hold about ten open ballots at once. Withdrawal requires
        seven days&apos; notice and is possible once every ballot you sealed has been settled.
      </p>
      {!account ? (
        <div className="mt-4">
          <ConnectBar />
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap items-end gap-4">
          <Field label="Stake" className="w-36">
            <input className={`${inputCls} font-mono !text-[14px]`} inputMode="decimal" value={stakeAmt} onChange={(e) => setStakeAmt(e.target.value)} placeholder="0" />
          </Field>
          <Btn
            disabled={state.busy || !contracts.token || !(Number(stakeAmt) > 0)}
            onClick={async () => {
              const a = parseUnits(stakeAmt, 18);
              await run([
                ...(await approveStep(n, account, contracts.court!, a)),
                { note: "Sign the stake…", send: (w, acc) => w.writeContract({ account: acc, chain, address: contracts.court!, abi: courtAbi, functionName: "stake", args: [a] }) },
              ]);
            }}
          >
            Stake
          </Btn>
          <Field label="Withdrawal amount" className="w-36">
            <input className={`${inputCls} font-mono !text-[14px]`} inputMode="decimal" value={leaveAmt} onChange={(e) => setLeaveAmt(e.target.value)} placeholder="0" />
          </Field>
          <Btn
            tone="line"
            disabled={state.busy || !(Number(leaveAmt) > 0)}
            onClick={() =>
              run([{ note: "Sign…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.court!, abi: courtAbi, functionName: "requestLeave", args: [parseUnits(leaveAmt, 18)] }) }])
            }
          >
            Request withdrawal
          </Btn>
          {me && me.credit > 0n && (
            <Btn
              disabled={state.busy}
              onClick={() => run([{ note: "Sign…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.court!, abi: courtAbi, functionName: "withdrawCredit" }) }])}
            >
              Withdraw held payout {amount(formatUnits(me.credit, 18))}
            </Btn>
          )}
          {me && me.leaving > 0n && (
            <Btn
              disabled={state.busy || me.leaveAt > now || me.pending > 0}
              onClick={() => run([{ note: "Sign…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.court!, abi: courtAbi, functionName: "leave" }) }])}
            >
              Withdraw {me.leaveAt > now ? `after ${fileDate(me.leaveAt)}` : "now"}
            </Btn>
          )}
        </div>
      )}
      <TxNote state={state} />
    </div>
  );
}

type Ballot = { commit: Hex; revealed: boolean; uphold: boolean; settled: boolean };
type BallotKey = { uphold: boolean; salt: Hex };

const ZERO32 = "0x0000000000000000000000000000000000000000000000000000000000000000";
const ballotKey = (court: string | undefined, caseId: number, juror: string) => `zoiryn:ballot:${court}:${caseId}:${juror.toLowerCase()}`;

/** Every key ever generated for this ballot. Keys are only appended, never replaced, so a
 *  repeated or failed submission can never lose the key that matches the sealed hash. */
function storedKeys(court: string | undefined, caseId: number, juror: string): BallotKey[] {
  try {
    const raw = JSON.parse(localStorage.getItem(ballotKey(court, caseId, juror)) || "[]");
    return Array.isArray(raw) ? raw : [raw];
  } catch {
    return [];
  }
}
const ballotHash = (caseId: number, juror: Hex, uphold: boolean, salt: Hex) =>
  keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "address" }, { type: "bool" }, { type: "bytes32" }], [BigInt(caseId), juror, uphold, salt]));

export function CaseActions({ c }: { c: CaseView }) {
  const n = useNet();
  const { client, contracts, chain } = n;
  const router = useRouter();
  const { state, run, account } = useTx(() => router.refresh());
  const [ballot, setBallot] = useState<Ballot | null>(null);
  const [isAnswerer, setIsAnswerer] = useState(false);
  const [reply, setReply] = useState("");
  const [, setStored] = useState(0); // bumped after a ballot key is written
  const [pasted, setPasted] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!account || !contracts.court || !contracts.archive) return;
    client
      .readContract({ address: contracts.court, abi: courtAbi, functionName: "ballots", args: [BigInt(c.id), account] })
      .then(([commit, revealed, uphold, settled]) => setBallot({ commit, revealed, uphold, settled }));
    // state.hash: re-read the ballot after every transaction, so the page never offers to seal twice
    // a claim is answered by the agent's keeper, an appeal by a clerk
    if (c.kind === "Claim") {
      client
        .readContract({ address: contracts.archive, abi: archiveAbi, functionName: "keeperOf", args: [BigInt(c.agentId)] })
        .then((k) => setIsAnswerer(k.toLowerCase() === account.toLowerCase()));
    } else if (contracts.ledger) {
      client.readContract({ address: contracts.ledger, abi: ledgerAbi, functionName: "isClerk", args: [account] }).then(setIsAnswerer);
    }
  }, [account, c.id, c.agentId, c.kind, state.hash, client, contracts.archive, contracts.court, contracts.ledger]);

  const now = useNow();
  if (!account) return null;
  const matches = (k: BallotKey) => !!ballot && ballotHash(c.id, account, k.uphold, k.salt) === ballot.commit;
  const saved = storedKeys(contracts.court, c.id, account).find(matches) ?? null;
  const sealing = c.status === "Open" && now < c.voteEnd;
  const opening = c.status === "Open" && now >= c.voteEnd && now < c.revealEnd;
  const rulable = c.status === "Open" && now >= c.revealEnd;
  const sealed = !!ballot && ballot.commit !== ZERO32;
  const ruled = c.status !== "Open" && c.status !== "None";
  const decidedFor = (c.status === "Upheld" && ballot?.uphold) || (c.status === "Rejected" && ballot && !ballot.uphold);
  const rewarded = !!ballot?.revealed && (decidedFor || c.status === "Dismissed");
  // every sealed ballot is settled after the ruling: a reward, or the forfeit, and the lock released
  const toSettle = ruled && sealed && !ballot!.settled;

  // the key typed back in, if this browser lost it
  let restored: BallotKey | null = null;
  try {
    const k = pasted ? (JSON.parse(pasted) as BallotKey) : null;
    if (k && matches(k)) restored = k;
  } catch {}
  const key = saved ?? restored;

  const seal = (uphold: boolean) => {
    const salt = toHex(crypto.getRandomValues(new Uint8Array(32)));
    const k: BallotKey = { uphold, salt };
    localStorage.setItem(ballotKey(contracts.court, c.id, account), JSON.stringify([...storedKeys(contracts.court, c.id, account), k]));
    setStored((n) => n + 1);
    return run([
      {
        note: "Sign your sealed ballot…",
        send: (w, a) => w.writeContract({ account: a, chain, address: contracts.court!, abi: courtAbi, functionName: "commitVote", args: [BigInt(c.id), ballotHash(c.id, account, uphold, salt)] }),
      },
    ]);
  };

  return (
    <div className="mt-4 flex flex-wrap items-end gap-3">
      {sealing && ballot && !sealed && (
        <>
          <Btn disabled={state.busy} onClick={() => seal(true)}>
            Seal: uphold
          </Btn>
          <Btn tone="line" disabled={state.busy} onClick={() => seal(false)}>
            Seal: reject
          </Btn>
          <p className="w-full text-[13px] text-ink-soft">
            Your vote stays sealed until {fileDate(c.voteEnd)}. Open it between then and {fileDate(c.revealEnd)}, or a tenth of your stake is forfeited.
          </p>
        </>
      )}
      {sealing && sealed && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-[12px] text-ink-soft">
            Ballot sealed{key ? ` (${key.uphold ? "uphold" : "reject"})` : ""}. Open it after {fileDate(c.voteEnd)}.
          </span>
          {key && (
            <Btn
              tone="line"
              onClick={() => {
                navigator.clipboard.writeText(JSON.stringify(key));
                setCopied(true);
              }}
            >
              {copied ? "Ballot key copied" : "Copy ballot key"}
            </Btn>
          )}
        </div>
      )}
      {opening && sealed && !ballot!.revealed && (
        <>
          {!key && (
            <Field label="Ballot key (this browser has none)" className="min-w-[280px] flex-1">
              <input className={`${inputCls} font-mono !text-[13px]`} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder='{"uphold":true,"salt":"0x…"}' />
            </Field>
          )}
          <Btn
            disabled={state.busy || !key}
            onClick={() =>
              run([
                {
                  note: "Sign to open your ballot…",
                  send: (w, a) => w.writeContract({ account: a, chain, address: contracts.court!, abi: courtAbi, functionName: "revealVote", args: [BigInt(c.id), key!.uphold, key!.salt] }),
                },
              ])
            }
          >
            Open my ballot{key ? ` (${key.uphold ? "uphold" : "reject"})` : ""}
          </Btn>
        </>
      )}
      {(opening || rulable || c.status !== "Open") && ballot?.revealed && (
        <span className="font-mono text-[12px] text-ink-soft">You voted to {ballot.uphold ? "uphold" : "reject"}.</span>
      )}
      {c.status === "Open" && isAnswerer && (
        <>
          <Field label={c.kind === "Claim" ? "Keeper response" : "Clerk response"} className="min-w-[260px] flex-1">
            <input className={`${inputCls} !text-[15px]`} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Link to your response" />
          </Field>
          <Btn
            tone="line"
            disabled={state.busy || reply.length < 8}
            onClick={() => run([{ note: "Sign your answer…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.court!, abi: courtAbi, functionName: "answer", args: [BigInt(c.id), reply] }) }])}
          >
            Submit response
          </Btn>
        </>
      )}
      {rulable && (
        <Btn
          tone="stamp"
          disabled={state.busy}
          onClick={() => run([{ note: "Confirm finalization…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.court!, abi: courtAbi, functionName: "rule", args: [BigInt(c.id)] }) }])}
        >
          Finalize ruling
        </Btn>
      )}
      {toSettle && (
        <Btn
          tone={rewarded ? "ink" : "line"}
          disabled={state.busy}
          onClick={() => run([{ note: "Sign to settle your ballot…", send: (w, a) => w.writeContract({ account: a, chain, address: contracts.court!, abi: courtAbi, functionName: "collect", args: [BigInt(c.id)] }) }])}
        >
          {rewarded ? "Claim juror reward" : "Settle ballot (10% forfeit)"}
        </Btn>
      )}
      <TxNote state={state} />
    </div>
  );
}
