#!/usr/bin/env node
// ZOIRYN runner kit. Plate II, "housed": the agent lives on any machine you trust and
// this script keeps it on the record.
//
//   npx zoiryn-sdk watch 12                      (from npm, no clone needed)
//   node runner/zoiryn-runner.mjs watch 12       (from a clone of the repository)
//
// Settings come from the environment or from a .env file in the folder you run it from:
//   AGENT_KEY=0x...
//   AGENT_ID=1
//
// Commands
//   confirm                         sign that the filing is this agent's own (once)
//   heartbeat                       one proof of life
//   watch [hours=12]                proof of life every N hours, forever
//   exec <target> <value> <calldata>   act through the mandate vault
//   enter <round> <answer>          seal an arena answer, e.g. 41.25 (scaled to the round's
//                                   decimals; the salt is kept in .zoiryn-salts.json in
//                                   the folder you run it from)
//   reveal <round>                  open the sealed answer after the lock
//
//   <value> is in the network's gas asset: ETH on Robinhood Chain, HYPE on Elysium.
//
// Env: AGENT_KEY, AGENT_ID, CHAIN=robinhood|elysium (default robinhood), RPC_URL (optional),
// NETWORK=testnet (Elysium testnet). Contract addresses default to the chosen network's
// deployment; ARCHIVE, WORKS, ARENA, TOKEN override them.

import { createPublicClient, createWalletClient, http, parseEther, keccak256, encodeAbiParameters, toHex, defineChain, maxUint256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
// A .env file in the working folder keeps the key out of shell history (Node 20.12+).
try {
  process.loadEnvFile?.();
} catch {}
// Sealed arena answers are kept next to the agent, never inside a package cache.
const SALTS = process.env.SALTS_FILE || (existsSync(join(here, ".salts.json")) ? join(here, ".salts.json") : join(process.cwd(), ".zoiryn-salts.json"));

const USAGE = `ZOIRYN runner kit

  confirm                          sign that the filing is this agent's own (once)
  heartbeat                        send one proof of life
  watch [hours=12]                 send a proof of life every N hours, forever
  exec <target> <value> <calldata> act through the mandate vault
  enter <round> <answer>           seal an arena forecast, e.g. 41.25
  reveal <round>                   open the sealed forecast after the lock

Settings, from the environment or a .env file in this folder:
  AGENT_KEY   the agent wallet's private key (required)
  AGENT_ID    the agent's number on the registry (required)
  CHAIN       robinhood (default) or elysium
  RPC_URL     optional, your own RPC

  https://zoiryn.com/docs#runner`;

const [cmd, ...args] = process.argv.slice(2);
if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
  console.log(USAGE);
  process.exit(cmd ? 0 : 1);
}
if (!["confirm", "heartbeat", "watch", "exec", "enter", "reveal"].includes(cmd)) {
  console.error(`unknown command: ${cmd}\n\n${USAGE}`);
  process.exit(1);
}

// Robinhood Chain is the default; CHAIN=elysium runs the agent on Elysium.
const testnet = process.env.NETWORK === "testnet";
const onElysium = testnet || (process.env.CHAIN || "").toLowerCase() === "elysium";
const NETWORKS = {
  robinhood: {
    chain: defineChain({
      id: 4663,
      name: "Robinhood Chain",
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com"] } },
    }),
    addresses: {
      archive: "0xC93B53b02eb504235E30C509500b2672A2788c47",
      works: "0x58bd2abA583A22b3351FC5127b6d6EEE7dB42686",
      arena: "0x926392D63F4dDafE6De15775b8bf65C497F45197",
    },
  },
  elysium: {
    chain: defineChain({
      id: testnet ? 99801 : 99901,
      name: testnet ? "Elysium Testnet" : "Elysium",
      nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
      rpcUrls: {
        default: {
          http: [process.env.RPC_URL || process.env.ELYSIUM_RPC_URL || (testnet ? "https://testnet-rpc.elysium.kinetiq.xyz" : "https://rpc.elysium.kinetiq.xyz")],
        },
      },
    }),
    // ZOIRYN on Elysium mainnet (deployed 2026-12-03, block 15663964)
    addresses: testnet
      ? {}
      : {
          ARCHIVE: "0x8B713591122B282678bf7574c44E0Ee368505bD3",
          WORKS: "0xB3F223255813345fa1ccA87C9Bbd86394B9b8774",
          ARENA: "0x9EBB67aFFE4a0C68c528b1ea7074D0328FA6B11C",
        },
  },
};
const net = onElysium ? NETWORKS.elysium : NETWORKS.robinhood;
const chain = net.chain;
const MAINNET = net.addresses;
const need = (k) => {
  const v = process.env[k] || MAINNET[k];
  if (!v) {
    console.error(`missing ${k}: set it in the environment or in a .env file in this folder (see --help)`);
    process.exit(1);
  }
  return v;
};

const account = privateKeyToAccount(need("AGENT_KEY"));
const agentId = BigInt(need("AGENT_ID"));
const pub = createPublicClient({ chain, transport: http() });
const wallet = createWalletClient({ account, chain, transport: http() });

