import { createPublicClient, defineChain, fallback, http, type Address, type PublicClient, type Transport } from "viem";
import { NETWORKS, type Network } from "./networks";
import { abi as archiveAbi } from "./abi/ZoirynArchive";
import { abi as bondAbi } from "./abi/ZoirynBond";
import { abi as ledgerAbi } from "./abi/ZoirynLedger";
import { abi as worksAbi } from "./abi/ZoirynWorks";
import { abi as vaultAbi } from "./abi/ZoirynVault";
import { abi as arenaAbi } from "./abi/ZoirynArena";
import { abi as courtAbi } from "./abi/ZoirynCourt";

export { archiveAbi, bondAbi, ledgerAbi, worksAbi, vaultAbi, arenaAbi, courtAbi };

/**
 * One site, two networks. Every page is served for a chain key: Robinhood Chain is the
 * default, Elysium is one switch away. The key travels in the route (app/[chain]) and in
 * a cookie the visitor sets with the network switch.
 */
import { CHAIN_KEYS, DEFAULT_CHAIN, type ChainKey } from "./chain-keys";
export * from "./chain-keys";

/** Development builds: a local anvil chain (scripts/dev-chain.sh) or the Elysium testnet stand in for every key. */
const legacyRpc = process.env.NEXT_PUBLIC_ELYSIUM_RPC || "";
const localMode = (process.env.NEXT_PUBLIC_CHAIN || "").toLowerCase() === "local" || /127\.0\.0\.1|localhost/.test(legacyRpc);
const testnetMode = !localMode && process.env.NEXT_PUBLIC_NETWORK === "testnet";
/** Only real public networks offer the switch. */
export const multiChain = !localMode && !testnetMode;

const addr = (v: string | undefined) => (v && /^0x[0-9a-fA-F]{40}$/.test(v) ? (v as Address) : undefined);

/** browser RPC override per network (Next inlines only literal NEXT_PUBLIC_ names) */
const publicRpc = (k: ChainKey) => (k === "robinhood" ? process.env.NEXT_PUBLIC_ROBINHOOD_RPC || "" : process.env.NEXT_PUBLIC_ELYSIUM_RPC || "");

/** $ZOIRYN on each network (literal names so Next can inline them). */
const tokenCa = (k: ChainKey) =>
  addr(k === "robinhood" ? process.env.NEXT_PUBLIC_TOKEN_CA_ROBINHOOD : process.env.NEXT_PUBLIC_TOKEN_CA_ELYSIUM || process.env.NEXT_PUBLIC_TOKEN_CA);
const tokenLink = (k: ChainKey) => (k === "robinhood" ? process.env.NEXT_PUBLIC_TOKEN_URL_ROBINHOOD : process.env.NEXT_PUBLIC_TOKEN_URL_ELYSIUM || process.env.NEXT_PUBLIC_TOKEN_URL) || "";

/** Keyed RPC for the server (clerk, alerts), per network; the browser uses the public one. */
const serverRpcOf = (k: ChainKey) => (localMode ? legacyRpc : k === "robinhood" ? process.env.ROBINHOOD_RPC_URL : process.env.ELYSIUM_RPC_URL) || undefined;

/**
 * The server reads through the keyed RPC first and falls back to the network's public RPC
 * when the keyed one refuses (rate or capacity limits, outages), so pages keep reading the chain.
 */
export function serverTransport(keyed: string | undefined, publicUrl: string, batch = false): Transport {
  const opts = batch ? { batch: { batchSize: 5 } } : {};
  if (!keyed || keyed === publicUrl) return http(publicUrl, { ...opts, retryCount: 2 });
  return fallback([http(keyed, { ...opts, retryCount: 0 }), http(publicUrl, { ...opts, retryCount: 2 })]);
}

function networkFor(k: ChainKey): Network {
  if (localMode) {
    const base = NETWORKS.robinhood;
    return {
      ...base,
      key: "local",
      label: "Local test chain",
      contracts: {
        archive: addr(process.env.NEXT_PUBLIC_ARCHIVE_ADDRESS),
        bond: addr(process.env.NEXT_PUBLIC_BOND_ADDRESS),
        ledger: addr(process.env.NEXT_PUBLIC_LEDGER_ADDRESS),
        works: addr(process.env.NEXT_PUBLIC_WORKS_ADDRESS),
        arena: addr(process.env.NEXT_PUBLIC_ARENA_ADDRESS),
        court: addr(process.env.NEXT_PUBLIC_COURT_ADDRESS),
      },
      deployBlock: BigInt(process.env.NEXT_PUBLIC_DEPLOY_BLOCK || "0"),
      poolManager: (process.env.V4_POOL_MANAGER as Address) || base.poolManager,
      chain: defineChain({ ...base.chain, rpcUrls: { default: { http: [legacyRpc || "http://127.0.0.1:8545"] } } }),
    };
  }
  const base = testnetMode ? NETWORKS["elysium-testnet"] : NETWORKS[k];
  const rpc = publicRpc(testnetMode ? "elysium" : k);
  return rpc ? { ...base, chain: defineChain({ ...base.chain, rpcUrls: { default: { http: [rpc] } } }) } : base;
}

