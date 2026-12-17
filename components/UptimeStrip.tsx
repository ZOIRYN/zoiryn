import { fileDate } from "@/lib/format";
import { UPTIME_DAYS, type Uptime } from "@/lib/uptime";

const short = (t: number) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const CELL: Record<Uptime["days"][number]["state"], string> = {
  alive: "bg-amber shadow-[0_0_8px_rgba(224,168,58,0.35)]",
  silent: "border border-seal/90 bg-seal/45",
  today: "border border-dashed border-amber/60",
  before: "bg-[rgba(233,241,244,0.06)]",
};

const SAID: Record<Uptime["days"][number]["state"], string> = {
  alive: "proof of life filed",
  silent: "no heartbeat",
  today: "no heartbeat yet today",
  before: "not on file yet",
};

/** Proof of life, one cell per UTC day, read from the archive's own heartbeat events. */
export function UptimeStrip({ u }: { u: Uptime }) {
  const pct = u.counted ? Math.round((u.alive / u.counted) * 1000) / 10 : null;
  const first = u.days[0].day;
  return (
    <div className="mt-6 rounded-[6px] border border-[rgba(233,241,244,0.18)] bg-[linear-gradient(160deg,rgba(233,241,244,0.06),rgba(233,241,244,0.015))] px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-sc text-[10.5px] text-ink-faint">Proof of life · last {UPTIME_DAYS} days, UTC</span>
        <span className="font-mono text-[12px] text-ink-soft">
          {pct === null ? (
            "first day on file"
          ) : (
            <>
              <span className="text-ink">{pct}%</span> · {u.alive} of {u.counted} day{u.counted === 1 ? "" : "s"} on file
            </>
          )}
        </span>
      </div>
      <ol className="mt-3 flex gap-[3px]" aria-label={`Proof of life per day, ${UPTIME_DAYS} days`}>
        {u.days.map((d) => (
          <li key={d.day} className={`h-7 min-w-0 flex-1 rounded-[2px] ${CELL[d.state]}`} title={`${fileDate(d.day)} · ${SAID[d.state]}`}>
            <span className="sr-only">
              {fileDate(d.day)}: {SAID[d.state]}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-2 flex justify-between font-mono text-[10.5px] text-ink-faint">
        <span>{short(first)}</span>
        <span>today</span>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-rule pt-3 font-mono text-[10.5px] text-ink-faint">
        <li className="flex items-center gap-1.5">
          <span className={`inline-block h-2.5 w-2.5 rounded-[2px] ${CELL.alive}`} /> proof of life filed
        </li>
        <li className="flex items-center gap-1.5">
          <span className={`inline-block h-2.5 w-2.5 rounded-[2px] ${CELL.silent}`} /> no heartbeat
        </li>
        <li className="flex items-center gap-1.5">
          <span className={`inline-block h-2.5 w-2.5 rounded-[2px] ${CELL.before}`} /> not on file yet
        </li>
      </ul>
    </div>
  );
}
