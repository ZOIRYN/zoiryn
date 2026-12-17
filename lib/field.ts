import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getAddress, isAddress, zeroAddress, type Address } from "viem";
import { archiveAbi, net, type ChainKey } from "./chain";
import { ERC8004 } from "./erc8004";

/**
 * The field: every agent in the shared ERC-8004 identity registry, read live. Token ids are
 * issued in sequence from 1, so the newest id is found by probing ownerOf, and a page is simply
 * a run of ids counting down. Chain reads go through Multicall3, a couple of calls per page. Registration files live wherever
 * their owners put them; they are fetched with a short timeout, https/ipfs/data only, never
 * from a private host, and only their text is kept.
 */

const identityAbi = [
  { type: "function", name: "ownerOf", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "getAgentWallet", stateMutability: "view", inputs: [{ name: "agentId", type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "tokenURI", stateMutability: "view", inputs: [{ name: "tokenId", type: "uint256" }], outputs: [{ type: "string" }] },
] as const;

export const FIELD_PAGE = 24;

export type FieldService = { name: string; endpoint: string; version?: string };

export type FieldAgent = {
  id: number;
  owner: Address;
  /** the wallet the agent signs with: getAgentWallet, else the owner */
  wallet: Address;
  uri: string;
  /** what the registration file says, or null when it could not be read */
  file: {
    name: string | null;
    description: string | null;
    services: FieldService[];
    active: boolean | null;
    x402: boolean;
    trust: string[];
  } | null;
  /** the agent's ZOIRYN catalogue number when its wallet is on file */
  zoiryn: number | null;
};

/** Where an agent's registration file lives, in a few words: a host name, "IPFS" or "inline". */
export function fileSource(uri: string) {
  const u = uri.trim();
  if (!u) return "no file set";
  if (u.startsWith("data:")) return "inline file";
  if (u.startsWith("ipfs://")) return "IPFS";
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "unreadable address";
  }
}

/** Seed for an agent's specimen: its wallet, plus its number, since one wallet may hold many agents. */
export const fieldSeed = (a: Pick<FieldAgent, "wallet" | "id">) => `${a.wallet.toLowerCase()}:${a.id}`;

export const fieldReadable = (key: ChainKey) => Boolean(ERC8004.identity[key]);

const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as const;

/**
 * Which of these ERC-8004 ids exist, in one multicall. A revert inside means "no such agent";
 * if the RPC itself fails, the call throws.
 */
async function existing(key: ChainKey, ids: number[]): Promise<boolean[]> {
  const { client } = net(key);
  const address = ERC8004.identity[key]!;
  const res = await client.multicall({
    multicallAddress: MULTICALL3,
    allowFailure: true,
    contracts: ids.map((id) => ({ address, abi: identityAbi, functionName: "ownerOf" as const, args: [BigInt(id)] as const })),
  });
  return res.map((r) => r.status === "success");
}

/** The newest agent number in the registry, or null when the registry cannot be read. */
export async function fieldCount(key: ChainKey): Promise<number | null> {
  if (!fieldReadable(key)) return null;
  try {
    return await newestId(key);
  } catch (e) {
    console.error("[field] registry unreadable:", e instanceof Error ? e.message.split("\n")[0] : e);
    return null;
  }
}

/**
 * Ids are issued in sequence, so the newest is the last one that exists. One multicall probes
 * the powers of two, then each round probes 31 points inside the remaining gap. About five calls
 * in all. Cached only when it succeeds: a failed read throws and is tried again next request.
 */
async function newestId(key: ChainKey): Promise<number> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("erc8004");
  const powers = Array.from({ length: 31 }, (_, i) => 2 ** i);
  const seen = await existing(key, powers);
  // agent #1 exists wherever the registry is deployed; if it reads as missing, the RPC
  // failed inside the multicall, and a 0 must not be cached as the size of the field
  if (!seen[0]) throw new Error("agent #1 unreadable");
  let lo = powers[seen.lastIndexOf(true)];
  let hi = lo * 2;
  while (hi - lo > 1) {
    const step = Math.max(1, Math.ceil((hi - lo) / 32));
    const probes: number[] = [];
    for (let v = lo + step; v < hi; v += step) probes.push(v);
    const ok = await existing(key, probes);
    const last = ok.lastIndexOf(true);
    if (last >= 0) lo = probes[last];
    hi = last + 1 < probes.length ? probes[last + 1] : hi;
  }
  return lo;
}

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|.*\.localhost)$|^\d{1,3}(\.\d{1,3}){3}$|^\[?[0-9a-f:]+\]?$/i;

/** An https address on a public host, or null. Used for every fetch the server makes on a stranger's behalf. */
export function safeUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || PRIVATE_HOST.test(u.hostname) || (u.port && u.port !== "443") || u.username || u.password) return null;
    return u;
  } catch {
    return null;
  }
}

/** Read a registration file: data: inline, ipfs:// through a public gateway, https:// directly. */
async function readFile(uri: string): Promise<unknown> {
  const u = uri.trim();
  if (!u) return null;
  if (u.startsWith("data:")) {
    const comma = u.indexOf(",");
    if (comma < 0) return null;
    const head = u.slice(5, comma);
    const body = u.slice(comma + 1);
    const text = head.includes(";base64") ? Buffer.from(body, "base64").toString("utf8") : decodeURIComponent(body);
    return JSON.parse(text);
  }
  let target = u.startsWith("ipfs://") ? safeUrl(`https://ipfs.io/ipfs/${u.slice(7).replace(/^ipfs\//, "")}`) : safeUrl(u);
  for (let hop = 0; target && hop < 3; hop++) {
    const res = await fetch(target, { redirect: "manual", signal: AbortSignal.timeout(3500), headers: { accept: "application/json" } });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      target = next ? safeUrl(new URL(next, target).toString()) : null;
      continue;
    }
    if (!res.ok) return null;
    const text = await res.text();
    if (text.length > 256_000) return null;
    return JSON.parse(text);
  }
  return null;
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().replace(/\s+/g, " ").slice(0, max) : null);

