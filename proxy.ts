import { NextResponse, type NextRequest } from "next/server";
import { CHAIN_COOKIE, DEFAULT_CHAIN, isChainKey } from "@/lib/chain-keys";

/**
 * One site, two networks. Addresses stay the same on both (zoiryn.com/archive); the
 * network comes from the visitor's choice (a cookie set by the network switch) or from
 * ?chain=elysium on a shared link, and the request is served from app/[chain].
 */
export function proxy(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const first = pathname.split("/")[1];
  // already addressed to a network (internal links Next builds, e.g. share images)
  if (isChainKey(first)) return NextResponse.next();

  const asked = searchParams.get("chain");
  const saved = req.cookies.get(CHAIN_COOKIE)?.value;
  const chain = isChainKey(asked) ? asked : isChainKey(saved) ? saved : DEFAULT_CHAIN;

  const url = req.nextUrl.clone();
  url.pathname = `/${chain}${pathname === "/" ? "" : pathname}`;
  const res = NextResponse.rewrite(url);
  // a shared Elysium link keeps the visitor on Elysium as they click around
  if (isChainKey(asked) && asked !== saved) {
    res.cookies.set(CHAIN_COOKIE, asked, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  return res;
}

export const config = {
  // pages only: not the API, Next's own files, or files with an extension
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
