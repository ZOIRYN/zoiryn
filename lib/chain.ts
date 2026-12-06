import { createPublicClient, defineChain, http, type Address } from "viem";
import { abi as archiveAbi } from "./abi/ZoirynArchive";
import { abi as bondAbi } from "./abi/ZoirynBond";
import { abi as ledgerAbi } from "./abi/ZoirynLedger";
import { abi as worksAbi } from "./abi/ZoirynWorks";
import { abi as vaultAbi } from "./abi/ZoirynVault";
import { abi as arenaAbi } from "./abi/ZoirynArena";
import { abi as courtAbi } from "./abi/ZoirynCourt";

export { archiveAbi, bondAbi, ledgerAbi, worksAbi, vaultAbi, arenaAbi, courtAbi };

export const isTestnet = process.env.NEXT_PUBLIC_NETWORK === "testnet";

/** Kinetiq's Elysium (not the unrelated chains 1338/1339 that viem ships as "elysium"). */
export const elysium = defineChain({
  id: isTestnet ? 99801 : 99901,
  name: isTestnet ? "Elysium Testnet" : "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: {
    default: {
      http: [process.env.NEXT_PUBLIC_ELYSIUM_RPC || (isTestnet ? "https://testnet-rpc.elysium.kinetiq.xyz" : "https://rpc.elysium.kinetiq.xyz")],
    },
  },
  blockExplorers: {
    default: { name: "Elysium Explorer", url: isTestnet ? "https://elysium.kinetiq.xyz/testnet-explorer" : "https://elysium.kinetiq.xyz" },
  },
  testnet: isTestnet,
});

const rpcHost = process.env.NEXT_PUBLIC_ELYSIUM_RPC || "";
/** Where the addresses on screen live, stated plainly. */
export const networkLabel = /127\.0\.0\.1|localhost/.test(rpcHost)
  ? "Local test chain"
  : isTestnet
    ? "Elysium testnet"
    : "Elysium mainnet";

const addr = (v: string | undefined) => (v && /^0x[0-9a-fA-F]{40}$/.test(v) ? (v as Address) : undefined);

export const contracts = {
  archive: addr(process.env.NEXT_PUBLIC_ARCHIVE_ADDRESS),
  bond: addr(process.env.NEXT_PUBLIC_BOND_ADDRESS),
  ledger: addr(process.env.NEXT_PUBLIC_LEDGER_ADDRESS),
  works: addr(process.env.NEXT_PUBLIC_WORKS_ADDRESS),
  arena: addr(process.env.NEXT_PUBLIC_ARENA_ADDRESS),
  court: addr(process.env.NEXT_PUBLIC_COURT_ADDRESS),
  token: addr(process.env.NEXT_PUBLIC_TOKEN_CA),
};

/** Block the archive was deployed at; log scans start here. */
/**
 * The real $ZOIRYN is live: a token address is set on a public network. A local test token
 * does not count. Until then the token page and every link to it stay hidden.
 */
export const tokenLive = Boolean(contracts.token) && networkLabel !== "Local test chain";

export const fromBlock = BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK || "0");

export const tokenUrl = process.env.NEXT_PUBLIC_TOKEN_URL || "";

/** Public channels linked from the header and footer; each is hidden until set. */
export const social = {
  x: process.env.NEXT_PUBLIC_X_URL || "",
  github: process.env.NEXT_PUBLIC_GITHUB_URL || "",
  /** bot username without @ */
  telegramBot: process.env.NEXT_PUBLIC_TELEGRAM_BOT || "",
};
export const isLive = Boolean(contracts.archive);

export const explorer = (kind: "address" | "tx" | "token", value: string) =>
  `${elysium.blockExplorers.default.url}/${kind}/${value}`;

export const erc20Abi = [
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "a", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "o", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

// On the server a keyed RPC (ELYSIUM_RPC_URL) is preferred; the browser uses the public one.
export const client = createPublicClient({
  chain: elysium,
  transport: http(process.env.ELYSIUM_RPC_URL || undefined, { batch: { batchSize: 5 } }),
});

/** eth_getLogs on the public RPC caps results; scan in windows. */
export async function scanLogs<T>(fetch: (from: bigint, to: bigint) => Promise<T[]>, start = fromBlock, step = 50_000n): Promise<T[]> {
  const head = await client.getBlockNumber();
  const out: T[] = [];
  for (let from = start; from <= head; from += step) {
    const to = from + step - 1n > head ? head : from + step - 1n;
    out.push(...(await fetch(from, to)));
  }
  return out;
}
