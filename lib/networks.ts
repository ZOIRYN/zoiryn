import { defineChain, type Address, type Chain } from "viem";

/**
 * Every network ZOIRYN runs on. The site serves all of them; Robinhood Chain is the default.
 * Contract addresses are public and live here. The "local" network (anvil) takes its
 * addresses and RPC from the environment instead.
 */
export type NetworkKey = "robinhood" | "elysium" | "elysium-testnet" | "local";

export type Contracts = {
  archive?: Address;
  bond?: Address;
  ledger?: Address;
  works?: Address;
  arena?: Address;
  court?: Address;
};

export type Network = {
  key: NetworkKey;
  /** short public name, used in copy: "read from Robinhood Chain" */
  name: string;
  /** label for the network row in stat strips */
  label: string;
  chain: Chain;
  /** one line on what the network is, for the documentation */
  about: string;
  /** gas asset symbol */
  native: string;
  contracts: Contracts;
  deployBlock: bigint;
  /** Uniswap v4 PoolManager the arena reads prices from */
  poolManager: Address;
  /** an example arena question for this network */
  examplePair: string;
  /** how far back (in blocks) the field notes and a dossier read life events */
  notesWindow: bigint;
  historyWindow: bigint;
  testnet: boolean;
};

const robinhoodChain = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } },
  blockExplorers: { default: { name: "Robinhood Chain Explorer", url: "https://robinhoodchain.blockscout.com" } },
});

/** Kinetiq's Elysium (not the unrelated chains 1338/1339 that viem ships as "elysium"). */
const elysiumChain = (testnet: boolean) =>
  defineChain({
    id: testnet ? 99801 : 99901,
    name: testnet ? "Elysium Testnet" : "Elysium",
    nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
    rpcUrls: { default: { http: [testnet ? "https://testnet-rpc.elysium.kinetiq.xyz" : "https://rpc.elysium.kinetiq.xyz"] } },
    blockExplorers: {
      default: { name: "Elysium Explorer", url: testnet ? "https://elysium.kinetiq.xyz/testnet-explorer" : "https://elysium.kinetiq.xyz" },
    },
    testnet,
  });

export const NETWORKS: Record<Exclude<NetworkKey, "local">, Network> = {
  robinhood: {
    key: "robinhood",
    name: "Robinhood Chain",
    label: "Robinhood Chain mainnet",
    about: "Robinhood's Arbitrum Orbit L2, chain 4663, gas paid in ETH",
    chain: robinhoodChain,
    native: "ETH",
    // filled in once the registry is deployed on Robinhood Chain (deployments/robinhood-mainnet.json)
    contracts: {
      archive: "0xC93B53b02eb504235E30C509500b2672A2788c47",
      bond: "0x9587C06a517308ea103bf4AD83252E2dbf50CcE7",
      ledger: "0x8B713591122B282678bf7574c44E0Ee368505bD3",
      works: "0x58bd2abA583A22b3351FC5127b6d6EEE7dB42686",
      arena: "0x926392D63F4dDafE6De15775b8bf65C497F45197",
      court: "0xB3F223255813345fa1ccA87C9Bbd86394B9b8774",
    },
    deployBlock: 136525390n,
    poolManager: "0x8366a39cc670b4001a1121b8f6a443a643e40951",
    examplePair: "ETH/USDG",
    // ~9 blocks a second (measured 2026-12-13): about 3 and 8 days
    notesWindow: 2_400_000n,
    historyWindow: 6_400_000n,
    testnet: false,
  },
  elysium: {
    key: "elysium",
    name: "Elysium",
    label: "Elysium mainnet",
    about: "Kinetiq's L2 on HyperEVM, chain 99901, gas paid in HYPE",
    chain: elysiumChain(false),
    native: "HYPE",
    contracts: {
      archive: "0x8B713591122B282678bf7574c44E0Ee368505bD3",
      bond: "0x58bd2abA583A22b3351FC5127b6d6EEE7dB42686",
      ledger: "0x926392D63F4dDafE6De15775b8bf65C497F45197",
      works: "0xB3F223255813345fa1ccA87C9Bbd86394B9b8774",
      arena: "0x9EBB67aFFE4a0C68c528b1ea7074D0328FA6B11C",
      court: "0xFe141F59A450A14d38e0348006A23FC0A34fa7c8",
    },
    deployBlock: 15663964n,
    poolManager: "0xe2e105d3f7209a9da11f83ccf3e7398a753823f1",
    examplePair: "HYPE/USDC",
    notesWindow: 200_000n,
    historyWindow: 500_000n,
    testnet: false,
  },
  "elysium-testnet": {
    key: "elysium-testnet",
    name: "Elysium",
    label: "Elysium testnet",
    about: "the Elysium testnet, chain 99801, gas paid in testnet HYPE",
    chain: elysiumChain(true),
    native: "HYPE",
    contracts: {},
    deployBlock: 0n,
    poolManager: "0xe2e105d3f7209a9da11f83ccf3e7398a753823f1",
    examplePair: "HYPE/USDC",
    notesWindow: 200_000n,
    historyWindow: 500_000n,
    testnet: true,
  },
};

/** The networks a visitor can switch between, in menu order. */
export const PUBLIC_NETWORKS = [NETWORKS.robinhood, NETWORKS.elysium];
