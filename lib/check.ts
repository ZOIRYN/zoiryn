import { getAddress, isAddress, type Address } from "viem";
import { archiveAbi, CHAIN_KEYS, multiChain, net, DEFAULT_CHAIN, type ChainKey } from "./chain";
import { readSpecimen } from "./archive";
import { catalogNo } from "./format";

/**
 * "Is this wallet an agent on file?" Answered from the Archive's idOfAgent mapping, then the
 * agent's record. Used by /check and by GET /api/check/<address>, so another agent can ask
 * before it trusts a counterparty.
 */

export type AgentCheck = {
  network: ChainKey;
  networkName: string;
  chainId: number;
  /** false when the registry is not deployed on this network or could not be read */
  readable: boolean;
  onFile: boolean;
  agent?: {
    id: number;
    catalogue: string;
    name: string | null;
    status: "active" | "inactive" | "closed";
    confirmed: boolean;
    keeper: Address;
    heir: Address;
    bornAt: number;
    lastHeartbeat: number;
    silentSeconds: number;
    willDays: number;
    bond: { held: string; releasing: string } | null;
    score: number | null;
    record: string;
    badge: string;
  };
};

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://zoiryn.com").replace(/\/$/, "");

export function parseAddress(raw: string | null | undefined): Address | null {
  const v = (raw || "").trim();
  return isAddress(v, { strict: false }) ? getAddress(v) : null;
}

export async function checkOn(key: ChainKey, address: Address, now: number): Promise<AgentCheck> {
  const { contracts, client, network, share } = net(key);
  const base: AgentCheck = { network: key, networkName: network.name, chainId: network.chain.id, readable: false, onFile: false };
  if (!contracts.archive) return base;
  try {
    const id = Number(await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "idOfAgent", args: [address] }));
    if (!id) return { ...base, readable: true };
    const s = await readSpecimen(key, id);
    if (!s) return { ...base, readable: true };
    const silent = Math.max(0, now - s.lastSeen);
    const status = s.deceased ? "closed" : silent / 86400 > s.willDays ? "inactive" : "active";
    return {
      ...base,
      readable: true,
      onFile: true,
      agent: {
        id,
        catalogue: catalogNo(id),
        name: s.meta.name || null,
        status,
        confirmed: s.confirmed,
        keeper: s.keeper,
        heir: s.heir,
        bornAt: s.bornAt,
        lastHeartbeat: s.lastSeen,
        silentSeconds: silent,
        willDays: s.willDays,
        bond: s.bond ? { held: s.bond.held, releasing: s.bond.releasing } : null,
        score: s.report ? s.report.score : null,
        record: `${SITE_URL}${share(`/archive/${id}`)}`,
        badge: `${SITE_URL}${share(`/api/badge/${id}`)}`,
      },
    };
  } catch {
    return base;
  }
}

/** Every live network, the visitor's own first. */
export function networksFor(first: ChainKey = DEFAULT_CHAIN): ChainKey[] {
  const all = multiChain ? [...CHAIN_KEYS] : [DEFAULT_CHAIN];
  return [first, ...all.filter((k) => k !== first)].filter((k) => all.includes(k));
}
