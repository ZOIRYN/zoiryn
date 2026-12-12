import { NextResponse } from "next/server";
import { keccak256, toHex } from "viem";
import { arenaAbi, liveNets, type Net } from "@/lib/chain";
import { parseQuestion, readPoolPrice } from "@/lib/clerk";
import { poolManager } from "@/lib/price";
import { authorised, clerkWallet } from "@/lib/clerk-wallet";

const firstLine = (m: string) => m.split(/\r?\n/)[0];

/**
 * Settles every arena round whose reveal window has closed, on each network. The outcome
 * is the pool price read from Uniswap v4 on that network at the block the clerk runs,
 * scaled by the decimals the round declared when it opened.
 */
export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const report: Record<string, unknown> = {};
  for (const n of liveNets()) {
    report[n.key] = await settleNetwork(n).catch((e) => ({ error: e instanceof Error ? firstLine(e.message) : "failed" }));
  }
  return NextResponse.json(report);
}

async function settleNetwork({ key, client, contracts }: Net) {
  const wallet = clerkWallet(key);
  if (!wallet || !contracts.arena) return { error: "clerk not configured" };

  const head = await client.getBlockNumber({ cacheTime: 0 });
  const now = Number((await client.getBlock({ blockNumber: head })).timestamp);
  const n = Number(await client.readContract({ address: contracts.arena, abi: arenaAbi, functionName: "roundCount" }));
  const settled: { round: number; outcome: string; tx: string }[] = [];
  const skipped: { round: number; why: string }[] = [];

  for (let id = 1; id <= n; id++) {
    const r = await client.readContract({ address: contracts.arena, abi: arenaAbi, functionName: "rounds", args: [BigInt(id)] });
    const [question, , revealEnd, , , , isSettled, , , , , , decimals] = r;
    if (isSettled) continue;
    if (now < Number(revealEnd)) {
      skipped.push({ round: id, why: "reveal still open" });
      continue;
    }
    const q = parseQuestion(question);
    if (!q) {
      skipped.push({ round: id, why: "question has no pool to read" });
      continue;
    }
    try {
      const { value, sqrtPriceX96 } = await readPoolPrice(key, q, decimals, head);
      const evidence = keccak256(
        toHex(JSON.stringify({ round: id, poolManager: poolManager(key), poolId: q.poolId, block: head.toString(), sqrtPriceX96: sqrtPriceX96.toString(), invert: !!q.invert, decimals })),
      );
      const tx = await wallet.writeContract({ address: contracts.arena!, abi: arenaAbi, functionName: "settle", args: [BigInt(id), value, evidence] });
      await client.waitForTransactionReceipt({ hash: tx });
      settled.push({ round: id, outcome: value.toString(), tx });
    } catch (e) {
      skipped.push({ round: id, why: e instanceof Error ? e.message.split("\n")[0] : "read failed" });
    }
  }
  return { head: head.toString(), settled, skipped };
}
