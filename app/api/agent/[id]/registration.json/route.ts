import { DEFAULT_CHAIN, isChainKey, net } from "@/lib/chain";
import { readSpecimen } from "@/lib/archive";
import { parseAgentId, summarize } from "@/lib/check";
import { linkedRegistration, registrationFile } from "@/lib/erc8004";
import { nowSeconds } from "@/lib/format";

/**
 * One agent's ERC-8004 registration file, built live from its ZOIRYN record.
 *   GET /api/agent/7/registration.json
 *   GET /api/agent/7/registration.json?erc8004=42   -> also lists ERC-8004 agent 42, but only
 *       when that token is held by this file's keeper or agent wallet
 * Use the URL as the agentURI when registering in the ERC-8004 IdentityRegistry.
 */
const headers = {
  "access-control-allow-origin": "*",
  "cache-control": "public, max-age=300, s-maxage=300, stale-while-revalidate=3600",
};

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = parseAgentId((await params).id);
  if (!id) return Response.json({ error: "not an agent number; use 7 or ZRN-0007" }, { status: 400, headers });
  const q = new URL(req.url).searchParams;
  const c = q.get("chain");
  const key = isChainKey(c) ? c : DEFAULT_CHAIN;
  const s = await readSpecimen(key, id);
  if (!s) return Response.json({ error: `no agent ${id} on file on ${net(key).network.name}` }, { status: 404, headers });
  const agent = summarize(key, s, nowSeconds());
  const link = Number(q.get("erc8004"));
  const linked = Number.isInteger(link) && link > 0 ? await linkedRegistration(key, agent, link) : null;
  return Response.json(registrationFile(key, agent, linked ? [linked] : []), { headers });
}
