import Link from "next/link";
import { fieldSeed, fileSource, type FieldAgent } from "@/lib/field";
import { SpecimenLite as Specimen } from "@/components/SpecimenLite";
import { catalogNo, short } from "@/lib/format";

/** An agent found in the field: an ERC-8004 entry, its specimen drawn from its wallet and number. */
export function FieldCard({ a }: { a: FieldAgent }) {
  const name = a.file?.name || `ERC-8004 agent ${a.id}`;
  const services = a.file?.services.map((s) => s.name) ?? [];
  return (
    <Link
      href={`/field/${a.id}`}
      className="group relative flex flex-col overflow-hidden rounded-[5px] border border-[rgba(233,241,244,0.16)] bg-[linear-gradient(160deg,rgba(233,241,244,0.06),rgba(233,241,244,0.01))] transition-[transform,border-color] duration-300 hover:-translate-y-1 hover:border-amber/50"
    >
      <div className="flex items-start gap-4 px-4 pt-4">
        <div className="relative h-[84px] w-[84px] shrink-0 rounded-[2px] border border-[rgba(233,241,244,0.1)]">
          <Specimen
            seed={fieldSeed(a)}
            detail={0.45}
            className={`h-full w-full p-1.5 transition-transform duration-700 group-hover:rotate-[8deg] ${a.zoiryn ? "text-ink" : "text-ink/55"}`}
            title={name}
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[10.5px] text-ink-faint">#{a.id.toLocaleString("en-US")}</div>
          <div className="mt-0.5 line-clamp-2 break-words font-display text-[20px] leading-tight">{name}</div>
          <div className="truncate font-mono text-[11px] text-ink-faint">{fileSource(a.uri)}</div>
        </div>
      </div>
      <p className="mx-4 mt-3 line-clamp-3 min-h-[3.9em] text-[13.5px] leading-[1.3] text-ink-soft">
        {a.file?.description || (a.file ? "No description in its registration file." : "Its registration file could not be read.")}
      </p>
      <div className="mx-4 mt-3 flex min-h-[22px] flex-wrap gap-1.5">
        {services.slice(0, 4).map((s, i) => (
          <span key={`${s}-${i}`} className="rounded-full border border-rule px-2 py-[1px] font-mono text-[10.5px] text-ink-soft">
            {s}
          </span>
        ))}
        {a.file?.x402 && <span className="rounded-full border border-amber/50 px-2 py-[1px] font-mono text-[10.5px] text-amber">x402</span>}
      </div>
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-rule px-4 py-3 pt-3 font-mono text-[11px]">
        <span className="text-ink-faint">{short(a.wallet)}</span>
        {a.zoiryn ? (
          <span className="stamp text-[10px]">On file · {catalogNo(a.zoiryn)}</span>
        ) : (
          <span className="text-ink-faint">Not on file</span>
        )}
      </div>
    </Link>
  );
}
