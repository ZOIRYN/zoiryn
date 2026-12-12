"use client";

import { createContext, useContext } from "react";
import { DEFAULT_CHAIN, net, type ChainKey, type Net } from "./chain";

const NetCtx = createContext<ChainKey>(DEFAULT_CHAIN);

/** The network the current page reads from, set once by the [chain] layout. */
export function NetProvider({ chain, children }: { chain: ChainKey; children: React.ReactNode }) {
  return <NetCtx.Provider value={chain}>{children}</NetCtx.Provider>;
}

/** Addresses, client and labels of the page's network. */
export const useNet = (): Net => net(useContext(NetCtx));
