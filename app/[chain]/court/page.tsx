import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { courtTerms, listCases, type CaseView } from "@/lib/reads";
import { readSpecimen } from "@/lib/archive";
import { keyOf, net, type ChainKey } from "@/lib/chain";
import { amount, catalogNo, fileDate, nowSeconds, short } from "@/lib/format";
import { PageHeader, type Reading } from "@/components/PageHeader";
import { Slide, SlideLabel } from "@/components/Slide";
import { CaseActions, FileClaim, JurorPanel } from "./CourtActions";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "The Court",
  description: "Claims against agents and appeals against grades, decided by a staked jury with sealed ballots. Upheld claims are paid from the agent's bond.",
};

export const generateMetadata = withCanonical(META, "/court");

const isLink = (s: string) => /^(https?|ipfs):\/\//.test(s);

const verdictTone: Record<string, string> = {
  Open: "",
  Upheld: "!text-seal !border-seal/60 !bg-seal/10",
  Rejected: "!text-ink !border-ink/40 !bg-transparent",
  Dismissed: "!text-ink-faint !border-ink-faint/50 !bg-transparent",
};

/* ------------------------------------------------------------------ tally */

/** Weight for and against, with the quorum the case was filed under. While voting is
 *  open the ballots are sealed, so only their count and total weight are known. */
