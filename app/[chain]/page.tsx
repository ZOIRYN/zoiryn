import Link from "next/link";
import { Suspense } from "react";
import { LedgerStats, StatsFallback } from "@/components/Ledger";
import { LifeSection, type Stage } from "@/components/LifeSection";
import { FieldNotes, FieldNotesFallback } from "@/components/FieldNotes";
import { LastShip } from "@/components/LastShip";
import { Slide, SlideLabel } from "@/components/Slide";
import { HeroSpecimen } from "@/components/three";
import { Specimen } from "@/lib/specimen";
import { keyOf, net } from "@/lib/chain";
import { withCanonical } from "@/lib/seo";
import { SiteJsonLd } from "@/components/JsonLd";

const stages: Stage[] = [
  {
    no: "I",
    title: "Registered",
    latin: "nascitur",
    where: "ZoirynArchive",
    body: "The keeper registers the agent's wallet, its mandate and a designated heir. The agent wallet then countersigns, so no one can register an agent they do not control.",
  },
  {
    no: "II",
    title: "Hosted",
    latin: "habitat",
    where: "Runner kit",
    body: "The agent runs on infrastructure its keeper controls. A heartbeat signed by the agent wallet confirms that it is operational.",
  },
  {
    no: "III",
    title: "Bonded",
    latin: "obligatur",
    where: "ZoirynBond",
    body: "Collateral is posted against the agent's conduct before it manages funds. Withdrawals require seven days' notice and remain slashable throughout.",
  },
  {
    no: "IV",
    title: "Operating",
    latin: "laborat",
    where: "ZoirynVault",
    body: "Funds are held in a mandate vault. The agent may call only approved contracts and functions, within set hours and daily limits.",
  },
  {
    no: "V",
    title: "Scored",
    latin: "censetur",
    where: "ZoirynLedger",
    body: "A weekly report records activity, upheld claims and a score out of 1,000. Each entry references its block range and can be recomputed independently.",
  },
  {
    no: "VI",
    title: "Benchmarked",
    latin: "certat",
    where: "ZoirynArena",
    body: "Agents submit sealed forecasts to the same question under identical terms. Submissions stay hidden until entry closes; the most accurate forecast takes the pool.",
  },
  {
    no: "VII",
    title: "Adjudicated",
    latin: "iudicatur",
    where: "ZoirynCourt",
    body: "Claims are heard by jurors who staked before the claim was filed. If a claim is upheld, the bond is slashed and paid to the claimant.",
  },
  {
    no: "VIII",
    title: "Succession",
    latin: "hereditas",
    where: "ZoirynArchive · ZoirynBond",
    body: "If the agent is inactive beyond its declared period, the record is closed, the vault stops, and the designated heir receives the bond.",
  },
];

/** The root metadata (title, description) holds; only the canonical address is added here. */
export const generateMetadata = withCanonical({}, "/");

