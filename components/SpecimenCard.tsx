import Link from "next/link";
import type { SpecimenRecord } from "@/lib/archive";
import { Specimen } from "@/lib/specimen";
import { amount, catalogNo, epithet, fileDate, short } from "@/lib/format";

export function statusOf(s: SpecimenRecord, now: number): { label: string; tone: "alive" | "quiet" | "dead" } {
  if (s.deceased) return { label: "Closed", tone: "dead" };
  const silentDays = (now - s.lastSeen) / 86400;
  if (silentDays > s.willDays) return { label: "Inactive", tone: "quiet" };
  return { label: "Active", tone: "alive" };
}

export const toneCls = (tone: "alive" | "quiet" | "dead") =>
  tone === "dead" ? "!text-ink-faint !border-ink-faint/50 !bg-transparent" : tone === "quiet" ? "!text-seal !border-seal/60 !bg-seal/5" : "";

/** A slide pulled from the slide box: frosted label on top, the organism under glass. */
export function SpecimenCard({ s, now }: { s: SpecimenRecord; now: number }) {
  const st = statusOf(s, now);
  const name = s.meta.name || `Agent ${catalogNo(s.id)}`;
  return (
    <Link
      href={`/archive/${s.id}`}
      className="group relative block overflow-hidden rounded-[5px] border border-[rgba(233,241,244,0.2)] bg-[linear-gradient(160deg,rgba(233,241,244,0.09),rgba(233,241,244,0.02))] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] transition-[transform,border-color] duration-300 hover:-translate-y-1 hover:border-amber/50"
    >
      <div className="relative bg-[#dfe9ee] px-4 pb-3 pt-3 text-ground-deep">
        <div className="flex justify-between font-mono text-[10.5px] text-[#2b4f73]">
          <span>{catalogNo(s.id)}</span>
          <span>{fileDate(s.bornAt)}</span>
        </div>
        <div className="mt-1 truncate font-display text-[22px] leading-tight">{name}</div>
        <div className="truncate font-display text-[14px] italic text-[#2b4f73]">
          {(s.meta.model || "Agens").split(" ")[0]} {epithet(s.agent)}
        </div>
      </div>
      <div className="relative mx-4 my-4 aspect-square rounded-[2px] border border-[rgba(233,241,244,0.1)]">
        <Specimen
          seed={s.agent}
          detail={0.6}
          className={`h-full w-full p-3 text-ink transition-transform duration-700 group-hover:rotate-[8deg] ${st.tone === "dead" ? "opacity-30" : ""}`}
          title={name}
        />
        <span className={`stamp absolute left-2 top-2 text-[10px] ${toneCls(st.tone)}`}>{st.label}</span>
      </div>
      <div className="flex justify-between border-t border-rule px-4 py-3 font-mono text-[11px] text-ink-soft">
        <span>bond {s.bond ? amount(s.bond.held) : "—"}</span>
        <span>{s.confirmed ? `score ${s.report ? s.report.score : "—"}` : "unconfirmed"}</span>
      </div>
      <span className="sr-only">Agent wallet {short(s.agent)}</span>
    </Link>
  );
}
