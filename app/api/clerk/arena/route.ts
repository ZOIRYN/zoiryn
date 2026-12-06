import { NextResponse } from "next/server";
import { keccak256, toHex } from "viem";
import { arenaAbi, client, contracts } from "@/lib/chain";
import { parseQuestion, POOL_MANAGER, readPoolPrice } from "@/lib/clerk";
import { authorised, clerkWallet } from "@/lib/clerk-wallet";

/**
 * Settles every arena round whose reveal window has closed. The outcome is the pool
 * price read from Uniswap v4 on Elysium at the block the clerk runs, scaled by the
 * decimals the round declared when it opened.
 */
export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const wallet = clerkWallet();
  if (!wallet || !contracts.arena) return NextResponse.json({ error: "clerk not configured" }, { status: 503 });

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
      const { value, sqrtPriceX96 } = await readPoolPrice(q, decimals, head);
      const evidence = keccak256(
        toHex(JSON.stringify({ round: id, poolManager: POOL_MANAGER, poolId: q.poolId, block: head.toString(), sqrtPriceX96: sqrtPriceX96.toString(), invert: !!q.invert, decimals })),
      );
      const tx = await wallet.writeContract({ address: contracts.arena, abi: arenaAbi, functionName: "settle", args: [BigInt(id), value, evidence] });
      await client.waitForTransactionReceipt({ hash: tx });
      settled.push({ round: id, outcome: value.toString(), tx });
    } catch (e) {
      skipped.push({ round: id, why: e instanceof Error ? e.message.split("\n")[0] : "read failed" });
    }
  }
  return NextResponse.json({ head: head.toString(), settled, skipped });
}
