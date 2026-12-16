import { getAddress, isAddress, type Address } from "viem";
import { archiveAbi, CHAIN_KEYS, multiChain, net, DEFAULT_CHAIN, type ChainKey } from "./chain";
import { readSpecimen, type SpecimenRecord } from "./archive";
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
    agentWallet: Address;
    keeper: Address;
    heir: Address;
    mandate: string | null;
    model: string | null;
    bornAt: number;
    lastHeartbeat: number;
    silentSeconds: number;
    willDays: number;
    bond: { held: string; releasing: string } | null;
    score: number | null;
    scoredAt: number | null;
    record: string;
    badge: string;
    evidence: string;
    registration: string;
  };
};

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://zoiryn.com").replace(/\/$/, "");

export function parseAddress(raw: string | null | undefined): Address | null {
  const v = (raw || "").trim();
  return isAddress(v, { strict: false }) ? getAddress(v) : null;
}

export async function checkOn(key: ChainKey, address: Address, now: number): Promise<AgentCheck> {
  const { contracts, client, network } = net(key);
  const base: AgentCheck = { network: key, networkName: network.name, chainId: network.chain.id, readable: false, onFile: false };
  if (!contracts.archive) return base;
  try {
    const id = Number(await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "idOfAgent", args: [address] }));
    if (!id) return { ...base, readable: true };
    const s = await readSpecimen(key, id);
    if (!s) return { ...base, readable: true };
    return { ...base, readable: true, onFile: true, agent: summarize(key, s, now) };
  } catch {
    return base;
  }
}

export type AgentSummary = NonNullable<AgentCheck["agent"]>;

/** "7", "ZRN-0007" or "zrn7" -> 7; anything else -> null. */
export function parseAgentId(raw: string | null | undefined): number | null {
  const id = Number(String(raw ?? "").trim().replace(/\.(json|svg)$/i, "").replace(/^ZRN-?/i, ""));
  return Number.isInteger(id) && id > 0 && id < 1_000_000 ? id : null;
}

/** One agent's record as the public API states it. */
export function summarize(key: ChainKey, s: SpecimenRecord, now: number): AgentSummary {
  const { share } = net(key);
  const silent = Math.max(0, now - s.lastSeen);
  const status = s.deceased ? "closed" : silent / 86400 > s.willDays ? "inactive" : "active";
  return {
    id: s.id,
    catalogue: catalogNo(s.id),
    name: s.meta.name || null,
    status,
    confirmed: s.confirmed,
    agentWallet: s.agent,
    keeper: s.keeper,
    heir: s.heir,
    mandate: s.meta.mandate || null,
    model: s.meta.model || null,
    bornAt: s.bornAt,
    lastHeartbeat: s.lastSeen,
    silentSeconds: silent,
    willDays: s.willDays,
    bond: s.bond ? { held: s.bond.held, releasing: s.bond.releasing } : null,
    score: s.report ? s.report.score : null,
    scoredAt: s.report ? s.report.at : null,
    record: `${SITE_URL}${share(`/archive/${s.id}`)}`,
    badge: `${SITE_URL}${share(`/api/badge/${s.id}`)}`,
    evidence: `${SITE_URL}/api/evidence/${s.id}${key === DEFAULT_CHAIN ? "" : `?chain=${key}`}`,
    registration: `${SITE_URL}/api/agent/${s.id}/registration.json${key === DEFAULT_CHAIN ? "" : `?chain=${key}`}`,
  };
}

/** Every live network, the visitor's own first. */
export function networksFor(first: ChainKey = DEFAULT_CHAIN): ChainKey[] {
  const all = multiChain ? [...CHAIN_KEYS] : [DEFAULT_CHAIN];
  return [first, ...all.filter((k) => k !== first)].filter((k) => all.includes(k));
}
