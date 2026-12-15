import { cacheLife, cacheTag } from "next/cache";
import { formatUnits } from "viem";
import { archiveAbi, arenaAbi, bondAbi, type ChainKey, courtAbi, ledgerAbi, net, worksAbi } from "./chain";
import { amount, short } from "./format";

export type ScorePoint = { index: number; at: number; score: number; actions: number; breaches: number; struck: boolean };

/** Every weekly entry the clerk filed for an agent, oldest first. */
export async function scoreHistory(key: ChainKey, id: number): Promise<ScorePoint[]> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 900, expire: 86_400 }); // log scans are the costly reads: refresh every 15 minutes
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.ledger) return [];
  try {
    const n = Number(await client.readContract({ address: contracts.ledger, abi: ledgerAbi, functionName: "entryCount", args: [BigInt(id)] }));
    const entries = await Promise.all(
      Array.from({ length: n }, (_, i) => client.readContract({ address: contracts.ledger!, abi: ledgerAbi, functionName: "entry", args: [BigInt(id), BigInt(i)] })),
    );
    return entries.map((e, index) => ({ index, at: Number(e.at), score: e.score, actions: e.actions, breaches: e.breaches, struck: e.struck }));
  } catch {
    return [];
  }
}

export type LifeEvent = { at: number; plate: string; title: string; detail?: string; tone?: "amber" | "seal" };

type Raw = { block: bigint; index: number } & Omit<LifeEvent, "at">;

