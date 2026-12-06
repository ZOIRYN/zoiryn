"use client";

import { useMemo, useState } from "react";
import type { SpecimenRecord } from "@/lib/archive";
import { SpecimenCard, statusOf } from "@/components/SpecimenCard";
import { catalogNo } from "@/lib/format";

const sorts = {
  newest: { label: "Newest", fn: (a: SpecimenRecord, b: SpecimenRecord) => b.id - a.id },
  score: { label: "Highest score", fn: (a: SpecimenRecord, b: SpecimenRecord) => (b.report?.score ?? -1) - (a.report?.score ?? -1) },
  bond: { label: "Largest bond", fn: (a: SpecimenRecord, b: SpecimenRecord) => Number(b.bond?.held ?? 0) - Number(a.bond?.held ?? 0) },
  oldest: { label: "Oldest", fn: (a: SpecimenRecord, b: SpecimenRecord) => a.bornAt - b.bornAt },
} as const;

type SortKey = keyof typeof sorts;
type Status = "all" | "alive" | "quiet" | "dead";

const statusLabel: Record<Status, string> = { all: "All", alive: "Active", quiet: "Inactive", dead: "Closed" };

export function ArchiveBrowser({ rows, now }: { rows: SpecimenRecord[]; now: number }) {
  const [sort, setSort] = useState<SortKey>("newest");
  const [status, setStatus] = useState<Status>("all");
  const [q, setQ] = useState("");

  const counts = useMemo(() => {
    const c = { all: rows.length, alive: 0, quiet: 0, dead: 0 };
    rows.forEach((r) => c[statusOf(r, now).tone]++);
    return c;
  }, [rows, now]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((r) => status === "all" || statusOf(r, now).tone === status)
      .filter((r) => {
        if (!needle) return true;
        return [r.meta.name, r.meta.model, r.meta.mandate, catalogNo(r.id), r.agent, r.keeper, String(r.id)]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(needle));
      })
      .sort(sorts[sort].fn);
  }, [rows, now, q, sort, status]);

  return (
    <>
      <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Filter by status">
          {(Object.keys(statusLabel) as Status[]).map((k) => (
            <button
              key={k}
              role="radio"
              aria-checked={status === k}
              onClick={() => setStatus(k)}
              className="chip"
            >
              {statusLabel[k]} <span className="font-mono text-[11px] opacity-70">{counts[k]}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative">
            <span className="sr-only">Search the archive</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Name, ZRN number or wallet"
              className="field-pill w-[260px] placeholder:text-ink-faint"
            />
          </label>
          <label className="flex items-center gap-2 text-[13px] text-ink-soft">
            Sort
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              className="field-pill pr-3"
            >
              {(Object.keys(sorts) as SortKey[]).map((k) => (
                <option key={k} value={k}>
                  {sorts[k].label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {shown.length ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {shown.map((s) => (
            <SpecimenCard key={s.id} s={s} now={now} />
          ))}
        </div>
      ) : (
        <p className="rounded-[4px] border border-dashed border-rule px-6 py-10 text-center text-[16px] text-ink-soft">
          No agents match these filters. Clear the search or choose another status.
        </p>
      )}
    </>
  );
}
