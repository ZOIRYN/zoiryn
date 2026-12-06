import { NextResponse } from "next/server";
import { archiveAbi, client, contracts, fromBlock, ledgerAbi } from "@/lib/chain";
import { bundleHash, computeBundle, packEvidence, unpackEvidence } from "@/lib/clerk";
import { authorised, clerkWallet } from "@/lib/clerk-wallet";

const PERIOD = 7 * 86400;

/**
 * Weekly grading. Runs daily from Vercel Cron; files an entry for every living agent
 * whose last entry is a week old (or who has none and was born more than a day ago).
 */
export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const wallet = clerkWallet();
  if (!wallet || !contracts.archive || !contracts.ledger) {
    return NextResponse.json({ error: "clerk not configured" }, { status: 503 });
  }

  const head = await client.getBlockNumber({ cacheTime: 0 });
  const now = Number((await client.getBlock({ blockNumber: head })).timestamp);
  const count = Number(await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "count" }));
  const filed: { id: number; score: number; tx: string }[] = [];
  const skipped: { id: number; why: string }[] = [];

  for (let id = 1; id <= count; id++) {
    const s = await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "specimen", args: [BigInt(id)] });
    if (s.deceased) {
      skipped.push({ id, why: "deceased" });
      continue;
    }
    const n = Number(await client.readContract({ address: contracts.ledger, abi: ledgerAbi, functionName: "entryCount", args: [BigInt(id)] }));
    let from = fromBlock;
    if (n > 0) {
      const last = await client.readContract({ address: contracts.ledger, abi: ledgerAbi, functionName: "entry", args: [BigInt(id), BigInt(n - 1)] });
      if (now - Number(last.at) < PERIOD) {
        skipped.push({ id, why: "graded this week" });
        continue;
      }
      from = unpackEvidence(last.evidence).to + 1n;
    } else if (now - Number(s.bornAt) < 86400) {
      skipped.push({ id, why: "born less than a day ago" });
      continue;
    }

    try {
      const bundle = await computeBundle(id, from, head);
      const evidence = packEvidence(from, head, bundleHash(bundle));
      const tx = await wallet.writeContract({
        address: contracts.ledger,
        abi: ledgerAbi,
        functionName: "file",
        args: [BigInt(id), bundle.actions, bundle.breaches, bundle.score, evidence],
      });
      await client.waitForTransactionReceipt({ hash: tx });
      filed.push({ id, score: bundle.score, tx });
    } catch (e) {
      skipped.push({ id, why: (e as { shortMessage?: string }).shortMessage || "filing failed" });
    }
  }

  return NextResponse.json({ head: head.toString(), filed, skipped });
}
