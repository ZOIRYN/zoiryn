import { cacheLife, cacheTag } from "next/cache";
import { formatUnits, type Address } from "viem";
import { archiveAbi, arenaAbi, type ChainKey, courtAbi, net, vaultAbi, worksAbi } from "./chain";

const ZERO = "0x0000000000000000000000000000000000000000";

// ------------------------------------------------------------------ works / vault

export type VaultView = {
  address: Address;
  paused: boolean;
  hoursMask: number;
  hype: string;
  limits: { asset: Address; perDay: string; spentToday: string; day: number }[];
};

export async function readVault(key: ChainKey, id: number): Promise<VaultView | null> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.works) return null;
  try {
    const v = await client.readContract({ address: contracts.works, abi: worksAbi, functionName: "vaultOf", args: [BigInt(id)] });
    if (v === ZERO) return null;
    const [paused, hoursMask, tracked, hype] = await Promise.all([
      client.readContract({ address: v, abi: vaultAbi, functionName: "paused" }),
      client.readContract({ address: v, abi: vaultAbi, functionName: "hoursMask" }),
      client.readContract({ address: v, abi: vaultAbi, functionName: "trackedAssets" }),
      client.getBalance({ address: v }),
    ]);
    const limits = await Promise.all(
      tracked.map(async (asset) => {
        const [perDay, spentToday, day] = await client.readContract({ address: v, abi: vaultAbi, functionName: "limits", args: [asset] });
        return { asset, perDay: formatUnits(perDay, 18), spentToday: formatUnits(spentToday, 18), day: Number(day) };
      }),
    );
    return { address: v, paused, hoursMask: Number(hoursMask), hype: formatUnits(hype, 18), limits };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ arena

export type RoundView = {
  id: number;
  question: string;
  lockAt: number;
  revealEnd: number;
  entryFee: string;
  outcome: string;
  settled: boolean;
  entries: number;
  revealed: number;
  winners: number;
  pot: string;
  agents: number[];
  abandoned: boolean;
  /** answers and the outcome are integers scaled by 10^decimals */
  decimals: number;
};

export async function readRound(key: ChainKey, id: number): Promise<RoundView | null> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.arena) return null;
  try {
    const r = await client.readContract({ address: contracts.arena, abi: arenaAbi, functionName: "rounds", args: [BigInt(id)] });
    const agents = await client.readContract({ address: contracts.arena, abi: arenaAbi, functionName: "agentsIn", args: [BigInt(id)] });
    const [question, lockAt, revealEnd, entryFee, outcome, , settled, entries, revealed, winners, pot, , decimals] = r;
    if (!lockAt) return null;
    return {
      id,
      question,
      lockAt: Number(lockAt),
      revealEnd: Number(revealEnd),
      entryFee: formatUnits(entryFee, 18),
      outcome: outcome.toString(),
      settled,
      entries,
      revealed,
      winners,
      pot: formatUnits(pot, 18),
      agents: agents.map(Number),
      decimals,
      abandoned: await client.readContract({ address: contracts.arena, abi: arenaAbi, functionName: "abandoned", args: [BigInt(id)] }),
    };
  } catch {
    return null;
  }
}

export async function listRounds(key: ChainKey, limit = 30): Promise<RoundView[]> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.arena) return [];
  try {
    const n = Number(await client.readContract({ address: contracts.arena, abi: arenaAbi, functionName: "roundCount" }));
    const ids = Array.from({ length: Math.min(n, limit) }, (_, i) => n - i);
    return (await Promise.all(ids.map((id) => readRound(key, id)))).filter((r): r is RoundView => r !== null);
  } catch {
    return [];
  }
}

export type EntryView = { round: number; answer: string; decimals: number; revealed: boolean; claimed: boolean; won: boolean };

export async function arenaRecord(key: ChainKey, agentId: number): Promise<EntryView[]> {
  const { client, contracts } = net(key);
  const rounds = await listRounds(key, 50);
  const mine = rounds.filter((r) => r.agents.includes(agentId));
  return Promise.all(
    mine.map(async (r) => {
      const [, answer, revealed, claimed] = await client.readContract({
        address: contracts.arena!,
        abi: arenaAbi,
        functionName: "entries",
        args: [BigInt(r.id), BigInt(agentId)],
      });
      const won = r.settled ? await client.readContract({ address: contracts.arena!, abi: arenaAbi, functionName: "isWinner", args: [BigInt(r.id), BigInt(agentId)] }) : false;
      return { round: r.id, answer: answer.toString(), decimals: r.decimals, revealed, claimed, won };
    }),
  );
}

// ------------------------------------------------------------------ court

export const CASE_STATUS = ["None", "Open", "Upheld", "Rejected", "Dismissed"] as const;
export const CASE_KIND = ["Claim", "Appeal"] as const;

export type CaseView = {
  id: number;
  agentId: number;
  claimant: Address;
  amount: string;
  deposit: string;
  openedAt: number;
  voteEnd: number;
  /** sealed ballots are opened between voteEnd and revealEnd */
  revealEnd: number;
  kind: (typeof CASE_KIND)[number];
  /** appeals: the ledger entry under appeal */
  entryIndex: number;
  sealedCount: number;
  sealedWeight: string;
  status: (typeof CASE_STATUS)[number];
  forWeight: string;
  againstWeight: string;
  pool: string;
  paid: string;
  evidence: string;
  response: string;
  quorum: string;
  voters: number;
};