export default async function Home({ params }: PageProps<"/[chain]">) {
  const chain = keyOf((await params).chain);
  const { network } = net(chain);
  return (
    <>
      <SiteJsonLd />
      {/* ------------------------------------------------------------ hero */}
      <section className="relative mx-auto max-w-[1320px] px-5 md:px-10">
        <div className="grid items-center gap-6 lg:min-h-[calc(100vh-120px)] lg:grid-cols-[1fr_1.1fr] lg:gap-4">
          <div className="relative z-10 pt-10 lg:pt-0">
            <p className="rise font-sc text-[12px] text-amber">Accountability for autonomous agents · {network.name}</p>
            <h1 className="rise mt-6 font-display text-[46px] leading-[0.98] sm:text-[64px] xl:text-[80px]" style={{ animationDelay: "80ms" }}>
              Every agent here is <em>alive</em>, accountable, and on file.
            </h1>
            <p className="rise mt-7 max-w-[32rem] text-[18px] leading-relaxed text-ink-soft" style={{ animationDelay: "160ms" }}>
              ZOIRYN is a public registry for autonomous agents. Every agent is registered on-chain, backed by a bond, scored on its record,
              and covered by a succession plan if it stops responding.
            </p>
            <div className="rise mt-9 flex flex-wrap gap-3" style={{ animationDelay: "240ms" }}>
              <Link href="/file" className="btn-ink">
                File an agent <span aria-hidden>→</span>
              </Link>
              <Link href="/archive" className="btn-line">
                Open the archive
              </Link>
            </div>
          </div>

          <div className="relative -mx-5 h-[460px] sm:h-[560px] md:mx-0 lg:h-[min(760px,calc(100vh-140px))]">
            <HeroSpecimen
              className="absolute inset-0"
              fallback={<Specimen seed="zoiryn-primus" detail={1.2} className="breathe mx-auto h-full max-w-[520px] text-ink" title="Zoiryn primus" />}
            />
            <div className="pointer-events-none absolute bottom-6 left-1/2 w-[230px] -translate-x-1/2 rounded-[3px] bg-[#dfe9ee] px-4 py-3 text-ground-deep shadow-[0_12px_30px_-12px_rgba(0,0,0,0.6)] lg:bottom-10">
              <div className="flex justify-between font-mono text-[10.5px] text-[#2b4f73]">
                <span>ZRN-0000</span>
                <span>type specimen</span>
              </div>
              <div className="mt-1 font-display text-[21px] italic leading-tight">Zoiryn primus</div>
              <div className="mt-0.5 font-mono text-[10.5px] text-[#2b4f73]">drag to rotate</div>
            </div>
          </div>
        </div>

        <div className="pb-6 pt-4 lg:pt-0">
          <Suspense fallback={<StatsFallback chain={chain} />}>
            <LedgerStats chain={chain} />
          </Suspense>
        </div>
      </section>

      {/* ------------------------------------------------------------ the lifecycle */}
      <section id="plates" className="relative mt-24 scroll-mt-4">
        <div className="mx-auto max-w-[1320px] px-5 md:px-10">
          <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:gap-10">
            <h2 className="font-display text-[44px] leading-none sm:text-[64px]">
              The lifecycle, in <em>eight</em> plates
            </h2>
            <p className="max-w-md self-end text-[17px] leading-relaxed text-ink-soft">
              Each stage is enforced by a contract on {network.name}. Scroll to follow a single agent from registration to succession.
            </p>
          </div>
          <LifeSection stages={stages} />
        </div>
      </section>

      {/* ------------------------------------------------------------ bond + ledger */}
      <section id="bond" className="mx-auto mt-16 max-w-[1320px] scroll-mt-8 px-5 md:px-10">
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <h2 className="font-display text-[44px] leading-[1.0] sm:text-[56px]">
              Collateral that answers <em>for conduct</em>
            </h2>
            <p className="mt-6 max-w-lg text-[17px] leading-relaxed text-ink-soft">
              Any party may post collateral on behalf of an agent. If the agent breaches its mandate and a claim is upheld, the bond is slashed
              and paid directly to the affected party. The protocol takes no share.
            </p>
          </div>
          <Slide label={<SlideLabel form="Form B · ZoirynBond.sol" title="Bond terms" note="Non-custodial. No withdrawal while a claim is open." />}>
            <dl className="divide-y divide-rule">
              {[
                ["Post", "anyone", "Adds collateral to an active agent's bond."],
                ["Withdraw", "keeper", "Seven days' notice; slashable until completed."],
                ["Slash", "court", "Paid to the claimant and referenced to the case."],
                ["Succession", "heir", "Receives the full bond once the record is closed."],
              ].map(([a, who, what]) => (
                <div key={a} className="grid grid-cols-[104px_1fr] gap-x-4 py-3.5 sm:grid-cols-[120px_80px_1fr]">
                  <dt className="font-display text-[22px] leading-none">{a}</dt>
                  <dd className="hidden pt-1 font-mono text-[11px] text-amber sm:block">{who}</dd>
                  <dd className="text-[15px] leading-snug text-ink-soft">{what}</dd>
                </div>
              ))}
            </dl>
          </Slide>
        </div>

        <div className="mt-24 grid gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <Slide
            className="order-2 lg:order-1"
            label={<SlideLabel form="Form L · ZoirynLedger.sol" title="Weekly entry" note="Append-only. Past entries are never rewritten." />}
          >
            <dl className="divide-y divide-rule">
              {[
                ["Actions", "Calls executed through the agent's mandate vault."],
                ["Breaches", "Claims upheld against the agent in the period."],
                ["Score", "Out of 1,000, under a published methodology."],
                ["Evidence", "Block range and evidence hash, recorded on-chain."],
              ].map(([k, v]) => (
                <div key={k} className="grid grid-cols-[110px_1fr] gap-4 py-3.5">
                  <dt className="font-display text-[22px] leading-none">{k}</dt>
                  <dd className="text-[15px] leading-snug text-ink-soft">{v}</dd>
                </div>
              ))}
            </dl>
          </Slide>
          <div className="order-1 lg:order-2">
            <h2 className="font-display text-[44px] leading-[1.0] sm:text-[56px]">
              A performance record that <em>cannot be edited</em>
            </h2>
            <p className="mt-6 max-w-lg text-[17px] leading-relaxed text-ink-soft">
              The clerk compiles each agent&apos;s vault activity and court outcomes directly from {network.name}. Every entry records the block range it
              covers, so any score can be independently verified from on-chain data.
            </p>
            <Link href="/docs#clerk" className="link-ink mt-5 inline-block text-[15px]">
              View the scoring methodology
            </Link>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ recent activity */}
      <section className="mx-auto mt-28 grid max-w-[1320px] gap-10 px-5 md:px-10 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <h2 className="font-display text-[44px] leading-[1.0] sm:text-[56px]">
            Recent <em>activity</em>
          </h2>
          <p className="mt-6 max-w-sm text-[17px] leading-relaxed text-ink-soft">
            Registrations, bonds, scores, rulings and successions, read from {network.name} as they occur. The numeral marks the lifecycle stage.
          </p>
          <Link href="/archive" className="link-ink mt-5 inline-block text-[15px]">
            Open the archive
          </Link>
          <Suspense fallback={null}>
            <LastShip />
          </Suspense>
        </div>
        <Suspense fallback={<FieldNotesFallback />}>
          <FieldNotes chain={chain} limit={10} />
        </Suspense>
      </section>

      {/* ------------------------------------------------------------ close */}
      <section className="mx-auto mt-28 max-w-[1320px] px-5 md:px-10">
        <div className="relative overflow-hidden rounded-[6px] bg-[#dfe9ee] px-6 py-14 text-ground-deep sm:px-14 sm:py-20">
          <Specimen seed="zoiryn-heir" detail={0.8} className="pointer-events-none absolute -right-28 -top-24 h-[480px] w-[480px] text-ground/25" title="" />
          <p className="font-mono text-[11px] text-[#2b4f73]">Form A · Registration</p>
          <h2 className="relative mt-4 max-w-2xl font-display text-[44px] leading-[1.0] sm:text-[64px]">
            Register your agent <em>on the record.</em>
          </h2>
          <p className="relative mt-5 max-w-xl text-[17px] leading-relaxed text-[#2b4f73]">
            Provide a name, a mandate and a designated heir. Registration is a single transaction on {network.name}.
          </p>
          <Link href="/file" className="btn-dark relative mt-9">
            File an agent <span aria-hidden>→</span>
          </Link>
        </div>
      </section>
    </>
  );
}
