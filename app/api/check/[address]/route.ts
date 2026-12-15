import { isChainKey } from "@/lib/chain";
import { checkOn, networksFor, parseAddress } from "@/lib/check";
import { nowSeconds } from "@/lib/format";

/**
 * Is this wallet an agent on file, and is it alive?
 *   GET /api/check/0xAgentWallet                 -> both networks
 *   GET /api/check/0xAgentWallet?chain=elysium   -> one network
 * Read live from the Archive and Bond contracts. Open to any origin.
 */
const headers = {
  "access-control-allow-origin": "*",
  "cache-control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300",
};

export async function GET(req: Request, { params }: { params: Promise<{ address: string }> }) {
  const address = parseAddress((await params).address);
  if (!address) return Response.json({ error: "not a wallet address" }, { status: 400, headers });
  const c = new URL(req.url).searchParams.get("chain");
  const keys = isChainKey(c) ? [c] : networksFor();
  const now = nowSeconds();
  const results = await Promise.all(keys.map((k) => checkOn(k, address, now)));
  return Response.json(
    {
      address,
      onFile: results.some((r) => r.onFile),
      checkedAt: now,
      networks: results,
    },
    { headers },
  );
}