export async function readCase(key: ChainKey, id: number): Promise<CaseView | null> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.court) return null;
  try {
    const c = await client.readContract({ address: contracts.court, abi: courtAbi, functionName: "caseInfo", args: [BigInt(id)] });
    if (c.status === 0) return null;
    const voters = await client.readContract({ address: contracts.court, abi: courtAbi, functionName: "votersOf", args: [BigInt(id)] });
    return {
      id,
      agentId: Number(c.agentId),
      claimant: c.claimant,
      amount: formatUnits(c.amount, 18),
      deposit: formatUnits(c.deposit, 18),
      openedAt: Number(c.openedAt),
      voteEnd: Number(c.voteEnd),
      revealEnd: Number(c.revealEnd),
      kind: CASE_KIND[c.kind],
      entryIndex: Number(c.entryIndex),
      sealedCount: Number(c.sealedCount),
      sealedWeight: formatUnits(c.sealedWeight, 18),
      status: CASE_STATUS[c.status],
      forWeight: formatUnits(c.forWeight, 18),
      againstWeight: formatUnits(c.againstWeight, 18),
      pool: formatUnits(c.pool, 18),
      paid: formatUnits(c.paid, 18),
      evidence: c.evidence,
      response: c.response,
      quorum: formatUnits(c.quorum, 18),
      voters: voters.length,
    };
  } catch {
    return null;
  }
}

export async function listCases(key: ChainKey, limit = 40): Promise<CaseView[]> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.court) return [];
  try {
    const n = Number(await client.readContract({ address: contracts.court, abi: courtAbi, functionName: "caseCount" }));
    const ids = Array.from({ length: Math.min(n, limit) }, (_, i) => n - i);
    return (await Promise.all(ids.map((id) => readCase(key, id)))).filter((c): c is CaseView => c !== null);
  } catch {
    return [];
  }
}

export async function courtTerms(key: ChainKey): Promise<{ deposit: string; quorum: string; minVote: string; staked: string } | null> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.court) return null;
  try {
    const [d, q, m, s] = await Promise.all([
      client.readContract({ address: contracts.court, abi: courtAbi, functionName: "claimDeposit" }),
      client.readContract({ address: contracts.court, abi: courtAbi, functionName: "currentQuorum" }),
      client.readContract({ address: contracts.court, abi: courtAbi, functionName: "minVoteStake" }),
      client.readContract({ address: contracts.court, abi: courtAbi, functionName: "totalStaked" }),
    ]);
    return { deposit: formatUnits(d, 18), quorum: formatUnits(q, 18), minVote: formatUnits(m, 18), staked: formatUnits(s, 18) };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ token custody

export type Custody = {
  live: boolean;
  symbol: string | null;
  decimals: number | null;
  supply: string | null;
  held: { bond: string; court: string; arena: string };
};

const erc20Meta = [
  { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "totalSupply", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "a", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

/** How much of the token each ZOIRYN contract actually holds, read from the token itself. */
export async function tokenCustody(key: ChainKey): Promise<Custody> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  const empty: Custody = { live: false, symbol: null, decimals: null, supply: null, held: { bond: "0", court: "0", arena: "0" } };
  const token = contracts.token;
  if (!token) return empty;
  try {
    const [symbol, decimals, supply] = await Promise.all([
      client.readContract({ address: token, abi: erc20Meta, functionName: "symbol" }),
      client.readContract({ address: token, abi: erc20Meta, functionName: "decimals" }),
      client.readContract({ address: token, abi: erc20Meta, functionName: "totalSupply" }),
    ]);
    const bal = async (a?: `0x${string}`) =>
      a ? formatUnits(await client.readContract({ address: token, abi: erc20Meta, functionName: "balanceOf", args: [a] }), decimals) : "0";
    const [bond, court, arena] = await Promise.all([bal(contracts.bond), bal(contracts.court), bal(contracts.arena)]);
    return { live: true, symbol, decimals, supply: formatUnits(supply, decimals), held: { bond, court, arena } };
  } catch {
    return empty;
  }
}

// ------------------------------------------------------------------ arena entrants

export type Entrant = { agentId: number; name: string; revealed: boolean; answer: string; won: boolean };

export async function roundEntrants(key: ChainKey, round: RoundView): Promise<Entrant[]> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.arena || !contracts.archive) return [];
  try {
    return await Promise.all(
      round.agents.map(async (agentId) => {
        const [, answer, revealed] = await client.readContract({
          address: contracts.arena!,
          abi: arenaAbi,
          functionName: "entries",
          args: [BigInt(round.id), BigInt(agentId)],
        });
        const won = round.settled
          ? await client.readContract({ address: contracts.arena!, abi: arenaAbi, functionName: "isWinner", args: [BigInt(round.id), BigInt(agentId)] })
          : false;
        const s = await client.readContract({ address: contracts.archive!, abi: archiveAbi, functionName: "specimen", args: [BigInt(agentId)] });
        let name = `ZRN-${String(agentId).padStart(4, "0")}`;
        try {
          if (s.uri.startsWith("data:application/json,")) name = JSON.parse(decodeURIComponent(s.uri.slice(22))).name || name;
        } catch {}
        return { agentId, name, revealed, answer: answer.toString(), won };
      }),
    );
  } catch {
    return [];
  }
}