/**
 * Logs over any span. A keyed RPC answers the whole range at once; when an RPC refuses
 * (range or result caps), the span is halved until it fits.
 */
export async function logsInRange<T>(from: bigint, to: bigint, get: (a: bigint, b: bigint) => Promise<T[]>): Promise<T[]> {
  try {
    return await get(from, to);
  } catch (e) {
    if (to - from < 1_000n) throw e;
    const mid = from + (to - from) / 2n;
    return [...(await logsInRange(from, mid, get)), ...(await logsInRange(mid + 1n, to, get))];
  }
}

function build(key: ChainKey) {
  const network = networkFor(key);
  const chain = network.chain;
  const local = network.key === "local";
  const contracts = { ...network.contracts, token: local ? addr(process.env.NEXT_PUBLIC_TOKEN_CA) : tokenCa(key) };
  const publicUrl = chain.rpcUrls.default.http[0];
  const client = createPublicClient({ chain, transport: serverTransport(serverRpcOf(key), publicUrl, true) }) as PublicClient;
  const fromBlock = network.deployBlock;
  const envWindow = process.env.NOTES_WINDOW_BLOCKS ? BigInt(process.env.NOTES_WINDOW_BLOCKS) : undefined;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawEvents = client.getContractEvents as (a: any) => Promise<unknown[]>;
  /** client.getContractEvents that survives RPC range limits on fast chains. */
  const events = (async (args: { fromBlock?: bigint; toBlock?: bigint }) => {
    const from = args.fromBlock ?? fromBlock;
    const to = args.toBlock ?? (await client.getBlockNumber());
    return logsInRange(from, to, (a, b) => rawEvents({ ...args, fromBlock: a, toBlock: b }));
  }) as unknown as PublicClient["getContractEvents"];

  return {
    key,
    network,
    chain,
    contracts,
    client,
    fromBlock,
    events,
    isTestnet: network.testnet,
    /** Where the addresses on screen live, stated plainly. */
    networkLabel: network.label,
    /** The "Network" reading on page headers. */
    networkReading: {
      label: "Network",
      value: local ? "Local" : network.testnet ? "Testnet" : "Mainnet",
      note: local ? "development" : network.name,
    },
    /** Gas asset (ETH on Robinhood Chain, HYPE on Elysium). */
    NATIVE: network.native,
    isLive: Boolean(contracts.archive),
    /**
     * The real $ZOIRYN is live on this network: a token address is set and it is not the
     * local test chain. Until then the token page and every link to it stay hidden.
     */
    tokenLive: Boolean(contracts.token) && !local,
    tokenUrl: tokenLink(key),
    notesWindow: envWindow ?? network.notesWindow,
    historyWindow: envWindow ?? network.historyWindow,
    serverRpc: () => serverRpcOf(key),
    /** Keyed RPC with the public one behind it, for server-side clients. */
    serverTransport: () => serverTransport(serverRpcOf(key), publicUrl),
    explorer: (kind: "address" | "tx" | "token", value: string) => `${chain.blockExplorers!.default.url}/${kind}/${value}`,
    /** Scan from the deploy block to head, splitting wherever the RPC needs it. */
    scanLogs: async <T,>(fetch: (from: bigint, to: bigint) => Promise<T[]>, start = fromBlock): Promise<T[]> =>
      logsInRange(start, await client.getBlockNumber(), fetch),
    /** A link that opens this page on this network, for sharing. */
    share: (path: string) => (key === DEFAULT_CHAIN ? path : `${path}${path.includes("?") ? "&" : "?"}chain=${key}`),
  };
}

export type Net = ReturnType<typeof build>;
const built = new Map<ChainKey, Net>();

/** Everything ZOIRYN knows about one network: addresses, client, labels. */
export function net(key: ChainKey = DEFAULT_CHAIN): Net {
  let n = built.get(key);
  if (!n) built.set(key, (n = build(key)));
  return n;
}

/** Networks with a live registry, for the clerk crons and alerts. */
export const liveNets = () => (multiChain ? CHAIN_KEYS.map(net) : [net(DEFAULT_CHAIN)]).filter((n) => n.isLive);

/** Public channels linked from the header and footer; each is hidden until set. */
export const social = {
  x: process.env.NEXT_PUBLIC_X_URL || "",
  github: process.env.NEXT_PUBLIC_GITHUB_URL || "",
  /** bot username without @ */
  telegramBot: process.env.NEXT_PUBLIC_TELEGRAM_BOT || "",
};

export const erc20Abi = [
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "a", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "o", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;
