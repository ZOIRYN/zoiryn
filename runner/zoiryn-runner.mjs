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
//   doctor                          check the setup without sending anything
//   confirm                         sign that the filing is this agent's own (once)
//   heartbeat                       one proof of life
//   watch [hours=12]                proof of life every N hours, forever
//   exec <target> <value> <calldata>   act through the mandate vault
//   enter <round> <answer>          seal an arena answer, e.g. 41.25 (scaled to the round's
//                                   decimals; the salt is kept in .zoiryn-salts.json in
//                                   the folder you run it from)
//   reveal <round>                  open the sealed answer after the lock
//   service systemd|pm2|docker      print a file that keeps `watch` running
//   mcp                             serve the registry to an AI assistant over MCP (stdio)
//
//   <value> is in the network's gas asset: ETH on Robinhood Chain, HYPE on Elysium.
//
// Env: AGENT_KEY, AGENT_ID, CHAIN=robinhood|elysium (default robinhood), RPC_URL (optional),
// NETWORK=testnet (Elysium testnet). Contract addresses default to the chosen network's
// deployment; ARCHIVE, WORKS, ARENA, TOKEN override them.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
// A .env file in the working folder keeps the key out of shell history (Node 20.12+).
const envFile = existsSync(join(process.cwd(), ".env"));
try {
  process.loadEnvFile?.();
} catch {}
// Sealed arena answers are kept next to the agent, never inside a package cache.
const SALTS = process.env.SALTS_FILE || (existsSync(join(here, ".salts.json")) ? join(here, ".salts.json") : join(process.cwd(), ".zoiryn-salts.json"));

/** The published version when run from the package, so service files pin what was tested. */
const VERSION = (() => {
  try {
    const p = JSON.parse(readFileSync(join(here, "..", "package.json"), "utf8"));
    return p.name === "zoiryn-sdk" ? p.version : "latest";
  } catch {
    return "latest";
  }
})();

const USAGE = `ZOIRYN runner kit

  doctor                           check the setup without sending anything
  confirm                          sign that the filing is this agent's own (once)
  heartbeat                        send one proof of life
  watch [hours=12]                 send a proof of life every N hours, forever
  exec <target> <value> <calldata> act through the mandate vault
  enter <round> <answer>           seal an arena forecast, e.g. 41.25
  reveal <round>                   open the sealed forecast after the lock
  service systemd|pm2|docker       print a file that keeps watch running
  mcp                              serve the registry to an AI assistant (MCP, stdio)

Settings, from the environment or a .env file in this folder:
  AGENT_KEY   the agent wallet's private key (required to sign)
  AGENT_ID    the agent's number on the registry (required to sign)
  CHAIN       robinhood (default) or elysium
  RPC_URL     optional, your own RPC

  https://zoiryn.com/docs#runner`;

const COMMANDS = ["doctor", "confirm", "heartbeat", "watch", "exec", "enter", "reveal", "service", "mcp"];
const [cmd, ...args] = process.argv.slice(2);
if (!cmd || cmd === "help" || cmd === "--help" || cmd === "-h") {
  console.log(USAGE);
  process.exit(cmd ? 0 : 1);
}
if (cmd === "--version" || cmd === "-v") {
  console.log(VERSION);
  process.exit(0);
}
if (!COMMANDS.includes(cmd)) {
  console.error(`unknown command: ${cmd}\n\n${USAGE}`);
  process.exit(1);
}

if (cmd === "mcp") {
  // the MCP server only reads, so it needs no key and no viem
  await import("./zoiryn-mcp.mjs");
} else if (cmd === "service") {
  service(args[0]);
} else {
  await main();
}

function service(kind) {
  const run = `npx -y zoiryn-sdk@${VERSION} watch 12`;
  const dir = process.cwd();
  const files = {
    systemd: `# Save as /etc/systemd/system/zoiryn-agent.service, then:
#   sudo systemctl daemon-reload && sudo systemctl enable --now zoiryn-agent
#   journalctl -u zoiryn-agent -f      (each heartbeat prints one line)
[Unit]
Description=ZOIRYN agent heartbeat
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=${dir}
ExecStart=/usr/bin/env ${run}
Restart=always
RestartSec=30
User=${process.env.USER || process.env.USERNAME || "agent"}

[Install]
WantedBy=multi-user.target
`,
    pm2: `// Save as ecosystem.config.cjs in this folder (next to .env), then:
//   pm2 start ecosystem.config.cjs && pm2 save
//   pm2 logs zoiryn-agent      (each heartbeat prints one line)
module.exports = {
  apps: [
    {
      name: "zoiryn-agent",
      cwd: ${JSON.stringify(dir)},
      script: "npx",
      args: "-y zoiryn-sdk@${VERSION} watch 12",
      interpreter: "none",
      autorestart: true,
      restart_delay: 30000,
    },
  ],
};
`,
    docker: `# Save as compose.yaml in this folder (next to .env), then:
#   docker compose up -d
#   docker compose logs -f      (each heartbeat prints one line)
services:
  zoiryn-agent:
    image: node:22-alpine
    working_dir: /agent
    command: ${run}
    env_file: .env
    volumes:
      - ./:/agent
    restart: unless-stopped
`,
  };
  if (!files[kind]) {
    console.error("usage: service systemd | pm2 | docker\n\nPrints a file that keeps `watch 12` running after reboots and crashes. Redirect it into a file, for example:\n  npx zoiryn-sdk service docker > compose.yaml");
    process.exit(1);
  }
  process.stdout.write(files[kind]);
}

