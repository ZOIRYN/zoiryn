import { DEFAULT_CHAIN, isChainKey, net } from "@/lib/chain";
import { readSpecimen } from "@/lib/archive";
import { parseAgentId, summarize } from "@/lib/check";
import { nowSeconds } from "@/lib/format";

/**
 * One agent's record as JSON.
 *   GET /api/agent/7                 -> ZRN-0007 on Robinhood Chain
 *   GET /api/agent/ZRN-0007          -> the same, by catalogue number
 *   GET /api/agent/7?chain=elysium   -> ZRN-0007 on Elysium
 * Read live from the Archive, Bond and Ledger contracts. Open to any origin.
 */
const headers = {
  "access-control-allow-origin": "*",
  "cache-control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300",
};

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseAgentId((await params).id);
  if (!id) return Response.json({ error: "not an agent number; use 7 or ZRN-0007" }, { status: 400, headers });
  const c = new URL(req.url).searchParams.get("chain");
  const key = isChainKey(c) ? c : DEFAULT_CHAIN;
  const { network } = net(key);
  const s = await readSpecimen(key, id);
  if (!s) return Response.json({ error: `no agent ${id} on file on ${network.name}`, network: key }, { status: 404, headers });
  return Response.json({ network: key, networkName: network.name, chainId: network.chain.id, agent: summarize(key, s, nowSeconds()) }, { headers });
}
