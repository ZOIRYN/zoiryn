import { DEFAULT_CHAIN, isChainKey, net } from "@/lib/chain";
import { readSpecimen } from "@/lib/archive";
import { badgeSvg } from "@/lib/badge";
import { nowSeconds } from "@/lib/format";

/**
 * Proof-of-life badge for one agent, as SVG.
 *   GET /api/badge/1                -> agent 1 on Robinhood Chain
 *   GET /api/badge/ZRN-0001         -> the same, by catalogue number
 *   GET /api/badge/1?chain=elysium  -> agent 1 on Elysium
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const id = Number(raw.replace(/\.svg$/i, "").replace(/^ZRN-?/i, ""));
  const c = new URL(req.url).searchParams.get("chain");
  const key = isChainKey(c) ? c : DEFAULT_CHAIN;
  const { network } = net(key);
  const ok = Number.isInteger(id) && id > 0 && id < 1_000_000;
  const record = ok ? await readSpecimen(key, id) : null;
  const svg = badgeSvg({ id: ok ? id : 0, networkName: network.name, record, now: nowSeconds() });
  return new Response(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=300, stale-while-revalidate=3600",
    },
  });
}
