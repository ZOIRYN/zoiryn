"use client";

import { useEffect, useRef, useState } from "react";
import { LifeSpecimen } from "./three";
import { Specimen } from "@/lib/specimen";

export type Stage = { no: string; title: string; latin: string; body: string; where: string };

export function LifeSection({ stages }: { stages: Stage[] }) {
  const progress = useRef(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const line = window.innerHeight * 0.55;
      let p = 0;
      refs.current.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (r.top <= line) p = i + Math.min(1, (line - r.top) / r.height);
      });
      progress.current = Math.min(stages.length, p);
      const idx = Math.min(stages.length - 1, Math.floor(progress.current));
      setActive((a) => (a === idx ? a : idx));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [stages.length]);

  return (
    <div className="relative grid lg:grid-cols-[1.15fr_1fr] lg:gap-10">
      {/* the jar stays in view while the plates go by */}
      <div className="sticky top-0 z-0 h-[50vh] lg:h-screen">
        <div className="relative h-full">
          <LifeSpecimen
            progress={progress}
            className="absolute inset-y-0 -left-5 -right-5 md:-left-10 lg:right-14"
            fallback={<Specimen seed="zoiryn-primus" detail={1} className="mx-auto h-full max-h-[520px] w-full text-ink" title="Zoiryn primus" />}
          />
          {/* stage rail */}
          <ol className="absolute right-0 top-1/2 hidden -translate-y-1/2 flex-col items-end gap-3 lg:flex" aria-hidden>
            {stages.map((s, i) => (
              <li key={s.no} className="flex items-center gap-3">
                <span className={`font-mono text-[11px] transition-colors ${i === active ? "text-amber" : "text-ink-faint"}`}>{s.no}</span>
                <span className={`h-px transition-all duration-500 ${i === active ? "w-8 bg-amber" : i < active ? "w-4 bg-ink-soft" : "w-4 bg-ink-faint/50"}`} />
              </li>
            ))}
          </ol>
          <div className="pointer-events-none absolute bottom-8 left-0 hidden lg:block">
            <div className="font-mono text-[11px] text-ink-faint">Plate {stages[active].no} of VIII</div>
            <div className="font-display text-[22px] italic">{stages[active].latin}</div>
          </div>
        </div>
      </div>

      <ol className="relative z-10 -mt-[12vh] lg:mt-0">
        {stages.map((s, i) => (
          <li
            key={s.no}
            ref={(el) => {
              refs.current[i] = el;
            }}
            className="flex min-h-[88vh] items-end py-8 lg:min-h-screen lg:items-center lg:py-10"
          >
            <div
              className={`w-full rounded-[3px] border bg-ground/90 p-6 backdrop-blur-[2px] transition-[border-color,opacity] duration-500 sm:p-8 lg:bg-transparent lg:p-0 lg:backdrop-blur-none ${
                i === active ? "border-rule opacity-100 lg:border-transparent" : "border-transparent opacity-45"
              }`}
            >
              <div className="flex items-baseline gap-4">
                <span className="font-display text-[52px] leading-none text-ink-faint lg:text-[88px]">{s.no}</span>
                <span className="font-sc text-[12px] text-amber">{s.where}</span>
              </div>
              <h3 className="mt-3 font-display text-[34px] leading-[1.02] lg:text-[54px]">
                {s.title} <span className="italic text-ink-soft">{s.latin}</span>
              </h3>
              <p className="mt-5 max-w-[30rem] text-[17px] leading-relaxed text-ink-soft lg:text-[18px]">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
