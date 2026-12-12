/** The networks the site serves, kept apart from lib/chain so proxy.ts stays small. */
export const CHAIN_KEYS = ["robinhood", "elysium"] as const;
export type ChainKey = (typeof CHAIN_KEYS)[number];
export const DEFAULT_CHAIN: ChainKey = "robinhood";
export const CHAIN_COOKIE = "zoiryn-chain";
export const isChainKey = (v: unknown): v is ChainKey => v === "robinhood" || v === "elysium";

/** The route's [chain] param as a key (the layout has already refused anything else). */
export const keyOf = (c: string): ChainKey => (isChainKey(c) ? c : DEFAULT_CHAIN);
