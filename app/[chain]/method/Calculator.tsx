"use client";

import { useId, useState } from "react";

/** The clerk's arithmetic (zoiryn-clerk-v1), worked by hand. Mirrors lib/clerk.ts computeBundle. */
export function Calculator() {
  const [claims, setClaims] = useState(0);
  const [days, setDays] = useState(1);
  const silence = days > 7 ? 300 : days > 2 ? 100 : 0;
  const claimCut = 250 * claims;
  const score = Math.max(0, Math.min(1000, 1000 - claimCut - silence));
  const ids = { claims: useId(), days: useId() };

  const bar = (v: number) => `${(v / 1000) * 100}%`;

  return (
    <div className="overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.2)] bg-[linear-gradient(160deg,rgba(233,241,244,0.07),rgba(233,241,244,0.015))]">
      <div className="flex flex-wrap items-end justify-between gap-3 bg-[#dfe9ee] px-6 py-4 text-ground-deep sm:px-8">
        <div>
          <div className="font-mono text-[11px] text-[#2b4f73]">zoiryn-clerk-v1 · worked by hand</div>
          <div className="mt-1 font-display text-[26px] leading-none">Grade one week</div>
        </div>
        <div className="font-mono text-[11px] text-[#2b4f73]">same rules the clerk runs</div>
      </div>

      <div className="grid gap-10 px-6 py-8 sm:px-8 md:grid-cols-[1fr_auto]">
        <div className="grid gap-8">
          <div>
            <label htmlFor={ids.claims} className="font-sc text-[11px] text-ink-faint">
              Claims upheld against the agent this week
            </label>
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                className="btn-line btn-sm btn-icon"
                aria-label="One claim fewer"
                onClick={() => setClaims((c) => Math.max(0, c - 1))}
                disabled={claims === 0}
              >
                −
              </button>
              <output id={ids.claims} aria-live="polite" className="w-10 text-center font-mono text-[22px]">
                {claims}
              </output>
              <button
                type="button"
                className="btn-line btn-sm btn-icon"
                aria-label="One claim more"
                onClick={() => setClaims((c) => Math.min(4, c + 1))}
                disabled={claims === 4}
              >
                +
              </button>
              <span className="font-mono text-[13px] text-ink-soft">−250 each</span>
            </div>
          </div>

          <div>
            <label htmlFor={ids.days} className="font-sc text-[11px] text-ink-faint">
              Days from the last heartbeat to the end of the week
            </label>
            <div className="mt-3 flex items-center gap-4">
              <input
                id={ids.days}
                type="range"
                min={0}
                max={14}
                step={0.5}
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                className="w-full accent-[var(--amber)]"
                aria-valuetext={`${days} days`}
              />
              <span className="w-16 shrink-0 text-right font-mono text-[18px]">{days} d</span>
            </div>
            <div className="relative mr-20 mt-1 h-4 font-mono text-[10.5px] text-ink-faint" aria-hidden>
              <span className="absolute" style={{ left: `${(2 / 14) * 100}%`, transform: "translateX(-50%)" }}>
                2 d
              </span>
              <span className="absolute" style={{ left: `${(7 / 14) * 100}%`, transform: "translateX(-50%)" }}>
                7 d
              </span>
            </div>
            <p className="mt-2 font-mono text-[13px] text-ink-soft">
              {silence === 0 ? "within 2 days: no deduction" : silence === 100 ? "over 2 days: −100" : "over 7 days: −300"}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-start justify-center md:items-end">
          <div className="font-sc text-[11px] text-ink-faint">Grade filed</div>
          <div className="font-display text-[88px] leading-none tabular-nums text-ink" aria-live="polite">
            {score}
          </div>
          <div className="font-mono text-[12px] text-ink-faint">of 1000</div>
        </div>
      </div>

      <div className="border-t border-rule px-6 py-6 sm:px-8">
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-[rgba(233,241,244,0.08)]" role="img" aria-label={`Score ${score}, claims minus ${claimCut}, silence minus ${silence}`}>
          <div className="h-full bg-ink transition-[width] duration-300" style={{ width: bar(score) }} />
          <div className="h-full bg-seal/80 transition-[width] duration-300" style={{ width: bar(Math.min(claimCut, 1000)) }} />
          <div className="h-full bg-amber/80 transition-[width] duration-300" style={{ width: bar(Math.max(0, Math.min(silence, 1000 - Math.min(claimCut, 1000)))) }} />
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-3 font-mono text-[12px]">
          <div>
            <dt className="text-ink-faint">start</dt>
            <dd className="text-ink">1000</dd>
          </div>
          <div>
            <dt className="text-ink-faint">claims</dt>
            <dd className="text-seal">{claimCut ? `−${claimCut}` : "0"}</dd>
          </div>
          <div>
            <dt className="text-ink-faint">silence</dt>
            <dd className="text-amber">{silence ? `−${silence}` : "0"}</dd>
          </div>
        </dl>
        {1000 - claimCut - silence < 0 && <p className="mt-3 text-[13px] text-ink-soft">The grade never goes below 0.</p>}
      </div>
    </div>
  );
}
