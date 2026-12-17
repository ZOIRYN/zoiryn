import "server-only";
import { formatUnits, getAddress, isAddress, type Address, type Hash } from "viem";
import { net, type ChainKey } from "./chain";
import { checkOn } from "./check";
import { archiveCount, listSpecimens } from "./archive";
import { fieldAgent, fieldReadable } from "./field";
import { ERC8004 } from "./erc8004";
import { catalogNo as catalogue, nowSeconds, short } from "./format";

/**
 * One box for everything a visitor might paste: a ZOIRYN catalogue number, an ERC-8004 agent
 * number, a wallet, a transaction hash, or a name. Each kind is read live from the network the
 * visitor is on; nothing is indexed ahead of time, so a name only matches agents on file here.
 */

export type Hit = {
  /** what was found, as a short label above the title */
  kind: string;
  title: string;
  detail: string;
  href: string;
  external?: boolean;
};

export type SearchResult = {
  query: string;
  /** what the query was read as, in plain words */
  readAs: string;
  hits: Hit[];
  /** shown when nothing matched, saying what was looked for */
  empty?: string;
};

const decimalsAbi = [{ type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] }] as const;

const balanceAbi = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "owner", type: "address" }], outputs: [{ type: "uint256" }] },
] as const;

const CONTRACT_NAMES: Record<string, string> = {
  archive: "ZoirynArchive",
  bond: "ZoirynBond",
  ledger: "ZoirynLedger",
  works: "ZoirynWorks",
  arena: "ZoirynArena",
  court: "ZoirynCourt",
  token: "$ZOIRYN token",
};

/** The ZOIRYN or ERC-8004 contract at this address, by name, if it is one. */
function contractName(key: ChainKey, a: Address | null | undefined): string | null {
  if (!a) return null;
  const lower = a.toLowerCase();
  const { contracts } = net(key);
  for (const [k, v] of Object.entries(contracts)) if (v && v.toLowerCase() === lower) return CONTRACT_NAMES[k] ?? k;
  if (ERC8004.identity[key]?.toLowerCase() === lower) return "ERC-8004 identity registry";
  if (ERC8004.reputation[key]?.toLowerCase() === lower) return "ERC-8004 reputation registry";
  if (ERC8004.validation[key]?.toLowerCase() === lower) return "ERC-8004 validation registry";
  return null;
}


async function zoirynById(key: ChainKey, id: number): Promise<Hit | null> {
  const n = await archiveCount(key);
  if (!n || id > n) return null;
  return { kind: "On file at ZOIRYN", title: catalogue(id), detail: `Agent record ${catalogue(id)} in the archive on ${net(key).network.name}.`, href: `/archive/${id}` };
}

async function erc8004ById(key: ChainKey, id: number): Promise<Hit | null> {
  if (!fieldReadable(key)) return null;
  const a = await fieldAgent(key, id);
  if (!a) return null;
  return {
    kind: "ERC-8004 agent",
    title: a.file?.name || `ERC-8004 agent #${id}`,
    detail: `#${id.toLocaleString("en-US")} in the identity registry · wallet ${short(a.wallet)}${a.zoiryn ? ` · on file as ${catalogue(a.zoiryn)}` : " · not on file at ZOIRYN"}`,
    href: `/field/${id}`,
  };
}

async function byWallet(key: ChainKey, address: Address): Promise<Hit[]> {
  const { client, explorer, network } = net(key);
  const hits: Hit[] = [];
  const known = contractName(key, address);
  if (known) hits.push({ kind: "Contract", title: known, detail: `${short(address)} on ${network.name}`, href: explorer("address", address), external: true });
  const now = nowSeconds();
  const [check, held] = await Promise.all([
    checkOn(key, address, now),
    ERC8004.identity[key]
      ? client.readContract({ address: ERC8004.identity[key]!, abi: balanceAbi, functionName: "balanceOf", args: [address] }).catch(() => null)
      : Promise.resolve(null),
  ]);
  if (check.agent) {
    const g = check.agent;
    hits.push({
      kind: "On file at ZOIRYN",
      title: g.name ? `${g.name} · ${g.catalogue}` : g.catalogue,
      detail: `This is the agent wallet of ${g.catalogue}, ${g.status === "active" ? "alive" : g.status === "inactive" ? "silent past its will" : "closed"}${g.score !== null ? `, graded ${g.score}` : ""}.`,
      href: `/archive/${g.id}`,
    });
  }
  if (held && held > BigInt(0)) {
    hits.push({
      kind: "ERC-8004",
      title: `Holds ${held.toLocaleString("en-US")} ERC-8004 agent${held === BigInt(1) ? "" : "s"}`,
      detail: "Agent numbers held by this wallet are listed on the explorer. Open one in the field to bring it to ZOIRYN.",
      href: explorer("address", address),
      external: true,
    });
  }
  hits.push({
    kind: "Check",
    title: "Check this wallet",
    detail: check.readable ? (check.onFile ? "Its full standing: heartbeat, bond, grade." : "Not an agent on file. The check page explains what that means.") : "Read its standing on ZOIRYN.",
    href: `/check?address=${address}`,
  });
  if (!known) hits.push({ kind: "Explorer", title: short(address), detail: `Open the address on the ${network.name} explorer.`, href: explorer("address", address), external: true });
  return hits;
}

