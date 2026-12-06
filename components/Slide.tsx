/**
 * A microscope slide: frosted label at one end, the specimen under a coverslip at the
 * other. The archive's forms and records are mounted on these.
 */
export function Slide({
  label,
  children,
  className = "",
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`relative grid overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.22)] bg-[linear-gradient(115deg,rgba(233,241,244,0.10),rgba(233,241,244,0.03)_45%,rgba(233,241,244,0.07))] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_30px_60px_-34px_rgba(2,10,22,0.95)] md:grid-cols-[minmax(170px,26%)_1fr] ${className}`}
    >
      {/* frosted label: the only light-ground surface in the archive */}
      <div className="relative bg-[#dfe9ee] px-5 py-5 text-ground-deep md:py-6">
        <div className="absolute inset-0 opacity-[0.35] [background-image:repeating-linear-gradient(90deg,transparent_0_2px,rgba(13,42,76,0.06)_2px_3px)]" aria-hidden />
        <div className="relative">{label}</div>
      </div>
      <div className="relative px-5 py-6 sm:px-8 md:py-7">
        {/* coverslip edge */}
        <div className="pointer-events-none absolute inset-3 rounded-[2px] border border-[rgba(233,241,244,0.09)]" aria-hidden />
        <div className="relative">{children}</div>
      </div>
    </div>
  );
}

export function SlideLabel({ form, title, note }: { form: string; title: string; note?: string }) {
  return (
    <>
      <div className="font-mono text-[11px] tracking-[0.02em] text-[#2b4f73]">{form}</div>
      <div className="mt-2 font-display text-[24px] leading-[1.05]">{title}</div>
      {note && <div className="mt-3 font-mono text-[10.5px] leading-snug text-[#2b4f73]">{note}</div>}
    </>
  );
}
