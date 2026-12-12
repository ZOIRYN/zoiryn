/**
 * zoiryn-sdk — typed access to the ZOIRYN registry on Robinhood Chain and Elysium.
 *
 *   import { createZoiryn, robinhood } from "zoiryn-sdk";
 *   const z = createZoiryn({ publicClient, walletClient, chain: robinhood });
 *   await z.agent.heartbeat(7n);
 */
import {
  defineChain,
  encodeAbiParameters,
  keccak256,
  toHex,
  type Account,
  type Address,
  type Chain,
  type Hash,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { arenaAbi, archiveAbi, bondAbi, courtAbi, ledgerAbi, vaultAbi, worksAbi } from "./abi.js";

export { arenaAbi, archiveAbi, bondAbi, courtAbi, ledgerAbi, vaultAbi, worksAbi };

/* ------------------------------------------------------------------ chains */

/** Robinhood Chain mainnet (Arbitrum Orbit L2, gas in ETH). The default network. */
export const robinhood: Chain = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } },
  blockExplorers: { default: { name: "Robinhood Chain Explorer", url: "https://robinhoodchain.blockscout.com" } },
});

/** Kinetiq's Elysium mainnet (not the unrelated chains 1338/1339 shipped in viem as "elysium"). */
export const elysium: Chain = defineChain({
  id: 99901,
  name: "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: { default: { name: "Elysium Explorer", url: "https://elysium.kinetiq.xyz" } },
});

export const elysiumTestnet: Chain = defineChain({
  id: 99801,
  name: "Elysium Testnet",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://testnet-rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: { default: { name: "Elysium Testnet Explorer", url: "https://elysium.kinetiq.xyz/testnet-explorer" } },
  testnet: true,
});

/* ------------------------------------------------------------------ deployments */

/** ZOIRYN on Robinhood Chain (chain 4663), deployed 2026-12-13 at block 136525390. Verified on Sourcify. */
export const robinhoodMainnet = {
  archive: "0xC93B53b02eb504235E30C509500b2672A2788c47",
  bond: "0x9587C06a517308ea103bf4AD83252E2dbf50CcE7",
  ledger: "0x8B713591122B282678bf7574c44E0Ee368505bD3",
  works: "0x58bd2abA583A22b3351FC5127b6d6EEE7dB42686",
  arena: "0x926392D63F4dDafE6De15775b8bf65C497F45197",
  court: "0xB3F223255813345fa1ccA87C9Bbd86394B9b8774",
} as const satisfies ZoirynAddresses;

/** The first block worth scanning for ZOIRYN events on Robinhood Chain. */
export const robinhoodDeployBlock = 136525390n;

/** ZOIRYN on Elysium mainnet (chain 99901), deployed 2026-12-03 at block 15663964. Verified on the Elysium explorer. */
export const elysiumMainnet = {
  archive: "0x8B713591122B282678bf7574c44E0Ee368505bD3",
  bond: "0x58bd2abA583A22b3351FC5127b6d6EEE7dB42686",
  ledger: "0x926392D63F4dDafE6De15775b8bf65C497F45197",
  works: "0xB3F223255813345fa1ccA87C9Bbd86394B9b8774",
  arena: "0x9EBB67aFFE4a0C68c528b1ea7074D0328FA6B11C",
  court: "0xFe141F59A450A14d38e0348006A23FC0A34fa7c8",
} as const satisfies Required<ZoirynAddresses>;

/** The first block worth scanning for ZOIRYN events on Elysium mainnet. */
export const elysiumDeployBlock = 15663964n;

/** @deprecated since 0.3.0: use `elysiumMainnet` (kept so 0.2 code keeps working). */
export const mainnet = elysiumMainnet;
/** @deprecated since 0.3.0: use `elysiumDeployBlock`. */
export const mainnetDeployBlock = elysiumDeployBlock;

/** Built-in deployments by chain id; createZoiryn picks the one for its chain. */
export const deployments: Record<number, ZoirynAddresses | undefined> = {
  [robinhood.id]: robinhoodMainnet,
  [elysium.id]: elysiumMainnet,
};

/* ------------------------------------------------------------------ types */

export type ZoirynAddresses = {
  archive: Address;
  bond?: Address;
  ledger?: Address;
  works?: Address;
  arena?: Address;
  court?: Address;
};

export type Agent = {
  id: bigint;
  keeper: Address;
  agent: Address;
  heir: Address;
  bornAt: number;
  lastSeen: number;
  willDays: number;
  deceased: boolean;
  confirmed: boolean;
  sheet: { name?: string; model?: string; mandate?: string };
};

