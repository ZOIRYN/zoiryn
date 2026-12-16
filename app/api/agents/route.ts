import { DEFAULT_CHAIN, isChainKey, net } from "@/lib/chain";
import { archiveCount, listSpecimens } from "@/lib/archive";
import { summarize } from "@/lib/check";
import { nowSeconds } from "@/lib/format";

/**
 * The newest agents on file, as JSON.
 *   GET /api/agents                     -> up to 60 on Robinhood Chain
 *   GET /api/agents?chain=elysium&limit=20
 *   GET /api/agents?status=active       -> only agents that are alive
 * Open to any origin.
 */
const headers = {
  "access-control-allow-origin": "*",
  "cache-control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300",
};

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const c = q.get("chain");
  const key = isChainKey(c) ? c : DEFAULT_CHAIN;
  const limit = Math.min(100, Math.max(1, Number(q.get("limit")) || 60));
  const status = q.get("status");
  const { network } = net(key);
  const now = nowSeconds();
  const [total, rows] = await Promise.all([archiveCount(key), listSpecimens(key, limit)]);
  let agents = rows.map((s) => summarize(key, s, now));
  if (status === "active" || status === "inactive" || status === "closed") agents = agents.filter((a) => a.status === status);
  return Response.json({ network: key, networkName: network.name, chainId: network.chain.id, total: total ?? 0, agents }, { headers });
}
