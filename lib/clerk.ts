import "server-only";
import { keccak256, toHex, type Hex } from "viem";
import { archiveAbi, client, contracts, courtAbi, fromBlock, vaultAbi, worksAbi } from "./chain";
import { extsloadAbi, POOL_MANAGER, poolSlot, scaledPrice, sqrtPriceOf } from "./price";

/**
 * The clerk's arithmetic, version 1. Public so anyone can recompute a grade.
 *
 *   score = 1000
 *         - 250 for every claim the court upheld against the agent in the period
 *         - 100 if its last proof of life was more than 2 days before the period's end
 *         - 300 instead, if it was more than 7 days
 *   clamped to 0..1000
 *
 *   actions  = calls the agent made through its mandate vault in the period
 *   breaches = claims upheld against it in the period (appeals against grades do not count)
 *
 * The on-chain `evidence` word packs the period and the bundle hash:
 *   bits 255..192  fromBlock
 *   bits 191..128  toBlock
 *   bits 127..0    low 128 bits of keccak256(bundle JSON)
 */
export const FORMULA = "zoiryn-clerk-v1";

export type Bundle = {
  formula: string;
  agentId: number;
  fromBlock: string;
  toBlock: string;
  toTime: number;
  actions: number;
  breaches: number;
  upheldCases: number[];
  lastSeen: number;
  silencePenalty: number;
  score: number;
};

const MASK64 = (1n << 64n) - 1n;
const MASK128 = (1n << 128n) - 1n;

export function packEvidence(from: bigint, to: bigint, bundleHash: Hex): Hex {
  const low = BigInt(bundleHash) & MASK128;
  return toHex(((from & MASK64) << 192n) | ((to & MASK64) << 128n) | low, { size: 32 });
}

export function unpackEvidence(evidence: Hex) {
  const v = BigInt(evidence);
  return { from: (v >> 192n) & MASK64, to: (v >> 128n) & MASK64, low: v & MASK128 };
}

export const bundleHash = (b: Bundle) => keccak256(toHex(JSON.stringify(b)));

async function logsInWindows<T>(from: bigint, to: bigint, get: (a: bigint, b: bigint) => Promise<T[]>, step = 50_000n) {
  const out: T[] = [];
  for (let a = from; a <= to; a += step) {
    const b = a + step - 1n > to ? to : a + step - 1n;
    out.push(...(await get(a, b)));
  }
  return out;
}

export async function computeBundle(agentId: number, from: bigint, to: bigint): Promise<Bundle> {
  if (!contracts.archive) throw new Error("archive not configured");
  const id = BigInt(agentId);

  // actions: Executed events from the agent's vault
  let actions = 0;
  if (contracts.works) {
    const vault = await client.readContract({ address: contracts.works, abi: worksAbi, functionName: "vaultOf", args: [id] });
    if (vault !== "0x0000000000000000000000000000000000000000") {
      const ex = await logsInWindows(from, to, (a, b) =>
        client.getContractEvents({ address: vault, abi: vaultAbi, eventName: "Executed", fromBlock: a, toBlock: b }),
      );
      actions = ex.length;
    }
  }

  // breaches: upheld rulings in the window for this agent
  const upheldCases: number[] = [];
  if (contracts.court) {
    const ruled = await logsInWindows(from, to, (a, b) =>
      client.getContractEvents({ address: contracts.court!, abi: courtAbi, eventName: "Ruled", fromBlock: a, toBlock: b }),
    );
    for (const ev of ruled) {
      if (ev.args.status !== 2) continue;
      const caseId = ev.args.caseId!;
      const c = await client.readContract({ address: contracts.court, abi: courtAbi, functionName: "caseInfo", args: [caseId] });
      // only claims count as breaches; an upheld appeal is a correction of the clerk, not a fault
      if (c.agentId === id && c.kind === 0) upheldCases.push(Number(caseId));
    }
  }

  // last proof of life at or before `to`: newest Seen, else Born
  const seen = await logsInWindows(fromBlock, to, (a, b) =>
    client.getContractEvents({ address: contracts.archive!, abi: archiveAbi, eventName: "Seen", args: { id }, fromBlock: a, toBlock: b }),
  );
  let lastSeen = 0;
  if (seen.length) lastSeen = Number(seen[seen.length - 1].args.at);
  else {
    const born = await logsInWindows(fromBlock, to, (a, b) =>
      client.getContractEvents({ address: contracts.archive!, abi: archiveAbi, eventName: "Born", args: { id }, fromBlock: a, toBlock: b }),
    );
    if (born.length) lastSeen = Number((await client.getBlock({ blockNumber: born[0].blockNumber })).timestamp);
  }

  const toTime = Number((await client.getBlock({ blockNumber: to })).timestamp);
  const silentDays = lastSeen ? (toTime - lastSeen) / 86400 : Infinity;
  const silencePenalty = silentDays > 7 ? 300 : silentDays > 2 ? 100 : 0;
  const score = Math.max(0, Math.min(1000, 1000 - 250 * upheldCases.length - silencePenalty));

  return {
    formula: FORMULA,
    agentId,
    fromBlock: from.toString(),
    toBlock: to.toString(),
    toTime,
    actions,
    breaches: upheldCases.length,
    upheldCases,
    lastSeen,
    silencePenalty,
    score,
  };
}

/** Arena outcome from a Uniswap v4 pool on Elysium, read through PoolManager.extsload. */
export { POOL_MANAGER };

export type PriceQuestion = { text: string; poolId: Hex; dec0: number; dec1: number; invert?: boolean };

export function parseQuestion(q: string): PriceQuestion | null {
  try {
    const j = JSON.parse(q);
    if (typeof j.poolId === "string" && /^0x[0-9a-fA-F]{64}$/.test(j.poolId)) return j;
  } catch {}
  return null;
}

/** The pool price as an integer scaled by 10^decimals (the round's own precision). */
export async function readPoolPrice(q: PriceQuestion, decimals: number, blockNumber?: bigint) {
  const word = await client.readContract({ address: POOL_MANAGER, abi: extsloadAbi, functionName: "extsload", args: [poolSlot(q.poolId)], blockNumber });
  const sqrtPriceX96 = sqrtPriceOf(word);
  if (sqrtPriceX96 === 0n) throw new Error("pool not initialised");
  return { value: scaledPrice(sqrtPriceX96, q, decimals), sqrtPriceX96 };
}
