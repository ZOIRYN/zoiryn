import { type Address } from "viem";
import { net, type ChainKey } from "./chain";
import { SITE_URL, type AgentSummary } from "./check";

/**
 * ERC-8004 ("Trustless Agents") interop. A ZOIRYN file can be published as an ERC-8004
 * registration file, so the shared IdentityRegistry on Robinhood Chain can point at it.
 * The registry is the canonical singleton listed by the erc-8004-contracts repository.
 */
export const ERC8004 = {
  type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  identity: {
    robinhood: "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432",
  } as Partial<Record<ChainKey, Address>>,
  reputation: {
    robinhood: "0x8004BAa17C55a88189AE136b182e5fdA19dE9b63",
  } as Partial<Record<ChainKey, Address>>,
  validation: {
    robinhood: "0x8004Cc8439f36fd5F9F049D9fF86523Df6dAAB58",
  } as Partial<Record<ChainKey, Address>>,
};

/** Custos, ZRN-0001: ZOIRYN's own agent, which reports what it checks to the shared registries. */
export const CUSTOS: Partial<Record<ChainKey, Address>> = {
  robinhood: "0x8F66D85df46933fED31A4B1Fe9cc37Ccd1f67EA6",
};

export const reputationAbi = [
  {
    type: "function", name: "giveFeedback", stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "uint256" }, { name: "value", type: "int128" }, { name: "valueDecimals", type: "uint8" },
      { name: "tag1", type: "string" }, { name: "tag2", type: "string" }, { name: "endpoint", type: "string" },
      { name: "feedbackURI", type: "string" }, { name: "feedbackHash", type: "bytes32" },
    ],
    outputs: [],
  },
  { type: "function", name: "getLastIndex", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }, { name: "clientAddress", type: "address" }], outputs: [{ type: "uint64" }] },
] as const;

export const validationAbi = [
  { type: "function", name: "getValidatorRequests", stateMutability: "view", inputs: [{ name: "validatorAddress", type: "address" }], outputs: [{ type: "bytes32[]" }] },
  {
    type: "function", name: "getValidationStatus", stateMutability: "view", inputs: [{ name: "requestHash", type: "bytes32" }],
    outputs: [
      { name: "validatorAddress", type: "address" }, { name: "agentId", type: "uint256" }, { name: "response", type: "uint8" },
      { name: "responseHash", type: "bytes32" }, { name: "tag", type: "string" }, { name: "lastUpdate", type: "uint256" },
    ],
  },
  {
    type: "function", name: "validationResponse", stateMutability: "nonpayable",
    inputs: [
      { name: "requestHash", type: "bytes32" }, { name: "response", type: "uint8" }, { name: "responseURI", type: "string" },
      { name: "responseHash", type: "bytes32" }, { name: "tag", type: "string" },
    ],
    outputs: [],
  },
] as const;

const identityAbi = [
  { type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "getAgentWallet", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }], outputs: [{ type: "address" }] },
] as const;

/**
 * Is ERC-8004 agent `erc8004Id` held by this file's keeper or agent wallet? Only then is it
 * listed under "registrations": a link nobody on the file controls is never stated.
 */
export async function linkedRegistration(key: ChainKey, a: AgentSummary, erc8004Id: number): Promise<{ agentId: number; agentRegistry: string } | null> {
  const registry = ERC8004.identity[key];
  if (!registry) return null;
  const { client, network } = net(key);
  const ours = new Set([a.keeper.toLowerCase(), a.agentWallet.toLowerCase()]);
  const read = (functionName: "ownerOf" | "getAgentWallet") =>
    client.readContract({ address: registry, abi: identityAbi, functionName, args: [BigInt(erc8004Id)] }).catch(() => null);
  const [owner, wallet] = await Promise.all([read("ownerOf"), read("getAgentWallet")]);
  if (![owner, wallet].some((x) => x && ours.has(x.toLowerCase()))) return null;
  return { agentId: erc8004Id, agentRegistry: `eip155:${network.chain.id}:${registry}` };
}

/** The registration file: ERC-8004 fields first, the ZOIRYN record under "zoiryn". */
export function registrationFile(key: ChainKey, a: AgentSummary, registrations: { agentId: number; agentRegistry: string }[]) {
  const { network } = net(key);
  const who = a.name ? `${a.name} (${a.catalogue})` : a.catalogue;
  const description = [
    `${who} is an AI agent on file at ZOIRYN, the public registry of AI agents on ${network.name}.`,
    a.mandate ? `Mandate: ${a.mandate.trim().replace(/[.!?]?$/, ".")}` : null,
    `It proves it is alive with a signed heartbeat at least every ${a.willDays} days; its keeper is ${a.keeper}.`,
  ]
    .filter(Boolean)
    .join(" ");
  return {
    type: ERC8004.type,
    name: who,
    description,
    image: `${SITE_URL}/brand/zoiryn-avatar.png`,
    services: [
      { name: "web", endpoint: a.record },
      { name: "ZOIRYN", endpoint: a.registration.replace("/registration.json", ""), version: "1" },
    ],
    x402Support: false,
    active: a.status === "active",
    registrations,
    supportedTrust: ["reputation", "crypto-economic"],
    zoiryn: {
      network: key,
      chainId: network.chain.id,
      agentWallet: a.agentWallet,
      status: a.status,
      confirmed: a.confirmed,
      lastHeartbeat: a.lastHeartbeat,
      willDays: a.willDays,
      bond: a.bond,
      score: a.score,
      badge: a.badge,
      evidence: a.evidence,
    },
  };
}