/** The agent's life, assembled from the events of all six contracts. */
export async function lifeHistory(key: ChainKey, id: number): Promise<{ events: LifeEvent[]; heartbeats: number }> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 900, expire: 86_400 }); // log scans are the costly reads: refresh every 15 minutes
  cacheTag("chain");
  const { client, contracts, events, fromBlock, historyWindow } = net(key);
  if (!contracts.archive) return { events: [], heartbeats: 0 };
  const big = BigInt(id);
  try {
    const head = await client.getBlockNumber();
    const window = historyWindow;
    const start = head > window && head - window > fromBlock ? head - window : fromBlock;
    const range = { fromBlock: start, toBlock: head };
    const raw: Raw[] = [];
    const tag = (l: { blockNumber: bigint; logIndex: number }) => ({ block: l.blockNumber, index: l.logIndex });
    const jobs: Promise<unknown>[] = [];
    let heartbeats = 0;

    const A = contracts.archive;
    jobs.push(
      events({ address: A, abi: archiveAbi, eventName: "Born", args: { id: big }, ...range }).then((ls) =>
        ls.forEach((l) => raw.push({ ...tag(l), plate: "I", title: "Registered", detail: `keeper ${short(l.args.keeper!)}` })),
      ),
      events({ address: A, abi: archiveAbi, eventName: "Confirmed", args: { id: big }, ...range }).then((ls) =>
        ls.forEach((l) => raw.push({ ...tag(l), plate: "I", title: "Confirmed by the agent wallet", detail: short(l.args.agent!) })),
      ),
      events({ address: A, abi: archiveAbi, eventName: "AgentChanged", args: { id: big }, ...range }).then((ls) =>
        ls.forEach((l) => raw.push({ ...tag(l), plate: "II", title: "Agent wallet rotated", detail: `${short(l.args.from!)} → ${short(l.args.to!)}` })),
      ),
      events({ address: A, abi: archiveAbi, eventName: "HeirChanged", args: { id: big }, ...range }).then((ls) =>
        ls.forEach((l) => raw.push({ ...tag(l), plate: "VIII", title: "Succession updated", detail: `heir ${short(l.args.heir!)} · ${l.args.willDays} days` })),
      ),
      events({ address: A, abi: archiveAbi, eventName: "KeeperChanged", args: { id: big }, ...range }).then((ls) =>
        ls.forEach((l) => raw.push({ ...tag(l), plate: "II", title: "Keeper transferred", detail: `to ${short(l.args.to!)}` })),
      ),
      events({ address: A, abi: archiveAbi, eventName: "Deceased", args: { id: big }, ...range }).then((ls) =>
        ls.forEach((l) => raw.push({ ...tag(l), plate: "VIII", title: "Record closed", detail: "inactivity limit exceeded", tone: "seal" })),
      ),
      events({ address: A, abi: archiveAbi, eventName: "Seen", args: { id: big }, ...range }).then((ls) => {
        heartbeats = ls.length;
      }),
    );
    if (contracts.bond) {
      const B = contracts.bond;
      const amt = (v?: bigint) => amount(formatUnits(v ?? 0n, 18));
      jobs.push(
        events({ address: B, abi: bondAbi, eventName: "Posted", args: { id: big }, ...range }).then((ls) =>
          ls.forEach((l) => raw.push({ ...tag(l), plate: "III", title: `Bond of ${amt(l.args.amount)} posted`, detail: `by ${short(l.args.from!)}` })),
        ),
        events({ address: B, abi: bondAbi, eventName: "ReleaseRequested", args: { id: big }, ...range }).then((ls) =>
          ls.forEach((l) => raw.push({ ...tag(l), plate: "III", title: `Withdrawal of ${amt(l.args.amount)} requested` })),
        ),
        events({ address: B, abi: bondAbi, eventName: "Released", args: { id: big }, ...range }).then((ls) =>
          ls.forEach((l) => raw.push({ ...tag(l), plate: "III", title: `${amt(l.args.amount)} withdrawn from bond` })),
        ),
        events({ address: B, abi: bondAbi, eventName: "Slashed", args: { id: big }, ...range }).then((ls) =>
          ls.forEach((l) => raw.push({ ...tag(l), plate: "VII", title: `Bond slashed by ${amt(l.args.amount)}`, detail: `paid to ${short(l.args.to!)}`, tone: "seal" })),
        ),
        events({ address: B, abi: bondAbi, eventName: "Inherited", args: { id: big }, ...range }).then((ls) =>
          ls.forEach((l) => raw.push({ ...tag(l), plate: "VIII", title: `Bond of ${amt(l.args.amount)} passed to the heir` })),
        ),
      );
    }
    if (contracts.works) {
      jobs.push(
        events({ address: contracts.works, abi: worksAbi, eventName: "Opened", args: { id: big }, ...range }).then((ls) =>
          ls.forEach((l) => raw.push({ ...tag(l), plate: "IV", title: "Mandate vault opened", detail: short(l.args.vault!) })),
        ),
      );
    }
    if (contracts.ledger) {
      jobs.push(
        events({ address: contracts.ledger, abi: ledgerAbi, eventName: "Filed", args: { id: big }, ...range }).then((ls) =>
          ls.forEach((l) =>
            raw.push({ ...tag(l), plate: "V", title: `Scored ${l.args.score} / 1,000`, detail: `${l.args.actions} actions · ${l.args.breaches} breaches`, tone: "amber" }),
          ),
        ),
        events({ address: contracts.ledger, abi: ledgerAbi, eventName: "Struck", args: { id: big }, ...range }).then((ls) =>
          ls.forEach((l) => raw.push({ ...tag(l), plate: "V", title: `Grade ${Number(l.args.index) + 1} struck on appeal`, detail: `case ${l.args.caseId}` })),
        ),
      );
    }
    if (contracts.arena) {
      const R = contracts.arena;
      jobs.push(
        events({ address: R, abi: arenaAbi, eventName: "Entered", args: { agentId: big }, ...range }).then((ls) =>
          ls.forEach((l) => raw.push({ ...tag(l), plate: "VI", title: `Entered arena round ${l.args.round}` })),
        ),
        events({ address: R, abi: arenaAbi, eventName: "Paid", args: { agentId: big }, ...range }).then((ls) =>
          ls.forEach((l) => raw.push({ ...tag(l), plate: "VI", title: `Paid out from arena round ${l.args.round}`, detail: amount(formatUnits(l.args.amount ?? 0n, 18)), tone: "amber" })),
        ),
      );
    }
    if (contracts.court) {
      const C = contracts.court;
      jobs.push(
        events({ address: C, abi: courtAbi, eventName: "Filed", args: { agentId: big }, ...range }).then(async (ls) => {
          for (const l of ls) {
            // appeals carry no amount; claims always do
            const appeal = l.args.amount === 0n;
            raw.push(
              appeal
                ? { ...tag(l), plate: "VII", title: `Grade appealed (case ${l.args.caseId})`, detail: "by the keeper" }
                : { ...tag(l), plate: "VII", title: `Claim filed (case ${l.args.caseId})`, detail: `by ${short(l.args.claimant!)}`, tone: "seal" },
            );
            const ruled = await events({ address: C, abi: courtAbi, eventName: "Ruled", args: { caseId: l.args.caseId }, ...range });
            const st = ["", "", "upheld", "rejected", "dismissed"];
            ruled.forEach((r) =>
              raw.push({ ...tag(r), plate: "VII", title: `Case ${l.args.caseId} ${st[Number(r.args.status)] || "ruled"}`, tone: r.args.status === 2 && !appeal ? "seal" : undefined }),
            );
          }
        }),
      );
    }
    await Promise.all(jobs);

    raw.sort((a, b) => (a.block === b.block ? b.index - a.index : a.block > b.block ? -1 : 1));
    const top = raw.slice(0, 40);
    const times = new Map<bigint, number>();
    await Promise.all([...new Set(top.map((r) => r.block))].map(async (b) => times.set(b, Number((await client.getBlock({ blockNumber: b })).timestamp))));
    return {
      heartbeats,
      events: top.map(({ block, index, ...e }) => {
        void index;
        return { ...e, at: times.get(block) ?? 0 };
      }),
    };
  } catch {
    return { events: [], heartbeats: 0 };
  }
}
