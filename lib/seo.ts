import type { Metadata } from "next";
import { DEFAULT_CHAIN, keyOf, type ChainKey } from "./chain-keys";

/**
 * Every page is served for both networks at one address; the network comes from a cookie or
 * from ?chain=elysium. The canonical address names the network whenever it is not the default,
 * so search engines read the Robinhood and Elysium editions as the two pages they are.
 */
export function canonical(chain: ChainKey, path: string): Metadata["alternates"] {
  return { canonical: chain === DEFAULT_CHAIN ? path : `${path}?chain=${chain}` };
}

/** generateMetadata for a page whose metadata is otherwise fixed. */
export function withCanonical(meta: Metadata, path: string) {
  return async ({ params }: { params: Promise<{ chain: string }> }): Promise<Metadata> => ({
    ...meta,
    alternates: canonical(keyOf((await params).chain), path),
  });
}
