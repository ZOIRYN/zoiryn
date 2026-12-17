import { cacheLife, cacheTag } from "next/cache";
import { archiveAbi, net, type ChainKey } from "./chain";

/** How many UTC days the strip shows. */
export const UPTIME_DAYS = 30;
const DAY = 86_400;

export type UptimeDay = {
  /** start of the UTC day, unix seconds */
  day: number;
  /** alive: a heartbeat (or the filing itself) landed that day; silent: none did; before: not on file yet; today: nothing yet today */
  state: "alive" | "silent" | "before" | "today";
};

export type Uptime = {
  days: UptimeDay[];
  /** days on file with a proof of life */
  alive: number;
  /** days on file that count (today only once it has a heartbeat) */
  counted: number;
};

export const dayOf = (t: number) => Math.floor(t / DAY) * DAY;

/**
 * Proof of life day by day for the last UPTIME_DAYS UTC days, read from the archive's Seen
 * events. Filing sets the first proof of life, so the day an agent was registered counts.
 * `today` is the start of the current UTC day, passed in so the cached read rolls over daily.
 */
export async function uptime(key: ChainKey, id: number, bornAt: number, today: number): Promise<Uptime | null> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 900, expire: 86_400 });
  cacheTag("chain");
  const { client, contracts, events, fromBlock } = net(key);
  if (!contracts.archive) return null;
  try {
    const first = today - (UPTIME_DAYS - 1) * DAY;
    const since = Math.max(first, dayOf(bornAt));

    // translate the start of the window into a block, from the chain's own recent pace
    const head = await client.getBlockNumber();
    const back = head > 1_000_000n ? 1_000_000n : head / 2n;
    const [h, r] = await Promise.all([client.getBlock({ blockNumber: head }), client.getBlock({ blockNumber: head - back })]);
    const perSecond = Number(back) / Math.max(1, Number(h.timestamp - r.timestamp));
    const span = BigInt(Math.ceil((Number(h.timestamp) - since + 3 * 3600) * perSecond * 1.1));
    const start = head > span && head - span > fromBlock ? head - span : fromBlock;

    const seen = await events({ address: contracts.archive, abi: archiveAbi, eventName: "Seen", args: { id: BigInt(id) }, fromBlock: start, toBlock: head });
    const alive = new Set<number>([dayOf(bornAt)]);
    for (const l of seen) alive.add(dayOf(Number((l as { args: { at?: bigint } }).args.at ?? 0n)));

    const days: UptimeDay[] = Array.from({ length: UPTIME_DAYS }, (_, i) => {
      const day = first + i * DAY;
      if (day < dayOf(bornAt)) return { day, state: "before" };
      if (alive.has(day)) return { day, state: "alive" };
      return { day, state: day === today ? "today" : "silent" };
    });
    const onFile = days.filter((d) => d.state === "alive" || d.state === "silent");
    return { days, alive: onFile.filter((d) => d.state === "alive").length, counted: onFile.length };
  } catch {
    return null;
  }
}