function Tally({ c, now }: { c: CaseView; now: number }) {
  if (c.status === "Open" && now < c.voteEnd) {
    const sealedW = Number(c.sealedWeight);
    const q = Number(c.quorum);
    const scale = Math.max(sealedW, q, 1);
    return (
      <div>
        <div className="flex items-baseline justify-between font-mono text-[11px]">
          <span className="text-ink">
            {c.sealedCount} sealed {c.sealedCount === 1 ? "ballot" : "ballots"}
          </span>
          <span className="text-ink-soft">weight {amount(c.sealedWeight)}</span>
        </div>
        <div className="relative mt-2 h-[10px] overflow-hidden rounded-full bg-[rgba(233,241,244,0.08)] shadow-[inset_0_1px_2px_rgba(2,10,22,0.6)]">
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-[repeating-linear-gradient(135deg,rgba(233,241,244,0.5)_0_4px,rgba(233,241,244,0.15)_4px_8px)]"
            style={{ width: `${(sealedW / scale) * 100}%` }}
          />
          <span className="absolute -inset-y-1.5 w-px bg-print" style={{ left: `${Math.min(100, (q / scale) * 100)}%` }} />
        </div>
        <p className="mt-2 font-mono text-[10px] text-ink-faint">Votes stay sealed until {fileDate(c.voteEnd)} · quorum {amount(c.quorum)}</p>
      </div>
    );
  }
  const f = Number(c.forWeight);
  const a = Number(c.againstWeight);
  const q = Number(c.quorum);
  const total = f + a;
  const scale = Math.max(total, q, 1);
  const fw = (f / scale) * 100;
  const aw = (a / scale) * 100;
  const qx = Math.min(100, (q / scale) * 100);
  return (
    <div>
      <div className="flex items-baseline justify-between font-mono text-[11px]">
        <span className="text-amber">Uphold {amount(String(f))}</span>
        <span className="text-ink-soft">Reject {amount(String(a))}</span>
      </div>
      <div className="relative mt-2 h-[10px] rounded-full bg-[rgba(233,241,244,0.08)] shadow-[inset_0_1px_2px_rgba(2,10,22,0.6)]">
        <span className="absolute inset-y-0 left-0 rounded-l-full bg-[linear-gradient(90deg,#c4902f,#e0a83a)]" style={{ width: `${fw}%` }} />
        <span className="absolute inset-y-0 rounded-r-full bg-[rgba(233,241,244,0.55)]" style={{ left: `${fw}%`, width: `${aw}%` }} />
        {/* quorum line */}
        <span className="absolute -inset-y-1.5 w-px bg-print" style={{ left: `${qx}%` }} />
      </div>
      <div className="relative mt-1.5 h-4">
        <span className="absolute -translate-x-1/2 whitespace-nowrap font-mono text-[10px] text-ink-faint" style={{ left: `${Math.min(92, Math.max(8, qx))}%` }}>
          quorum {amount(c.quorum)}
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ case file */

function phaseNote(c: CaseView, now: number) {
  if (c.status !== "Open") return "";
  const h = (t: number) => {
    const hours = Math.max(1, Math.ceil((t - now) / 3600));
    return hours > 48 ? `${Math.ceil(hours / 24)} days` : `${hours} h`;
  };
  if (now < c.voteEnd) return ` · ${h(c.voteEnd)} left to seal ballots`;
  if (now < c.revealEnd) return ` · ballots opening, ${h(c.revealEnd)} left`;
  return " · ready for ruling";
}

function CaseFile({ c, agentName, now }: { c: CaseView; agentName: string; now: number }) {
  const appeal = c.kind === "Appeal";
  return (
    <article className="relative pt-7">
      {/* folder tab */}
      <div className="absolute left-0 top-0 h-8 rounded-t-[6px] border border-b-0 border-[rgba(233,241,244,0.18)] bg-ground-2 px-4 pt-1.5 font-mono text-[12px] text-ink-soft">
        Case {String(c.id).padStart(3, "0")}
      </div>
      <div className="rounded-[6px] rounded-tl-none border border-[rgba(233,241,244,0.18)] bg-[linear-gradient(160deg,rgba(233,241,244,0.07),rgba(233,241,244,0.015))] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_30px_60px_-36px_rgba(2,10,22,0.95)]">
        <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <span className={`stamp text-[10px] ${appeal && c.status === "Upheld" ? "!text-amber !border-amber/60 !bg-amber/10" : verdictTone[c.status]}`}>
                {c.status === "Upheld" ? (appeal ? "Upheld · grade struck" : "Upheld · bond slashed") : c.status}
              </span>
              {appeal && <span className="chip !py-0.5 !text-[10px]">Grade appeal</span>}
              <span className="font-mono text-[11px] text-ink-faint">
                filed {fileDate(c.openedAt)}
                {phaseNote(c, now)}
              </span>
            </div>
            <h2 className="mt-3 font-display text-[28px] leading-[1.15] sm:text-[32px]">
              {appeal ? (
                <>
                  <Link className="link-ink" href={`/archive/${c.agentId}`}>
                    {agentName}
                  </Link>{" "}
                  <em className="text-ink-soft">v.</em> <span className="text-ink-soft">the clerk</span>
                </>
              ) : (
                <>
                  <span className="font-mono text-[18px] text-ink-soft">{short(c.claimant)}</span> <em className="text-ink-soft">v.</em>{" "}
                  <Link className="link-ink" href={`/archive/${c.agentId}`}>
                    {agentName}
                  </Link>
                </>
              )}
            </h2>
            <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
              <div>
                <dt className="font-sc text-[10.5px] text-ink-faint">{appeal ? "Grade under appeal" : "Claim"}</dt>
                <dd className="mt-0.5 font-display text-[22px]">{appeal ? `Entry ${c.entryIndex + 1}` : amount(c.amount)}</dd>
              </div>
              <div>
                <dt className="font-sc text-[10.5px] text-ink-faint">{c.status === "Upheld" && !appeal ? "Paid to claimant" : "Deposit"}</dt>
                <dd className="mt-0.5 font-display text-[22px]">{c.status === "Upheld" && !appeal ? amount(c.paid) : amount(c.deposit)}</dd>
              </div>
              <div>
                <dt className="font-sc text-[10.5px] text-ink-faint">Jurors</dt>
                <dd className="mt-0.5 font-display text-[22px]">{c.sealedCount}</dd>
              </div>
            </dl>
          </div>
          <div className="lg:pt-10">
            <Tally c={c} now={now} />
          </div>
        </div>

        {/* exhibits */}
        <div className="grid gap-px border-t border-rule bg-rule sm:grid-cols-2">
          {[
            [appeal ? "Exhibit A · Keeper's grounds" : "Exhibit A · Claimant's evidence", c.evidence],
            [appeal ? "Exhibit B · Clerk's response" : "Exhibit B · Keeper's response", c.response],
          ].map(([k, v]) => (
            <div key={k} className="bg-ground px-6 py-4 sm:px-8">
              <div className="font-sc text-[10.5px] text-ink-faint">{k}</div>
              <div className="mt-1.5 text-[14px]">
                {v ? (
                  isLink(v) ? (
                    <a className="link-ink break-all" href={v} target="_blank" rel="noreferrer nofollow">
                      {v}
                    </a>
                  ) : (
                    <span className="break-words text-ink-soft">{v}</span>
                  )
                ) : (
                  <span className="text-ink-faint">Not submitted</span>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="border-t border-rule px-6 pb-5 sm:px-8">
          <CaseActions c={c} />
        </div>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ data */

async function Docket({ chain }: { chain: ChainKey }) {
  await connection();
  const { contracts } = net(chain);
  const cases = await listCases(chain);
  const now = nowSeconds();
  if (!cases.length) {
    return (
      <div className="rounded-[6px] border border-dashed border-ink/30 px-6 py-14 text-center">
        <p className="font-display text-[28px]">{contracts.court ? "No claims filed." : "The court opens at launch."}</p>
        <p className="mx-auto mt-2 max-w-xl text-[15px] text-ink-soft">No claims have been filed against any agent. Jurors can stake now and will be called when the first claim is filed.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/docs#court" className="btn-line btn-sm">
            How the court works
          </Link>
        </div>
      </div>
    );
  }
  const names = await Promise.all(cases.map(async (c) => (await readSpecimen(chain, c.agentId))?.meta.name || catalogNo(c.agentId)));
  return (
    <div className="grid gap-10">
      {cases.map((c, i) => (
        <CaseFile key={c.id} c={c} agentName={names[i]} now={now} />
      ))}
    </div>
  );
}

function headReadings(t: Awaited<ReturnType<typeof courtTerms>> | null, open: { claims: number; appeals: number } | null): Reading[] {
  return [
    {
      label: "Open claims",
      value: open ? open.claims : "—",
      note: open && open.appeals ? `bonds frozen until ruled · ${open.appeals} grade ${open.appeals === 1 ? "appeal" : "appeals"}` : "bonds frozen until ruled",
    },
    { label: "Case deposit", value: t ? amount(t.deposit) : "—", note: "returned if upheld; 80% if dismissed" },
    { label: "Quorum (new cases)", value: t ? amount(t.quorum) : "—", note: "sealed stake, fixed at filing" },
    { label: "Total juror stake", value: t ? amount(t.staked) : "—", note: t ? `minimum ${amount(t.minVote)} to vote` : "minimum stake applies" },
  ];
}

function Head({ readings }: { readings: Reading[] }) {
  return (
    <PageHeader
      plate="VII"
      kicker="Plate VII · Adjudication"
      title={
        <>
          The <em>Court</em>
        </>
      }
      latin="iudicium"
      lede="Claims against agents, and keepers' appeals against weekly grades, are decided by a staked jury. Ballots are sealed for three days and opened over the next two, so no juror sees the tally before voting. Every juror who staked before filing may vote, the parties are excluded, and a claimed agent's bond is frozen until the ruling."
      readings={readings}
    />
  );
}

async function CourtHeader({ chain }: { chain: ChainKey }) {
  await connection();
  const [t, cases] = await Promise.all([courtTerms(chain), listCases(chain)]);
  const open = cases.filter((c) => c.status === "Open");
  return <Head readings={headReadings(t, { claims: open.filter((c) => c.kind === "Claim").length, appeals: open.filter((c) => c.kind === "Appeal").length })} />;
}

async function Counter({ chain }: { chain: ChainKey }) {
  await connection();
  const t = await courtTerms(chain);
  return (
    <div className="grid gap-8">
      <Slide
        label={
          <SlideLabel
            form="Form C · ZoirynCourt.sol"
            title="File a claim"
            note={`Deposit ${t ? amount(t.deposit) : "—"}. Returned if upheld; four fifths returned if dismissed.`}
          />
        }
      >
        <FileClaim deposit={t?.deposit ?? "0"} />
      </Slide>
      <Slide label={<SlideLabel form="Form J · ZoirynCourt.sol" title="Juror registry" note="Seven days' notice to withdraw." />}>
        <JurorPanel />
      </Slide>
    </div>
  );
}

export default async function CourtPage({ params }: PageProps<"/[chain]/court">) {
  const chain = keyOf((await params).chain);
  return (
    <>
      <Suspense fallback={<Head readings={headReadings(null, null)} />}>
        <CourtHeader chain={chain} />
      </Suspense>
      <section className="mx-auto mt-10 max-w-[1320px] px-5 md:px-10">
        <h2 className="mb-6 font-display text-[36px] leading-none">Docket</h2>
        <Suspense fallback={<div className="h-72 animate-pulse rounded-[6px] border border-rule" />}>
          <Docket chain={chain} />
        </Suspense>
        <h2 className="mb-6 mt-20 font-display text-[36px] leading-none">Clerk&apos;s counter</h2>
        <Suspense fallback={<div className="h-72 animate-pulse rounded-[6px] border border-rule" />}>
          <Counter chain={chain} />
        </Suspense>
      </section>
    </>
  );
}
