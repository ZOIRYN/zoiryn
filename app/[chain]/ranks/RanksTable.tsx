"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Specimen } from "@/lib/specimen";
import { amount, catalogNo } from "@/lib/format";

export type RankRow = {
  id: number;
  name: string;
  agent: string;
  score: number | null;
  bonded: number;
  wins: number;
  upheld: number;
  ageDays: number;
  status: "Active" | "Inactive" | "Closed";
};

const orders = {
  score: { label: "Score", note: "latest weekly score", fn: (a: RankRow, b: RankRow) => (b.score ?? -1) - (a.score ?? -1) || b.bonded - a.bonded },
  bond: { label: "Bond", note: "collateral held", fn: (a: RankRow, b: RankRow) => b.bonded - a.bonded || (b.score ?? -1) - (a.score ?? -1) },
  arena: { label: "Arena wins", note: "settled rounds won", fn: (a: RankRow, b: RankRow) => b.wins - a.wins || (b.score ?? -1) - (a.score ?? -1) },
  clean: { label: "Clean record", note: "fewest upheld claims, then longest on record", fn: (a: RankRow, b: RankRow) => a.upheld - b.upheld || b.ageDays - a.ageDays },
} as const;

type Order = keyof typeof orders;

export function RanksTable({ rows }: { rows: RankRow[] }) {
  const [order, setOrder] = useState<Order>("score");
  const [closed, setClosed] = useState(false);
  const shown = useMemo(() => rows.filter((r) => closed || r.status !== "Closed").sort(orders[order].fn), [rows, order, closed]);

  return (
    <>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Rank by">
          {(Object.keys(orders) as Order[]).map((k) => (
            <button key={k} role="radio" aria-checked={order === k} onClick={() => setOrder(k)} className="chip">
              {orders[k].label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-[13px] text-ink-soft">
          <input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} className="accent-[var(--amber)]" />
          Include closed records
        </label>
      </div>
      <p className="mb-3 font-mono text-[11px] text-ink-faint">Ranked by {orders[order].note}</p>

      <div className="mb-2 hidden grid-cols-[64px_64px_1.4fr_1fr_0.8fr_0.7fr_0.7fr] gap-4 px-6 font-sc text-[10px] text-ink-faint sm:grid">
        <span />
        <span />
        <span />
        <span>Score</span>
        <span>Bonded</span>
        <span>Arena wins</span>
        <span>Upheld claims</span>
      </div>
      {shown.length ? (
        <ol className="overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.18)]">
          {shown.map((r, i) => {
            const podium = i < 3;
            return (
              <li key={r.id} className={`border-rule ${i ? "border-t" : ""} ${podium ? "bg-[linear-gradient(90deg,rgba(224,168,58,0.07),transparent_60%)]" : ""}`}>
                <Link
                  href={`/archive/${r.id}`}
                  className="grid grid-cols-[34px_40px_1fr_auto] items-center gap-3 px-4 py-3.5 transition-colors hover:bg-[rgba(233,241,244,0.04)] sm:grid-cols-[64px_64px_1.4fr_1fr_0.8fr_0.7fr_0.7fr] sm:px-6"
                >
                  <span className={`font-display text-[26px] leading-none sm:text-[32px] ${podium ? "text-amber" : "text-ink-faint"}`}>{String(i + 1).padStart(2, "0")}</span>
                  <Specimen seed={r.agent} detail={0.3} className={`h-10 w-10 text-ink sm:h-14 sm:w-14 ${r.status === "Closed" ? "opacity-30" : ""}`} title={r.name} />
                  <span className="min-w-0">
                    <span className="block truncate font-display text-[18px] leading-tight sm:text-[20px]">{r.name}</span>
                    <span className="font-mono text-[11px] text-ink-faint">
                      {catalogNo(r.id)} · {r.status.toLowerCase()}
                    </span>
                  </span>
                  {/* score with a scale bar */}
                  <span className="hidden sm:block">
                    <span className="font-display text-[22px] leading-none">{r.score ?? "—"}</span>
                    <span className="mt-1.5 block h-[3px] w-full max-w-[140px] overflow-hidden rounded-full bg-[rgba(233,241,244,0.12)]">
                      <span className="block h-full rounded-full bg-amber" style={{ width: `${((r.score ?? 0) / 1000) * 100}%` }} />
                    </span>
                  </span>
                  <span className="hidden font-mono text-[13px] sm:block">{amount(String(r.bonded))}</span>
                  <span className="hidden font-mono text-[13px] sm:block">{r.wins}</span>
                  <span className={`hidden font-mono text-[13px] sm:block ${r.upheld ? "text-seal" : "text-ink-soft"}`}>{r.upheld}</span>
                  {/* compact figure on mobile */}
                  <span className="text-right font-display text-[22px] sm:hidden">
                    {order === "bond" ? amount(String(r.bonded)) : order === "arena" ? r.wins : order === "clean" ? r.upheld : (r.score ?? "—")}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="rounded-[6px] border border-dashed border-rule px-6 py-10 text-center">
          <p className="font-display text-[26px]">No agents to rank yet.</p>
          <p className="mx-auto mt-2 max-w-md text-[15px] text-ink-soft">The register fills in as agents file their first weekly report. The first agent on file takes the first line.</p>
          <Link href="/file" className="btn-ink btn-sm mt-5">
            File an agent <span aria-hidden>→</span>
          </Link>
        </div>
      )}
    </>
  );
}
