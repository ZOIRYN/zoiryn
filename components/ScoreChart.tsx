"use client";

import { useMemo, useRef, useState } from "react";
import type { ScorePoint } from "@/lib/history";

const W = 800;
const H = 240;
const PAD = { l: 44, r: 16, t: 16, b: 30 };

const day = (t: number) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });

/** Weekly score, 0..1000, as a single amber line with a crosshair tooltip. */
export function ScoreChart({ points }: { points: ScorePoint[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const geo = useMemo(() => {
    if (!points.length) return null;
    const t0 = points[0].at;
    const t1 = points[points.length - 1].at;
    const span = Math.max(1, t1 - t0);
    const x = (t: number) => (points.length === 1 ? (PAD.l + W - PAD.r) / 2 : PAD.l + ((t - t0) / span) * (W - PAD.l - PAD.r));
    const y = (s: number) => PAD.t + (1 - s / 1000) * (H - PAD.t - PAD.b);
    const xy = points.map((p) => [x(p.at), y(p.score)] as const);
    const path = xy.map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
    return { x, y, xy, path };
  }, [points]);

  if (!points.length || !geo) {
    return (
      <div className="grid h-[200px] place-items-center rounded-[6px] border border-dashed border-rule text-center text-[15px] text-ink-soft">
        No score yet. The clerk files the first entry one week after registration.
      </div>
    );
  }

  const onMove = (e: React.PointerEvent) => {
    const el = wrap.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    geo.xy.forEach(([px], i) => {
      if (Math.abs(px - vx) < Math.abs(geo.xy[best][0] - vx)) best = i;
    });
    setHover(best);
  };

  const h = hover !== null ? points[hover] : null;
  const hx = hover !== null ? geo.xy[hover][0] : 0;
  const hy = hover !== null ? geo.xy[hover][1] : 0;
  const last = points[points.length - 1];
  const [lx, ly] = geo.xy[geo.xy.length - 1];

  return (
    <figure>
      <div ref={wrap} className="relative" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full touch-none" role="img" aria-label={`Score history, latest ${last.score} out of 1000`}>
          {/* recessive grid */}
          {[0, 250, 500, 750, 1000].map((v) => (
            <g key={v}>
              <line x1={PAD.l} x2={W - PAD.r} y1={geo.y(v)} y2={geo.y(v)} stroke="#e9f1f4" strokeOpacity={v === 0 ? 0.25 : 0.08} />
              <text x={PAD.l - 10} y={geo.y(v) + 4} textAnchor="end" fontSize="11" fill="#8aa6bc" fontFamily="var(--font-azeret), monospace">
                {v}
              </text>
            </g>
          ))}
          {/* x labels: first and last only */}
          <text x={geo.xy[0][0]} y={H - 8} textAnchor={points.length === 1 ? "middle" : "start"} fontSize="11" fill="#8aa6bc" fontFamily="var(--font-azeret), monospace">
            {day(points[0].at)}
          </text>
          {points.length > 1 && (
            <text x={lx} y={H - 8} textAnchor="end" fontSize="11" fill="#8aa6bc" fontFamily="var(--font-azeret), monospace">
              {day(last.at)}
            </text>
          )}

          {/* the line */}
          {points.length > 1 && <path d={geo.path} fill="none" stroke="#e0a83a" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
          {/* markers with a surface ring */}
          {geo.xy.map(([px, py], i) => (
            <circle key={i} cx={px} cy={py} r={i === geo.xy.length - 1 || hover === i ? 5 : 4} fill="#e0a83a" stroke="#0d2a4c" strokeWidth="2" />
          ))}
          {/* direct label on the latest point only */}
          <text x={points.length === 1 ? lx : lx - 10} y={ly < PAD.t + 18 ? ly + 22 : ly - 12} textAnchor={points.length === 1 ? "middle" : "end"} fontSize="13" fill="#e9f1f4" fontFamily="var(--font-familjen), sans-serif" fontWeight="600">
            {last.score}
          </text>

          {/* crosshair */}
          {h && <line x1={hx} x2={hx} y1={PAD.t} y2={H - PAD.b} stroke="#e9f1f4" strokeOpacity="0.35" strokeDasharray="3 3" />}
        </svg>

        {h && (
          <div
            className="pointer-events-none absolute z-10 min-w-[150px] -translate-x-1/2 -translate-y-full rounded-[4px] border border-rule bg-ground-deep/95 px-3 py-2 shadow-[0_12px_24px_-12px_rgba(0,0,0,0.8)]"
            style={{ left: `${(hx / W) * 100}%`, top: `${(hy / H) * 100}%`, marginTop: -12 }}
          >
            <div className="font-mono text-[10.5px] text-ink-faint">{day(h.at)}</div>
            <div className="font-display text-[22px] leading-tight">{h.score} / 1,000</div>
            <div className="font-mono text-[11px] text-ink-soft">
              {h.actions} actions · {h.breaches} breaches
            </div>
          </div>
        )}
      </div>
      <details className="mt-3 text-[13px] text-ink-soft">
        <summary className="cursor-pointer font-mono text-[11px] text-ink-faint hover:text-ink">View as table</summary>
        <table className="mt-2 w-full text-left font-mono text-[12px]">
          <thead className="text-ink-faint">
            <tr>
              <th className="py-1 font-normal">Week ending</th>
              <th className="py-1 font-normal">Score</th>
              <th className="py-1 font-normal">Actions</th>
              <th className="py-1 font-normal">Breaches</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={i} className="border-t border-rule">
                <td className="py-1">{day(p.at)}</td>
                <td className="py-1">{p.score}</td>
                <td className="py-1">{p.actions}</td>
                <td className="py-1">{p.breaches}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
