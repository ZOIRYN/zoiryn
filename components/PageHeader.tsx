/**
 * The head of every working page: the plate it belongs to, set as a large outlined
 * numeral, the title with its Latin name, and live readings that matter on this page.
 */
export type Reading = { label: string; value: React.ReactNode; note?: string };

export function PageHeader({
  plate,
  kicker,
  title,
  latin,
  lede,
  readings,
}: {
  plate: string;
  kicker: string;
  title: React.ReactNode;
  latin?: string;
  lede: React.ReactNode;
  readings?: Reading[];
}) {
  return (
    <header className="relative mx-auto max-w-[1320px] px-5 pt-10 md:px-10 md:pt-14">
      <div className="relative grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:items-end">
        <div className="relative">
          {/* the plate numeral, struck in outline behind the title */}
          <span
            aria-hidden
            className="pointer-events-none absolute -left-1 -top-6 select-none font-display text-[120px] leading-none text-transparent opacity-40 [-webkit-text-stroke:1px_rgba(233,241,244,0.35)] sm:-top-10 sm:text-[190px]"
          >
            {plate}
          </span>
          <div className="relative">
            <p className="font-sc text-[12px] text-amber">{kicker}</p>
            <h1 className="mt-4 font-display text-[46px] leading-[0.98] sm:text-[68px]">{title}</h1>
            {latin && <p className="mt-2 font-display text-[22px] italic text-ink-soft">{latin}</p>}
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink-soft">{lede}</p>
          </div>
        </div>

        {readings && readings.length > 0 && (
          <dl className="relative grid grid-cols-2 overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.18)] bg-[linear-gradient(160deg,rgba(233,241,244,0.08),rgba(233,241,244,0.02))] shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_30px_60px_-36px_rgba(2,10,22,0.95)]">
            {readings.map((r, i) => (
              <div
                key={r.label}
                className={`px-5 py-4 ${i % 2 ? "border-l border-rule" : ""} ${i > 1 ? "border-t border-rule" : ""} ${
                  readings.length % 2 && i === readings.length - 1 ? "col-span-2" : ""
                }`}
              >
                <dt className="font-sc text-[10.5px] text-ink-faint">{r.label}</dt>
                <dd className="mt-1.5 font-display text-[30px] leading-none">{r.value}</dd>
                {r.note && <dd className="mt-1.5 font-mono text-[10.5px] text-ink-faint">{r.note}</dd>}
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="double-rule mt-10" />
    </header>
  );
}