function parseFile(raw: unknown): FieldAgent["file"] {
  if (!raw || typeof raw !== "object") return null;
  const j = raw as Record<string, unknown>;
  const list = Array.isArray(j.services) ? j.services : Array.isArray(j.endpoints) ? j.endpoints : [];
  const services: FieldService[] = [];
  for (const s of list.slice(0, 12)) {
    if (!s || typeof s !== "object") continue;
    const o = s as Record<string, unknown>;
    const name = str(o.name ?? o.type, 32);
    const endpoint = str(o.endpoint ?? o.url, 300);
    if (name && endpoint) services.push({ name, endpoint, version: str(o.version, 16) ?? undefined });
  }
  return {
    name: str(j.name, 80),
    description: str(j.description, 600),
    services,
    active: typeof j.active === "boolean" ? j.active : null,
    x402: j.x402Support === true || j.x402support === true,
    trust: Array.isArray(j.supportedTrust) ? j.supportedTrust.filter((t): t is string => typeof t === "string").slice(0, 6) : [],
  };
}

/** A registration file, cached by its URI; null when it cannot be read or parsed. */
async function fileAt(uri: string): Promise<FieldAgent["file"]> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag("erc8004");
  try {
    return parseFile(await readFile(uri));
  } catch {
    return null;
  }
}

/**
 * The on-chain half of a run of agents in two multicalls: owner, agent wallet and URI from the
 * registry, then whether each wallet is on file at ZOIRYN. Throws when the RPC fails, so a
 * failure is never cached.
 */
async function readChain(key: ChainKey, ids: number[]) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag("erc8004");
  const { client, contracts } = net(key);
  const address = ERC8004.identity[key]!;
  const calls = ids.flatMap((id) =>
    (["ownerOf", "getAgentWallet", "tokenURI"] as const).map((functionName) => ({ address, abi: identityAbi, functionName, args: [BigInt(id)] as const })),
  );
  const res = await client.multicall({ multicallAddress: MULTICALL3, allowFailure: true, contracts: calls });
  const rows = ids.map((id, i) => {
    const [o, w, u] = res.slice(i * 3, i * 3 + 3);
    if (o.status !== "success") return null;
    const owner = o.result as Address;
    const aw = w.status === "success" ? (w.result as Address) : zeroAddress;
    return { id, owner, wallet: aw !== zeroAddress ? aw : owner, uri: u.status === "success" ? (u.result as string) : "" };
  });
  const live = rows.filter((r): r is NonNullable<typeof r> => r !== null);
  let onFile: number[] = live.map(() => 0);
  if (contracts.archive && live.length) {
    const r2 = await client.multicall({
      multicallAddress: MULTICALL3,
      allowFailure: true,
      contracts: live.map((r) => ({ address: contracts.archive!, abi: archiveAbi, functionName: "idOfAgent" as const, args: [r.wallet] as const })),
    });
    onFile = r2.map((x) => (x.status === "success" ? Number(x.result) : 0));
  }
  return live.map((r, i) => ({ ...r, zoiryn: onFile[i] || null }));
}

async function assemble(key: ChainKey, ids: number[]): Promise<FieldAgent[]> {
  const rows = await readChain(key, ids);
  const files = await Promise.all(rows.map((r) => (r.uri ? fileAt(r.uri.trim()) : Promise.resolve(null))));
  return rows.map((r, i) => ({ id: r.id, owner: getAddress(r.owner), wallet: getAddress(r.wallet), uri: r.uri, file: files[i], zoiryn: r.zoiryn }));
}

/** One ERC-8004 agent with its registration file and its standing at ZOIRYN; null if it does not exist or cannot be read. */
export async function fieldAgent(key: ChainKey, id: number): Promise<FieldAgent | null> {
  if (!ERC8004.identity[key] || !Number.isInteger(id) || id < 1) return null;
  try {
    return (await assemble(key, [id]))[0] ?? null;
  } catch (e) {
    console.error(`[field] agent ${id} unreadable:`, e instanceof Error ? e.message.split("\n")[0] : e);
    return null;
  }
}

/** A page of the field, newest first; agents is null when the chain could not be read. */
export async function fieldPage(key: ChainKey, page: number): Promise<{ total: number | null; agents: FieldAgent[] | null }> {
  const total = await fieldCount(key);
  if (!total) return { total, agents: total === 0 ? [] : null };
  const top = total - (page - 1) * FIELD_PAGE;
  const ids = Array.from({ length: Math.max(0, Math.min(FIELD_PAGE, top)) }, (_, i) => top - i);
  try {
    return { total, agents: await assemble(key, ids) };
  } catch (e) {
    console.error("[field] page unreadable:", e instanceof Error ? e.message.split("\n")[0] : e);
    return { total, agents: null };
  }
}

/** The fields /file can be filled from: name, mandate and agent wallet. */
export function prefillFrom(a: FieldAgent) {
  const d = a.file?.description ?? "";
  let mandate = d;
  if (mandate.length > 280) {
    const cut = mandate.slice(0, 280);
    const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    mandate = end > 80 ? cut.slice(0, end + 1) : cut.slice(0, 277).replace(/\s+\S*$/, "") + "…";
  }
  return {
    erc8004: a.id,
    name: (a.file?.name ?? `ERC-8004 agent ${a.id}`).slice(0, 48),
    mandate,
    agent: isAddress(a.wallet) ? a.wallet : "",
  };
}

export type Prefill = ReturnType<typeof prefillFrom>;