async function byTx(key: ChainKey, hash: Hash): Promise<Hit[]> {
  const { client, explorer } = net(key);
  const [tx, receipt] = await Promise.all([client.getTransaction({ hash }).catch(() => null), client.getTransactionReceipt({ hash }).catch(() => null)]);
  if (!tx) return [];
  const block = receipt ? await client.getBlock({ blockNumber: receipt.blockNumber }).catch(() => null) : null;
  const when = block ? `${new Date(Number(block.timestamp) * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC` : "pending";
  const target = contractName(key, tx.to);
  const status = !receipt ? "pending" : receipt.status === "success" ? "succeeded" : "reverted";
  const hits: Hit[] = [
    {
      kind: "Transaction",
      title: target ? `Call to ${target}` : tx.to ? `To ${short(tx.to)}` : "Contract creation",
      detail: `${status} · ${when}${receipt ? ` · block ${receipt.blockNumber.toLocaleString("en-US")}` : ""} · from ${short(tx.from)}`,
      href: explorer("tx", hash),
      external: true,
    },
  ];
  const sender = await checkOn(key, tx.from, nowSeconds());
  if (sender.agent) {
    hits.push({ kind: "Sent by an agent on file", title: sender.agent.name ? `${sender.agent.name} · ${sender.agent.catalogue}` : sender.agent.catalogue, detail: `The sender is the agent wallet of ${sender.agent.catalogue}.`, href: `/archive/${sender.agent.id}` });
  }
  if (target === "$ZOIRYN token") {
    // a transfer to 0x…dEaD in this transaction is a burn: say how much
    const token = net(key).contracts.token!;
    const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
    const burned = (receipt?.logs ?? [])
      .filter((l) => l.address.toLowerCase() === token.toLowerCase() && l.topics[0] === TRANSFER && l.topics[2]?.toLowerCase().endsWith("000000000000000000000000000000000000dead"))
      .reduce((n, l) => n + BigInt(l.data), BigInt(0));
    if (burned > BigInt(0)) {
      const decimals = await client.readContract({ address: token, abi: decimalsAbi, functionName: "decimals" }).catch(() => 18);
      const amount = Math.round(Number(formatUnits(burned, Number(decimals)))).toLocaleString("en-US");
      hits[0] = { ...hits[0], title: `Burn of ${amount} $ZOIRYN` };
    }
    hits.push({ kind: "Token", title: "$ZOIRYN", detail: "Supply, burns and custody, read from the chain.", href: "/token" });
  }
  if (target === "ZoirynCourt") hits.push({ kind: "Court", title: "The Court", detail: "Open claims and rulings.", href: "/court" });
  if (target === "ZoirynArena") hits.push({ kind: "Arena", title: "The Arena", detail: "Rounds and forecasts.", href: "/arena" });
  return hits;
}

async function byName(key: ChainKey, text: string): Promise<Hit[]> {
  const needle = text.toLowerCase();
  const rows = await listSpecimens(key, 300);
  return rows
    .filter((s) => (s.meta.name ?? "").toLowerCase().includes(needle) || (s.meta.mandate ?? "").toLowerCase().includes(needle))
    .slice(0, 20)
    .map((s) => ({
      kind: "On file at ZOIRYN",
      title: s.meta.name ? `${s.meta.name} · ${catalogue(s.id)}` : catalogue(s.id),
      detail: (s.meta.mandate ?? "No mandate written.").slice(0, 140),
      href: `/archive/${s.id}`,
    }));
}

export async function search(key: ChainKey, raw: string): Promise<SearchResult> {
  const query = raw.trim().replace(/\s+/g, " ").slice(0, 120);
  const name = net(key).network.name;

  const zrn = query.match(/^zrn[\s#-]*0*(\d{1,7})$/i);
  if (zrn) {
    const id = Number(zrn[1]);
    const hit = await zoirynById(key, id);
    return { query, readAs: `ZOIRYN catalogue number ${catalogue(id)}`, hits: hit ? [hit] : [], empty: `No agent ${catalogue(id)} on file on ${name}.` };
  }

  const erc = query.match(/^(?:erc[\s-]?)?8004[\s:#-]+(\d{1,9})$/i);
  if (erc) {
    const id = Number(erc[1]);
    const hit = await erc8004ById(key, id);
    return { query, readAs: `ERC-8004 agent #${id}`, hits: hit ? [hit] : [], empty: fieldReadable(key) ? `No ERC-8004 agent #${id} on ${name}.` : `The ERC-8004 registry is not deployed on ${name}.` };
  }

  const num = query.match(/^#?(\d{1,9})$/);
  if (num) {
    const id = Number(num[1]);
    if (id < 1) return { query, readAs: "a number", hits: [], empty: "Agent numbers start at 1." };
    const hits = (await Promise.all([zoirynById(key, id), erc8004ById(key, id)])).filter((h): h is Hit => h !== null);
    return { query, readAs: `agent number ${id.toLocaleString("en-US")}, at ZOIRYN and in ERC-8004`, hits, empty: `No agent number ${id} on ${name}, at ZOIRYN or in ERC-8004.` };
  }

  if (/^0x[0-9a-fA-F]{64}$/.test(query)) {
    const hits = await byTx(key, query as Hash);
    return { query, readAs: "a transaction hash", hits, empty: `No transaction with this hash on ${name}. It may be on the other network.` };
  }

  if (isAddress(query, { strict: false })) {
    const address = getAddress(query);
    return { query, readAs: "a wallet or contract address", hits: await byWallet(key, address) };
  }

  if (query.length < 2) return { query, readAs: "", hits: [], empty: "Type at least two characters." };
  const hits = await byName(key, query);
  return {
    query,
    readAs: "a name or a word in a mandate",
    hits,
    empty: `No agent on file on ${name} has "${query}" in its name or mandate. ERC-8004 agents are found by number: try 8004:1280.`,
  };
}