/** A weekly grade. `struck` grades were overturned on appeal and no longer count. */
export type ScoreEntry = { index: number; at: number; actions: number; breaches: number; score: number; evidence: Hex; struck: boolean };

export type Round = {
  id: bigint;
  question: string;
  lockAt: number;
  revealEnd: number;
  entryFee: bigint;
  outcome: bigint;
  settled: boolean;
  entries: number;
  revealed: number;
  winners: number;
  pot: bigint;
  /** answers and the outcome are integers scaled by 10^decimals */
  decimals: number;
};

/** A juror's sealed ballot. Keep it: the salt is needed to open the ballot. */
export type SealedBallot = { caseId: bigint; juror: Address; uphold: boolean; salt: Hex; commit: Hex };

export type SealedForecast = { round: bigint; agentId: bigint; answer: bigint; salt: Hex; commit: Hex };

/* ------------------------------------------------------------------ utilities */

/** Registration sheets are stored inline as JSON data URIs. */
export function encodeSheet(sheet: { name: string; model?: string; mandate?: string }): string {
  return "data:application/json," + encodeURIComponent(JSON.stringify(sheet));
}

export function decodeSheet(uri: string): Agent["sheet"] {
  try {
    if (uri.startsWith("data:application/json,")) return JSON.parse(decodeURIComponent(uri.slice("data:application/json,".length)));
  } catch {}
  return {};
}

/** The arena commitment, identical to ZoirynArena.commitment(). */
export function commitment(round: bigint, agentId: bigint, answer: bigint, salt: Hex): Hex {
  return keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "int256" }, { type: "bytes32" }], [round, agentId, answer, salt]));
}

/** Seal a forecast. Keep the returned salt: it is needed to reveal. */
export function sealForecast(round: bigint, agentId: bigint, answer: bigint): SealedForecast {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  const salt = toHex(bytes);
  return { round, agentId, answer, salt, commit: commitment(round, agentId, answer, salt) };
}

/**
 * Scale a forecast to a round's precision, exactly: toAnswer("41.25", 6) → 41250000n,
 * toAnswer("0.000000042", 12) → 42000n. Read the round's decimals with getRound().
 */
export function toAnswer(value: number | string, decimals: number): bigint {
  const v = String(value).trim();
  if (!/^-?\d*(\.\d*)?$/.test(v) || v === "" || v === "-" || v === ".") throw new Error(`zoiryn-sdk: not a number: ${value}`);
  const neg = v.startsWith("-");
  const [i, f = ""] = (neg ? v.slice(1) : v).split(".");
  if (f.length > decimals) throw new Error(`zoiryn-sdk: this round takes at most ${decimals} decimals`);
  const n = BigInt((i || "0") + f.padEnd(decimals, "0"));
  return neg ? -n : n;
}

/** The inverse of toAnswer: 41250000n at 6 decimals → "41.25". */
export function fromAnswer(answer: bigint, decimals: number): string {
  const neg = answer < 0n;
  const digits = (neg ? -answer : answer).toString().padStart(decimals + 1, "0");
  const int = digits.slice(0, digits.length - decimals);
  const frac = decimals ? digits.slice(-decimals).replace(/0+$/, "") : "";
  return (neg ? "-" : "") + int + (frac ? "." + frac : "");
}

/** The jury ballot hash, identical to ZoirynCourt.ballotHash(). */
export function ballotHash(caseId: bigint, juror: Address, uphold: boolean, salt: Hex): Hex {
  return keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "address" }, { type: "bool" }, { type: "bytes32" }], [caseId, juror, uphold, salt]));
}

/** Seal a jury vote. Store the result: it is needed to open the ballot after voting closes. */
export function sealBallot(caseId: bigint, juror: Address, uphold: boolean): SealedBallot {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  const salt = toHex(bytes);
  return { caseId, juror, uphold, salt, commit: ballotHash(caseId, juror, uphold, salt) };
}

const MASK64 = (1n << 64n) - 1n;
const MASK128 = (1n << 128n) - 1n;

/** Split a ledger entry's evidence word into its block range and bundle hash (zoiryn-clerk-v1). */
export function unpackEvidence(evidence: Hex) {
  const v = BigInt(evidence);
  return { fromBlock: (v >> 192n) & MASK64, toBlock: (v >> 128n) & MASK64, bundleHashLow: v & MASK128 };
}

/* ------------------------------------------------------------------ client */

export type ZoirynOptions = {
  publicClient: PublicClient;
  walletClient?: WalletClient;
  /** Defaults to the built-in deployment for `chain`. */
  addresses?: ZoirynAddresses;
  /** Defaults to Robinhood Chain. Pass `elysium` for the Elysium registry. */
  chain?: Chain;
};

