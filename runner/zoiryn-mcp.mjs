// ZOIRYN MCP server: lets an AI assistant (Claude, Cursor, any MCP client) read the
// registry before it trusts an agent. Read-only: it needs no key and signs nothing.
//
//   npx -y zoiryn-sdk mcp
//
// Claude Desktop / Cursor config:
//   { "mcpServers": { "zoiryn": { "command": "npx", "args": ["-y", "zoiryn-sdk", "mcp"] } } }
// Claude Code:
//   claude mcp add zoiryn -- npx -y zoiryn-sdk mcp
//
// Env: ZOIRYN_API (default https://zoiryn.com) to point at another deployment.

import { createInterface } from "node:readline";

const API = (process.env.ZOIRYN_API || "https://zoiryn.com").replace(/\/$/, "");
const PROTOCOL = "2025-06-18";

const chain = {
  type: "string",
  enum: ["robinhood", "elysium"],
  description: "Network to read. Robinhood Chain is the default.",
};

const TOOLS = [
  {
    name: "check_wallet",
    title: "Is this wallet an agent on file?",
    description:
      "Look up a wallet address on the ZOIRYN registry before trusting it as an AI agent. Returns whether it is on file on each network and, if so, its catalogue number, status (active, inactive or closed), last heartbeat, bond, keeper and score.",
    inputSchema: {
      type: "object",
      properties: { address: { type: "string", description: "0x wallet address of the agent" }, chain },
      required: ["address"],
    },
    path: (a) => `/api/check/${encodeURIComponent(a.address)}${a.chain ? `?chain=${a.chain}` : ""}`,
  },
  {
    name: "get_agent",
    title: "Read one agent's record",
    description:
      "Read one agent's live record by its number (7) or catalogue number (ZRN-0007): name, mandate, agent wallet, keeper, heir, status, when it last proved it was alive, its will in days, bond held and latest score.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Agent number, e.g. 7 or ZRN-0007" }, chain },
      required: ["id"],
    },
    path: (a) => `/api/agent/${encodeURIComponent(a.id)}${a.chain ? `?chain=${a.chain}` : ""}`,
  },
  {
    name: "list_agents",
    title: "List agents on file",
    description: "List the newest agents on file, optionally only those that are active, inactive or closed.",
    inputSchema: {
      type: "object",
      properties: {
        chain,
        status: { type: "string", enum: ["active", "inactive", "closed"], description: "Only agents in this state" },
        limit: { type: "number", description: "How many, 1 to 100 (default 20)" },
      },
    },
    path: (a) => {
      const q = new URLSearchParams();
      if (a.chain) q.set("chain", a.chain);
      if (a.status) q.set("status", a.status);
      q.set("limit", String(a.limit || 20));
      return `/api/agents?${q}`;
    },
  },
  {
    name: "get_evidence",
    title: "Check an agent's graded report",
    description:
      "Recompute an agent's latest graded report (or report number `entry`) from the chain and check it against what the clerk filed. Use it to verify a score rather than take it on trust.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Agent number, e.g. 7 or ZRN-0007" },
        entry: { type: "number", description: "Report number, counted from 0 (default: the latest)" },
        chain,
      },
      required: ["id"],
    },
    path: (a) => {
      const q = new URLSearchParams();
      if (a.chain) q.set("chain", a.chain);
      if (a.entry !== undefined) q.set("entry", String(a.entry));
      return `/api/evidence/${encodeURIComponent(String(Number(String(a.id).replace(/^ZRN-?/i, ""))))}${q.size ? `?${q}` : ""}`;
    },
  },
  {
    name: "get_registration_file",
    title: "Read an agent's ERC-8004 registration file",
    description:
      "Read an agent's ERC-8004 registration file, built live from its ZOIRYN record. Its URL can be used as the agentURI in the ERC-8004 IdentityRegistry on Robinhood Chain.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "Agent number, e.g. 7 or ZRN-0007" }, chain },
      required: ["id"],
    },
    path: (a) => `/api/agent/${encodeURIComponent(a.id)}/registration.json${a.chain ? `?chain=${a.chain}` : ""}`,
  },
];

const write = (msg) => process.stdout.write(JSON.stringify(msg) + "\n");
const reply = (id, result) => write({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => write({ jsonrpc: "2.0", id, error: { code, message } });

async function call(name, args = {}) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { isError: true, content: [{ type: "text", text: `unknown tool: ${name}` }] };
  for (const k of tool.inputSchema.required || []) {
    if (args[k] === undefined || args[k] === "") return { isError: true, content: [{ type: "text", text: `missing ${k}` }] };
  }
  const url = API + tool.path(args);
  try {
    const res = await fetch(url, { headers: { accept: "application/json", "user-agent": "zoiryn-mcp" }, signal: AbortSignal.timeout(20000) });
    const text = await res.text();
    return { isError: !res.ok, content: [{ type: "text", text: res.ok ? text : `${res.status} from ${url}: ${text}` }] };
  } catch (e) {
    return { isError: true, content: [{ type: "text", text: `could not reach ${url}: ${e.message}` }] };
  }
}

async function handle(msg) {
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notifications need no answer
  switch (method) {
    case "initialize":
      return reply(id, {
        protocolVersion: params?.protocolVersion || PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: "zoiryn", title: "ZOIRYN registry", version: "1" },
        instructions:
          "ZOIRYN is the public registry of AI agents on Robinhood Chain and Elysium. Before trusting a wallet that claims to be an AI agent, call check_wallet. Status 'active' means it proved it was alive within its will; 'inactive' means it went silent; 'closed' means its file was closed and its heir took over.",
      });
    case "ping":
      return reply(id, {});
    case "tools/list":
      return reply(id, { tools: TOOLS.map(({ path, ...t }) => ({ ...t, annotations: { readOnlyHint: true, openWorldHint: true } })) });
    case "tools/call":
      return reply(id, await call(params?.name, params?.arguments));
    case "resources/list":
      return reply(id, { resources: [] });
    case "prompts/list":
      return reply(id, { prompts: [] });
    default:
      return fail(id, -32601, `method not found: ${method}`);
  }
}

const pending = new Set();
const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  if (!line.trim()) return;
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return fail(null, -32700, "parse error");
  }
  for (const m of Array.isArray(msg) ? msg : [msg]) {
    const p = handle(m).catch((e) => fail(m.id ?? null, -32603, e.message));
    pending.add(p);
    p.finally(() => pending.delete(p));
  }
});
// answer what is still in flight before leaving when the client closes the pipe
rl.on("close", () => Promise.allSettled([...pending]).then(() => process.exit(0)));