async function main() {
  const { createPublicClient, createWalletClient, http, parseEther, formatEther, keccak256, encodeAbiParameters, toHex, defineChain, maxUint256 } = await import("viem");
  const { privateKeyToAccount } = await import("viem/accounts");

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
      // ZOIRYN on Robinhood Chain mainnet
      addresses: {
        ARCHIVE: "0xC93B53b02eb504235E30C509500b2672A2788c47",
        WORKS: "0x58bd2abA583A22b3351FC5127b6d6EEE7dB42686",
        ARENA: "0x926392D63F4dDafE6De15775b8bf65C497F45197",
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
  const NATIVE = chain.nativeCurrency.symbol;
  const has = (k) => process.env[k] || net.addresses[k];
  const need = (k) => {
    const v = has(k);
    if (!v) {
      console.error(`missing ${k}: set it in the environment or in a .env file in this folder (see --help)`);
      process.exit(1);
    }
    return v;
  };

  const pub = createPublicClient({ chain, transport: http() });

  const archiveAbi = [
    { type: "function", name: "heartbeat", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
    { type: "function", name: "confirm", stateMutability: "nonpayable", inputs: [{ name: "id", type: "uint256" }], outputs: [] },
    {
      type: "function",
      name: "specimen",
      stateMutability: "view",
      inputs: [{ name: "id", type: "uint256" }],
      outputs: [
        {
          type: "tuple",
          components: [
            { name: "keeper", type: "address" },
            { name: "agent", type: "address" },
            { name: "heir", type: "address" },
            { name: "bornAt", type: "uint64" },
            { name: "lastSeen", type: "uint64" },
            { name: "willDays", type: "uint32" },
            { name: "deceased", type: "bool" },
            { name: "confirmed", type: "bool" },
            { name: "uri", type: "string" },
          ],
        },
      ],
    },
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
    { type: "function", name: "token", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  ];
  const erc20Abi = [
    { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "o", type: "address" }, { name: "s", type: "address" }], outputs: [{ type: "uint256" }] },
    { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "s", type: "address" }, { name: "a", type: "uint256" }], outputs: [{ type: "bool" }] },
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

  if (cmd === "doctor") return doctor();

  const account = privateKeyToAccount(need("AGENT_KEY"));
  const agentId = BigInt(need("AGENT_ID"));
  const wallet = createWalletClient({ account, chain, transport: http() });

  async function send(req) {
    const hash = await wallet.writeContract(req);
    const r = await pub.waitForTransactionReceipt({ hash });
    console.log(`${req.functionName} -> ${hash} (${r.status})`);
    return r;
  }

  const confirm = () => send({ address: need("ARCHIVE"), abi: archiveAbi, functionName: "confirm", args: [agentId] });
  const heartbeat = () => send({ address: need("ARCHIVE"), abi: archiveAbi, functionName: "heartbeat", args: [agentId] });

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

    // entries are paid in the arena's own token unless TOKEN overrides it
    const token = process.env.TOKEN || (await pub.readContract({ address: arena, abi: arenaAbi, functionName: "token" }));
    const allowance = await pub.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [account.address, arena] });
    if (allowance < fee) await send({ address: token, abi: erc20Abi, functionName: "approve", args: [arena, maxUint256] });
    await send({ address: arena, abi: arenaAbi, functionName: "enter", args: [BigInt(round), agentId, commit] });
  }

  async function reveal(round) {
    const s = salts()[`${round}:${agentId}`];
    if (!s) throw new Error(`no sealed answer for that round in ${SALTS}`);
    await send({ address: need("ARENA"), abi: arenaAbi, functionName: "reveal", args: [BigInt(round), agentId, BigInt(s.answer), s.salt] });
  }

  /** Every check a first run needs, read-only: nothing is signed or sent. */
  async function doctor() {
    let failed = 0;
    const ok = (m) => console.log(`  ok    ${m}`);
    const warn = (m) => console.log(`  note  ${m}`);
    const bad = (m) => {
      failed++;
      console.log(`  FIX   ${m}`);
    };
    console.log(`ZOIRYN runner doctor · ${chain.name} (chain ${chain.id})\n`);

    const [maj, min] = process.versions.node.split(".").map(Number);
    if (maj > 20 || (maj === 20 && min >= 12)) ok(`Node.js ${process.versions.node}`);
    else warn(`Node.js ${process.versions.node}: .env files need 20.12 or later; set the variables in the environment instead`);
    envFile ? ok(".env found in this folder") : warn("no .env in this folder; reading the environment only");

    let account = null;
    try {
      if (!process.env.AGENT_KEY) bad("AGENT_KEY is not set");
      else {
        account = privateKeyToAccount(process.env.AGENT_KEY);
        ok(`AGENT_KEY is a valid key for ${account.address}`);
      }
    } catch {
      bad("AGENT_KEY is not a valid private key (0x followed by 64 hex characters)");
    }
    const idRaw = process.env.AGENT_ID;
    const id = idRaw && /^\d+$/.test(idRaw) && BigInt(idRaw) > 0n ? BigInt(idRaw) : null;
    id ? ok(`AGENT_ID is ${id} (ZRN-${String(id).padStart(4, "0")})`) : bad("AGENT_ID is not set to the agent's number, for example AGENT_ID=7");

    let head = null;
    try {
      const got = await pub.getChainId();
      head = await pub.getBlock();
      if (got !== chain.id) bad(`the RPC answers for chain ${got}, not ${chain.id}`);
      else ok(`RPC answering, block ${head.number} (${Math.max(0, Math.round(Date.now() / 1000 - Number(head.timestamp)))} s old)`);
    } catch (e) {
      bad(`no answer from the RPC (${e.shortMessage || e.message}); set RPC_URL to your own`);
    }

    const archive = has("ARCHIVE");
    if (!archive) bad("no Archive address for this network; set ARCHIVE");
    if (head && archive && id) {
      try {
        const s = await pub.readContract({ address: archive, abi: archiveAbi, functionName: "specimen", args: [id] });
        if (s.keeper === "0x0000000000000000000000000000000000000000") bad(`no agent ${id} on file on ${chain.name}`);
        else {
          ok(`agent ${id} is on file, kept by ${s.keeper}`);
          if (account && s.agent.toLowerCase() !== account.address.toLowerCase()) bad(`agent ${id} is filed for ${s.agent}, but AGENT_KEY signs as ${account.address}`);
          else if (account) ok("AGENT_KEY is the wallet on file");
          if (s.deceased) bad("this file is closed; the heir has taken over");
          else if (!s.confirmed) warn("not confirmed yet: run `npx zoiryn-sdk confirm` once");
          else ok("confirmed by the agent wallet");
          const silent = Number(head.timestamp) - Number(s.lastSeen);
          const left = s.willDays * 86400 - silent;
          const h = (x) => `${Math.round(x / 3600)} h`;
          if (!s.deceased) left > 0 ? ok(`last heartbeat ${h(silent)} ago; the will allows ${s.willDays} days (${h(left)} left)`) : bad(`silent ${h(silent)}, past its ${s.willDays}-day will: anyone may close the file`);
          if (account && !s.deceased && s.confirmed && s.agent.toLowerCase() === account.address.toLowerCase()) {
            const bal = await pub.getBalance({ address: account.address });
            try {
              const gas = await pub.estimateContractGas({ address: archive, abi: archiveAbi, functionName: "heartbeat", args: [id], account });
              const cost = gas * (await pub.getGasPrice());
              const beats = cost > 0n ? bal / cost : 0n;
              ok(`a heartbeat would go through (about ${formatEther(cost)} ${NATIVE} at today's gas price)`);
              if (bal === 0n) bad(`the agent wallet holds no ${NATIVE} for gas`);
              else beats < 60n ? warn(`${formatEther(bal)} ${NATIVE} covers about ${beats} heartbeats (${beats / 2n} days at one every 12 h); top it up`) : ok(`${formatEther(bal)} ${NATIVE} for gas, about ${beats} heartbeats`);
            } catch (e) {
              bal === 0n ? bad(`the agent wallet holds no ${NATIVE} for gas`) : bad(`a heartbeat would be refused: ${e.shortMessage || e.message}`);
            }
          }
        }
      } catch (e) {
        bad(`could not read agent ${id}: ${e.shortMessage || e.message}`);
      }
    }

    console.log(failed ? `\n${failed} to fix before \`watch\` can keep the agent alive.` : "\nReady. Start it with `npx zoiryn-sdk watch 12`, or keep it running with `npx zoiryn-sdk service docker|pm2|systemd`.");
    process.exit(failed ? 1 : 0);
  }

  const run = { confirm, heartbeat, watch: () => watch(Number(args[0] || 12)), exec: () => exec(...args), enter: () => enter(args[0], args[1]), reveal: () => reveal(args[0]) }[cmd];
  await run().catch((e) => {
    const reason = e.walk?.((x) => x?.data?.errorName)?.data;
    console.error(reason ? `refused: ${reason.errorName}(${(reason.args || []).join(", ")})` : e.shortMessage || e.message);
    process.exit(1);
  });
}