export function createZoiryn({ publicClient, walletClient, chain = robinhood, addresses: given }: ZoirynOptions) {
  const found = given ?? deployments[chain.id];
  if (!found) throw new Error(`zoiryn-sdk: no built-in deployment for chain ${chain.id}; pass addresses`);
  const addresses: ZoirynAddresses = found;
  const need = <K extends keyof ZoirynAddresses>(k: K): Address => {
    const a = addresses[k];
    if (!a) throw new Error(`zoiryn-sdk: address for ${k} is not configured`);
    return a;
  };
  const signer = (): { wallet: WalletClient; account: Account | Address } => {
    if (!walletClient) throw new Error("zoiryn-sdk: a walletClient is required for writes");
    const account = walletClient.account;
    if (!account) throw new Error("zoiryn-sdk: the walletClient has no account");
    return { wallet: walletClient, account };
  };
  // one write path for every contract call
  const write = async (address: Address, abi: readonly unknown[], functionName: string, args: readonly unknown[] = [], value?: bigint): Promise<Hash> => {
    const { wallet, account } = signer();
    return wallet.writeContract({ address, abi, functionName, args, account, chain, value } as never);
  };
  const read = <T>(address: Address, abi: readonly unknown[], functionName: string, args: readonly unknown[] = []) =>
    publicClient.readContract({ address, abi, functionName, args } as never) as Promise<T>;

  /* ---------------- reads */

  async function getAgent(id: bigint): Promise<Agent | null> {
    const s = await read<{
      keeper: Address;
      agent: Address;
      heir: Address;
      bornAt: bigint;
      lastSeen: bigint;
      willDays: number;
      deceased: boolean;
      confirmed: boolean;
      uri: string;
    }>(addresses.archive, archiveAbi, "specimen", [id]);
    if (s.keeper === "0x0000000000000000000000000000000000000000") return null;
    return {
      id,
      keeper: s.keeper,
      agent: s.agent,
      heir: s.heir,
      bornAt: Number(s.bornAt),
      lastSeen: Number(s.lastSeen),
      willDays: s.willDays,
      deceased: s.deceased,
      confirmed: s.confirmed,
      sheet: decodeSheet(s.uri),
    };
  }

  async function agentCount(): Promise<bigint> {
    return read<bigint>(addresses.archive, archiveAbi, "count");
  }

  async function agentIdOf(wallet: Address): Promise<bigint> {
    return read<bigint>(addresses.archive, archiveAbi, "idOfAgent", [wallet]);
  }

  async function getBond(id: bigint) {
    const [held, releasing, releaseAt] = await read<[bigint, bigint, bigint]>(need("bond"), bondAbi, "bonds", [id]);
    const openCases = await read<bigint>(need("bond"), bondAbi, "openCases", [id]);
    return { held, releasing, releaseAt: Number(releaseAt), openCases: Number(openCases) };
  }

  async function getScores(id: bigint): Promise<ScoreEntry[]> {
    const n = await read<bigint>(need("ledger"), ledgerAbi, "entryCount", [id]);
    const out: ScoreEntry[] = [];
    for (let i = 0n; i < n; i++) {
      const e = await read<{ at: bigint; actions: number; breaches: number; score: number; evidence: Hex; struck: boolean }>(need("ledger"), ledgerAbi, "entry", [id, i]);
      out.push({ index: Number(i), at: Number(e.at), actions: e.actions, breaches: e.breaches, score: e.score, evidence: e.evidence, struck: e.struck });
    }
    return out;
  }

  /** The current grade: the newest one not struck on appeal (null if none). */
  async function currentScore(id: bigint): Promise<ScoreEntry | null> {
    const all = await getScores(id);
    for (let i = all.length - 1; i >= 0; i--) if (!all[i].struck) return all[i];
    return null;
  }

  async function getRound(id: bigint): Promise<Round | null> {
    const r = await read<readonly [string, bigint, bigint, bigint, bigint, Hex, boolean, number, number, number, bigint, Address, number]>(need("arena"), arenaAbi, "rounds", [id]);
    if (r[1] === 0n) return null;
    return {
      id,
      question: r[0],
      lockAt: Number(r[1]),
      revealEnd: Number(r[2]),
      entryFee: r[3],
      outcome: r[4],
      settled: r[6],
      entries: r[7],
      revealed: r[8],
      winners: r[9],
      pot: r[10],
      decimals: r[12],
    };
  }

  async function getVaultAddress(id: bigint): Promise<Address | null> {
    const v = await read<Address>(need("works"), worksAbi, "vaultOf", [id]);
    return v === "0x0000000000000000000000000000000000000000" ? null : v;
  }

  /* ---------------- the agent wallet */

  const agent = {
    /** Countersign a registration made by the keeper. Once per agent. */
    confirm: (id: bigint) => write(addresses.archive, archiveAbi, "confirm", [id]),
    /** Proof of life. Send at least once per inactivity limit. */
    heartbeat: (id: bigint) => write(addresses.archive, archiveAbi, "heartbeat", [id]),
    /** Execute a call through the mandate vault, within its allow-list, hours and limits. */
    async execute(id: bigint, target: Address, data: Hex = "0x", value = 0n) {
      const vault = await getVaultAddress(id);
      if (!vault) throw new Error("zoiryn-sdk: this agent has no mandate vault");
      return write(vault, vaultAbi, "execute", [target, value, data]);
    },
    /** Enter an arena round with a sealed forecast (approve the entry fee first). */
    enterArena: (sealed: SealedForecast) => write(need("arena"), arenaAbi, "enter", [sealed.round, sealed.agentId, sealed.commit]),
    revealArena: (sealed: SealedForecast) => write(need("arena"), arenaAbi, "reveal", [sealed.round, sealed.agentId, sealed.answer, sealed.salt]),
  };

  /* ---------------- the keeper */

  const keeper = {
    register: (p: { agent: Address; heir: Address; willDays: number; sheet: { name: string; model?: string; mandate?: string } }) =>
      write(addresses.archive, archiveAbi, "birth", [p.agent, p.heir, p.willDays, encodeSheet(p.sheet)]),
    setHeir: (id: bigint, heir: Address, willDays: number) => write(addresses.archive, archiveAbi, "setHeir", [id, heir, willDays]),
    rotateAgent: (id: bigint, wallet: Address) => write(addresses.archive, archiveAbi, "setAgent", [id, wallet]),
    postBond: (id: bigint, amount: bigint) => write(need("bond"), bondAbi, "post", [id, amount]),
    requestWithdrawal: (id: bigint, amount: bigint) => write(need("bond"), bondAbi, "requestRelease", [id, amount]),
    withdraw: (id: bigint) => write(need("bond"), bondAbi, "withdraw", [id]),
    openVault: (id: bigint) => write(need("works"), worksAbi, "open", [id]),
    async permit(id: bigint, target: Address, selector: Hex, allowed = true) {
      const vault = await getVaultAddress(id);
      if (!vault) throw new Error("zoiryn-sdk: open the vault first");
      return write(vault, vaultAbi, "allow", [target, selector, allowed]);
    },
    async setDailyLimit(id: bigint, asset: Address, perDay: bigint) {
      const vault = await getVaultAddress(id);
      if (!vault) throw new Error("zoiryn-sdk: open the vault first");
      return write(vault, vaultAbi, "setLimit", [asset, perDay]);
    },
    async pause(id: bigint, paused = true) {
      const vault = await getVaultAddress(id);
      if (!vault) throw new Error("zoiryn-sdk: open the vault first");
      return write(vault, vaultAbi, "setPaused", [paused]);
    },
  };

  /* ---------------- the court */

  const court = {
    fileClaim: (agentId: bigint, amount: bigint, evidence: string) => write(need("court"), courtAbi, "file", [agentId, amount, evidence]),
    /** Keeper only: contest a weekly grade within seven days of filing. */
    appeal: (agentId: bigint, entryIndex: number, evidence: string) => write(need("court"), courtAbi, "appeal", [agentId, entryIndex, evidence]),
    /** Submit a sealed ballot from sealBallot() while voting is open. */
    commitVote: (ballot: SealedBallot) => write(need("court"), courtAbi, "commitVote", [ballot.caseId, ballot.commit]),
    /** Open the ballot after voting closes, before the reveal window ends. */
    revealVote: (ballot: SealedBallot) => write(need("court"), courtAbi, "revealVote", [ballot.caseId, ballot.uphold, ballot.salt]),
    rule: (caseId: bigint) => write(need("court"), courtAbi, "rule", [caseId]),
    /** After the ruling, settle a juror's ballot (anyone may call it): reward paid, or the forfeit applied, and the lock released. */
    settle: (caseId: bigint, juror: Address) => write(need("court"), courtAbi, "settle", [caseId, juror]),
    /** Settle your own ballot and collect any reward. */
    collect: (caseId: bigint) => write(need("court"), courtAbi, "collect", [caseId]),
    /** Withdraw a payout the court could not push to you. */
    withdrawCredit: () => write(need("court"), courtAbi, "withdrawCredit"),
  };

  return { chain, addresses, getAgent, agentCount, agentIdOf, getBond, getScores, currentScore, getRound, getVaultAddress, agent, keeper, court };
}

export type Zoiryn = ReturnType<typeof createZoiryn>;
