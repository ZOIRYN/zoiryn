import { cacheLife, cacheTag } from "next/cache";
import { formatUnits, type Address } from "viem";
import { archiveAbi, bondAbi, type ChainKey, ledgerAbi, net } from "./chain";

export type SheetMeta = { name?: string; model?: string; mandate?: string; erc8004?: number };

export type SpecimenRecord = {
  id: number;
  keeper: Address;
  agent: Address;
  heir: Address;
  bornAt: number;
  lastSeen: number;
  willDays: number;
  deceased: boolean;
  confirmed: boolean;
  uri: string;
  meta: SheetMeta;
  bond: { held: string; releasing: string; releaseAt: number } | null;
  report: { at: number; actions: number; breaches: number; score: number; entries: number } | null;
};

/** Sheets are stored inline as data: URIs (JSON) or point at https/ipfs. */
function parseSheet(uri: string): SheetMeta {
  try {
    if (uri.startsWith("data:application/json,")) {
      return JSON.parse(decodeURIComponent(uri.slice("data:application/json,".length)));
    }
  } catch {}
  return {};
}

export async function archiveCount(key: ChainKey): Promise<number | null> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.archive) return null;
  try {
    const n = await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "count" });
    return Number(n);
  } catch {
    return null;
  }
}

export async function totalBonded(key: ChainKey): Promise<string | null> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.bond) return null;
  try {
    const v = await client.readContract({ address: contracts.bond, abi: bondAbi, functionName: "totalHeld" });
    return formatUnits(v, 18);
  } catch {
    return null;
  }
}

export async function readSpecimen(key: ChainKey, id: number): Promise<SpecimenRecord | null> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag("chain");
  const { client, contracts } = net(key);
  if (!contracts.archive || !Number.isInteger(id) || id < 1) return null;
  try {
    const s = await client.readContract({
      address: contracts.archive,
      abi: archiveAbi,
      functionName: "specimen",
      args: [BigInt(id)],
    });
    if (s.keeper === "0x0000000000000000000000000000000000000000") return null;

    let bond: SpecimenRecord["bond"] = null;
    if (contracts.bond) {
      const [held, releasing, releaseAt] = await client.readContract({
        address: contracts.bond,
        abi: bondAbi,
        functionName: "bonds",
        args: [BigInt(id)],
      });
      bond = { held: formatUnits(held, 18), releasing: formatUnits(releasing, 18), releaseAt: Number(releaseAt) };
    }

    let report: SpecimenRecord["report"] = null;
    if (contracts.ledger) {
      const entries = Number(
        await client.readContract({ address: contracts.ledger, abi: ledgerAbi, functionName: "entryCount", args: [BigInt(id)] }),
      );
      if (entries > 0) {
        const e = await client.readContract({ address: contracts.ledger, abi: ledgerAbi, functionName: "latest", args: [BigInt(id)] });
        // latest() skips grades struck on appeal; all struck means no current grade
        if (e.at > 0n) report = { at: Number(e.at), actions: e.actions, breaches: e.breaches, score: e.score, entries };
      }
    }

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
      uri: s.uri,
      meta: parseSheet(s.uri),
      bond,
      report,
    };
  } catch {
    return null;
  }
}

export async function listSpecimens(key: ChainKey, limit = 60): Promise<SpecimenRecord[]> {
  const n = await archiveCount(key);
  if (!n) return [];
  const ids = Array.from({ length: Math.min(n, limit) }, (_, i) => n - i);
  const rows = await Promise.all(ids.map((id) => readSpecimen(key, id)));
  return rows.filter((r): r is SpecimenRecord => r !== null);
}
