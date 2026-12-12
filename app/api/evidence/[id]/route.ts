import { NextResponse } from "next/server";
import { DEFAULT_CHAIN, isChainKey, ledgerAbi, net } from "@/lib/chain";
import { bundleHash, computeBundle, unpackEvidence } from "@/lib/clerk";

/**
 * Recompute a ledger entry from the chain and check it against what the clerk filed.
 *   GET /api/evidence/1            -> latest entry of agent 1
 *   GET /api/evidence/1?entry=3    -> entry #3
 *   GET /api/evidence/1?chain=elysium  -> agent 1 on Elysium (Robinhood Chain by default)
 */
export async function GET(req: Request, { params }: RouteContext<"/api/evidence/[id]">) {
  const { id } = await params;
  const agentId = Number(id);
  const url = new URL(req.url);
  const c = url.searchParams.get("chain");
  const key = isChainKey(c) ? c : DEFAULT_CHAIN;
  const { client, contracts } = net(key);
  if (!contracts.ledger || !Number.isInteger(agentId) || agentId < 1) {
    return NextResponse.json({ error: "ledger not configured or bad id" }, { status: 400 });
  }
  const count = Number(await client.readContract({ address: contracts.ledger, abi: ledgerAbi, functionName: "entryCount", args: [BigInt(agentId)] }));
  if (!count) return NextResponse.json({ error: "no entries" }, { status: 404 });
  const q = url.searchParams.get("entry");
  const index = q === null ? count - 1 : Number(q);
  if (!Number.isInteger(index) || index < 0 || index >= count) return NextResponse.json({ error: "bad entry" }, { status: 400 });

  const e = await client.readContract({ address: contracts.ledger, abi: ledgerAbi, functionName: "entry", args: [BigInt(agentId), BigInt(index)] });
  const { from, to, low } = unpackEvidence(e.evidence);
  const bundle = await computeBundle(key, agentId, from, to);
  const hash = bundleHash(bundle);
  const matches = (BigInt(hash) & ((1n << 128n) - 1n)) === low && bundle.score === e.score && bundle.actions === e.actions && bundle.breaches === e.breaches;

  return NextResponse.json(
    { chain: key, agentId, entry: index, filed: { score: e.score, actions: e.actions, breaches: e.breaches, evidence: e.evidence }, recomputed: bundle, bundleHash: hash, matches },
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
