"use server";

import { updateTag } from "next/cache";
import type { Hash } from "viem";
import { client, contracts, vaultAbi } from "@/lib/chain";

const ours = new Set(Object.values(contracts).filter(Boolean).map((a) => (a as string).toLowerCase()));

/** A mandate vault is a clone that points back at the archive. */
async function isVault(addr: `0x${string}`): Promise<boolean> {
  if (!contracts.archive) return false;
  try {
    const a = await client.readContract({ address: addr, abi: vaultAbi, functionName: "archive" });
    return a.toLowerCase() === contracts.archive.toLowerCase();
  } catch {
    return false;
  }
}

/**
 * Called by the browser after one of its transactions is confirmed, so the next render
 * reads the chain again instead of a cached copy. Only a recent, successful transaction
 * to one of ZOIRYN's contracts, a mandate vault or the token refreshes the cache, so the endpoint
 * cannot be used to force constant re-reads.
 */
export async function chainChanged(hash: Hash): Promise<void> {
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) return;
  try {
    const [r, head] = await Promise.all([client.getTransactionReceipt({ hash }), client.getBlockNumber({ cacheTime: 0 })]);
    if (r.status !== "success" || !r.to) return;
    if (!ours.has(r.to.toLowerCase()) && !(await isVault(r.to))) return;
    if (head - r.blockNumber > 100n) return;
    updateTag("chain");
  } catch {}
}