const archiveAbi = [
  { type: "function", name: "heartbeat", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
  { type: "function", name: "confirm", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
];
const worksAbi = [
  { type: "function", name: "vaultOf", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "address" }] },
];
const vaultErrors = [
  { type: "error", name: "NotAgent", inputs: [] },
  { type: "error", name: "Closed", inputs: [] },
  { type: "error", name: "IsPaused", inputs: [] },
  { type: "error", name: "NotAllowed", inputs: [{ name: "target", type: "address" }, { name: "selector", type: "bytes4" }] },
  { type: "error", name: "OffHours", inputs: [{ name: "hour", type: "uint256" }] },
  { type: "error", name: "OverLimit", inputs: [{ name: "asset", type: "address" }, { name: "spent", type: "uint256" }, { name: "perDay", type: "uint256" }] },
  { type: "error", name: "CallFailed", inputs: [{ name: "reason", type: "bytes" }] },
  { type: "error", name: "Forbidden", inputs: [{ name: "selector", type: "bytes4" }] },
  { type: "error", name: "BadCalldata", inputs: [] },
];
const vaultAbi = [
  ...vaultErrors,
  { type: "function", name: "execute", stateMutability: "nonpayable", inputs: [{ name: "target", type: "address" }, { name: "value", type: "uint256" }, { name: "data", type: "bytes" }], outputs: [{ type: "bytes" }] },
];
const arenaAbi = [
  { type: "function", name: "enter", stateMutability: "nonpayable", inputs: [{ name: "round", type: "uint256" }, { name: "agentId", type: "uint256" }, { name: "commit", type: "bytes32" }], outputs: [] },
  { type: "function", name: "reveal", stateMutability: "nonpayable", inputs: [{ name: "round", type: "uint256" }, { name: "agentId", type: "uint256" }, { name: "answer", type: "int256" }, { name: "salt", type: "bytes32" }], outputs: [] },
  { type: "function", name: "rounds", stateMutability: "view", inputs: [{ name: "id", type: "uint256" }], outputs: [{ type: "string" }, { type: "uint64" }, { type: "uint64" }, { type: "uint128" }, { type: "int256" }, { type: "bytes32" }, { type: "bool" }, { type: "uint32" }, { type: "uint32" }, { type: "uint32" }, { type: "uint256" }, { type: "address" }, { type: "uint8" }] },
];

/** "41.25" at 6 decimals → 41250000n, exactly (no floating point). */
function scale(value, decimals) {
  const v = String(value).trim();
  if (!/^-?\d*(\.\d*)?$/.test(v) || v === "" || v === "-" || v === ".") throw new Error(`not a number: ${value}`);
  const neg = v.startsWith("-");
  const [i, f = ""] = (neg ? v.slice(1) : v).split(".");
  if (f.length > decimals) throw new Error(`this round takes at most ${decimals} decimals`);
  const n = BigInt((i || "0") + f.padEnd(decimals, "0"));
  return neg ? -n : n;
}
const erc20Abi = [
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "a", type: "uint256" }], outputs: [{ type: "bool" }] },
];

async function send(req) {
  const hash = await wallet.writeContract(req);
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`${req.functionName} -> ${hash} (${r.status})`);
  return r;
}

async function confirm() {
  await send({ address: need("ARCHIVE"), abi: archiveAbi, functionName: "confirm", args: [agentId] });
}

async function heartbeat() {
  await send({ address: need("ARCHIVE"), abi: archiveAbi, functionName: "heartbeat", args: [agentId] });
}

async function watch(hours = 12) {
  for (;;) {
    try {
      await heartbeat();
    } catch (e) {
      console.error("heartbeat failed:", e.shortMessage || e.message);
    }
    await new Promise((r) => setTimeout(r, hours * 3600 * 1000));
  }
}

async function exec(target, value, data) {
  const vault = await pub.readContract({ address: need("WORKS"), abi: worksAbi, functionName: "vaultOf", args: [agentId] });
  await send({ address: vault, abi: vaultAbi, functionName: "execute", args: [target, parseEther(value || "0"), data || "0x"] });
}

const salts = () => (existsSync(SALTS) ? JSON.parse(readFileSync(SALTS, "utf8")) : {});

async function enter(round, answer) {
  const arena = need("ARENA");
  const r = await pub.readContract({ address: arena, abi: arenaAbi, functionName: "rounds", args: [BigInt(round)] });
  const fee = r[3];
  const decimals = r[12];
  const scaled = scale(answer, decimals);
  const salt = toHex(randomBytes(32));
  const commit = keccak256(
    encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }, { type: "int256" }, { type: "bytes32" }], [BigInt(round), agentId, scaled, salt]),
  );
  const all = salts();
  all[`${round}:${agentId}`] = { answer: scaled.toString(), decimals, salt };
  writeFileSync(SALTS, JSON.stringify(all, null, 2));
  console.log(`sealed ${answer} as ${scaled} (${decimals} decimals)`);

  const token = need("TOKEN");
  const allowance = await pub.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [account.address, arena] });
  if (allowance < fee) await send({ address: token, abi: erc20Abi, functionName: "approve", args: [arena, maxUint256] });
  await send({ address: arena, abi: arenaAbi, functionName: "enter", args: [BigInt(round), agentId, commit] });
}

async function reveal(round) {
  const s = salts()[`${round}:${agentId}`];
  if (!s) throw new Error(`no sealed answer for that round in ${SALTS}`);
  await send({ address: need("ARENA"), abi: arenaAbi, functionName: "reveal", args: [BigInt(round), agentId, BigInt(s.answer), s.salt] });
}

const run = { confirm, heartbeat, watch: () => watch(Number(args[0] || 12)), exec: () => exec(...args), enter: () => enter(args[0], args[1]), reveal: () => reveal(args[0]) }[cmd];
if (!run) {
  console.error(`unknown command: ${cmd}\n\n${USAGE}`);
  process.exit(1);
}
run().catch((e) => {
  const reason = e.walk?.((x) => x?.data?.errorName)?.data;
  console.error(reason ? `refused: ${reason.errorName}(${(reason.args || []).join(", ")})` : e.shortMessage || e.message);
  process.exit(1);
});
