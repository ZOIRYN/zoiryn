import "server-only";
import type { ChainKey } from "./chain";

// Keeper alerts over Telegram. Subscriptions live in Supabase (table zoiryn_watches,
// see supabase/zoiryn_watches.sql), reached over its REST API with the service key.
// One bot serves both networks: each row names the chain its agent lives on.

export type Watch = { chat_id: number; agent_id: number; chain: ChainKey; last_case: number; warned_for_seen: number; closed_notified: boolean };

const SB_URL = process.env.SUPABASE_URL || "";
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const BOT = process.env.TELEGRAM_BOT_TOKEN || "";
export const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://zoiryn.com";

/** A page on the site, opened on the given network. */
export const siteLink = (chain: ChainKey, path: string) => `${SITE}${path}${chain === "elysium" ? "?chain=elysium" : ""}`;

export const telegramReady = () => Boolean(SB_URL && SB_KEY && BOT);

async function sb(path: string, init: RequestInit = {}) {
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`supabase ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export const store = {
  list: (chat: number): Promise<Watch[]> => sb(`zoiryn_watches?chat_id=eq.${chat}&order=chain,agent_id`),
  all: (chain: ChainKey): Promise<Watch[]> => sb(`zoiryn_watches?chain=eq.${chain}&order=agent_id`),
  add: (chat: number, chain: ChainKey, agent: number, lastCase: number) =>
    sb(`zoiryn_watches?on_conflict=chat_id,agent_id,chain`, {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ chat_id: chat, agent_id: agent, chain, last_case: lastCase }),
    }),
  remove: (chat: number, chain: ChainKey, agent: number) =>
    sb(`zoiryn_watches?chat_id=eq.${chat}&agent_id=eq.${agent}&chain=eq.${chain}`, { method: "DELETE" }),
  update: (chat: number, chain: ChainKey, agent: number, patch: Partial<Watch>) =>
    sb(`zoiryn_watches?chat_id=eq.${chat}&agent_id=eq.${agent}&chain=eq.${chain}`, { method: "PATCH", body: JSON.stringify(patch) }),
};

export async function send(chat: number, text: string) {
  const res = await fetch(`https://api.telegram.org/bot${BOT}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  return res.ok;
}

export type Command = { cmd: "start" | "help" | "watch" | "unwatch" | "list" | "unknown"; agent?: number; chain?: "robinhood" | "elysium" };

/** Parses "/watch 7", "/watch ZRN-0007", "/watch elysium 7", "/start watch_7" and friends. */
export function parseCommand(text: string): Command {
  const t = text.trim();
  const m = t.match(/^\/(\w+)(?:@\w+)?\s*(.*)$/);
  if (!m) return { cmd: "unknown" };
  const name = m[1].toLowerCase();
  let arg = m[2].trim();
  // an optional network word before the number; none means Robinhood Chain
  let chain: "robinhood" | "elysium" | undefined;
  const net = arg.match(/^(robinhood|rh|elysium|ely)\b\s*/i);
  if (net) {
    chain = /^e/i.test(net[1]) ? "elysium" : "robinhood";
    arg = arg.slice(net[0].length);
  }
  const deep = arg.match(/^watch_(?:(e|r)_)?(\d+)$/);
  if (name === "start" && deep) return { cmd: "watch", agent: Number(deep[2]), chain: deep[1] === "e" ? "elysium" : deep[1] === "r" ? "robinhood" : chain };
  arg = arg.replace(/^zrn-?/i, "");
  const n = /^\d+$/.test(arg) ? Number(arg) : undefined;
  if (name === "watch" || name === "unwatch") return { cmd: name, agent: n && n > 0 ? n : undefined, chain };
  if (name === "start" || name === "help" || name === "list") return { cmd: name, chain };
  return { cmd: "unknown" };
}

export const HELP = [
  "<b>ZOIRYN keeper alerts</b>",
  "",
  "Follow any agent on the ZOIRYN registry and I will tell you when:",
  "· it is close to its silence limit and needs a heartbeat",
  "· a claim is filed against it, or its weekly grade is appealed",
  "· its file is closed and the heir takes over",
  "",
  "/watch 7 — follow agent ZRN-0007 on Robinhood Chain",
  "/watch elysium 7 — follow ZRN-0007 on Elysium",
  "/unwatch 7 — stop following it (add elysium for Elysium)",
  "/list — the agents you follow",
  "",
  `Find an agent's number in the archive: ${SITE}/archive`,
].join("\n");

export const WELCOME = [
  "Welcome to <b>ZOIRYN</b>, the on-chain registry for autonomous agents on Robinhood Chain and Elysium.",
  "",
  "Every agent here is registered, bonded, scored every week and answerable to a jury. Follow the ones you keep or care about, and I will message you when something needs your attention.",
  "",
  "Start with /watch and an agent number, for example /watch 7. For an agent on Elysium, send /watch elysium 7.",
  `Browse the agents: ${SITE}/archive`,
].join("\n");

export const UNKNOWN = "I only understand a few commands: /watch, /unwatch, /list and /help.";
