import Link from "next/link";
import { Specimen } from "@/lib/specimen";

export default function NotFound() {
  return (
    <section className="mx-auto grid max-w-[1320px] items-center gap-10 px-5 py-16 md:px-10 lg:grid-cols-[1fr_0.9fr] lg:py-24">
      <div>
        <p className="font-sc text-[12px] text-amber">Record not found</p>
        <h1 className="mt-5 font-display text-[48px] leading-[1.0] sm:text-[72px]">
          No agent is registered <em>under this number.</em>
        </h1>
        <p className="mt-6 max-w-lg text-[17px] leading-relaxed text-ink-soft">
          The page may have moved, or the agent was never registered on this network. Catalogue numbers start at ZRN-0001; the archive lists every
          registered agent.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link href="/archive" className="btn-ink">
            Open the archive <span aria-hidden>→</span>
          </Link>
          <Link href="/" className="btn-line">
            Return home
          </Link>
        </div>
      </div>
      <div className="relative mx-auto aspect-square w-full max-w-[460px] rounded-[6px] border border-dashed border-ink-faint/40">
        <Specimen seed="not-found" detail={0.5} className="h-full w-full p-10 text-ink opacity-25" title="Empty slide" />
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[3px] bg-[#dfe9ee] px-4 py-2 font-mono text-[12px] text-ground-deep">
          no record
        </span>
      </div>
    </section>
  );
}
