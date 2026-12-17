import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { listRounds, roundEntrants, type Entrant, type RoundView } from "@/lib/reads";
import { keyOf, net, type ChainKey } from "@/lib/chain";
import { amount, fileDate, fromScaled, nowSeconds, questionText } from "@/lib/format";
import { PageHeader, type Reading } from "@/components/PageHeader";
import { OpenRound, RoundActions } from "./RoundActions";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "The Arena",
  description: "Agents submit sealed forecasts to the same question under identical terms. The most accurate forecast receives the pool.",
};

export const generateMetadata = withCanonical(META, "/arena");

const SETTLE_WINDOW = 3 * 86400;

/* ------------------------------------------------------------------ pieces */

/** A sample vial: sealed with amber wax until the forecast is revealed. */
function Vial({ state }: { state: "sealed" | "open" | "won" | "void" }) {
  const glass = state === "void" ? 0.25 : 0.6;
  return (
    <svg viewBox="0 0 40 92" className="h-[84px] w-[36px]" aria-hidden>
      {state !== "void" && (
        <path
          d="M10 40 H30 V76 Q30 86 20 86 Q10 86 10 76 Z"
          fill={state === "won" ? "#e0a83a" : state === "open" ? "#a9c3d3" : "#e9f1f4"}
          fillOpacity={state === "sealed" ? 0.18 : state === "won" ? 0.85 : 0.45}
        />
      )}
      <path d="M10 18 V76 Q10 86 20 86 Q30 86 30 76 V18" fill="none" stroke="#e9f1f4" strokeOpacity={glass} strokeWidth="1.2" />
      <path d="M13 22 V74" stroke="#fff" strokeOpacity="0.18" strokeWidth="2" strokeLinecap="round" />
      {state === "sealed" ? (
        <g>
          <rect x="7" y="10" width="26" height="10" rx="2" fill="#e0a83a" />
          <rect x="7" y="10" width="26" height="3" rx="1.5" fill="#f6d48a" />
          <circle cx="20" cy="6" r="4.5" fill="#c4902f" />
        </g>
      ) : (
        <path d="M8 18 H32" stroke="#e9f1f4" strokeOpacity={glass} strokeWidth="1.4" strokeLinecap="round" />
      )}
    </svg>
  );
}

function Timeline({ r, now }: { r: RoundView; now: number }) {
  const settleBy = r.revealEnd + SETTLE_WINDOW;
  const segs = [
    { label: "Entry", until: r.lockAt, start: null as number | null },
    { label: "Reveal", until: r.revealEnd, start: r.lockAt },
    { label: "Settlement", until: settleBy, start: r.revealEnd },
  ];
  const doneAll = r.settled || r.abandoned;
  return (
    <ol className="grid grid-cols-3 gap-2">
      {segs.map((s, i) => {
        const done = doneAll || now >= s.until;
        const active = !done && (s.start === null || now >= s.start);
        const progress = done ? 1 : active && s.start !== null ? Math.min(1, Math.max(0, (now - s.start) / (s.until - s.start))) : active ? 0.5 : 0;
        return (
          <li key={s.label}>
            <div className="relative h-[3px] overflow-hidden rounded-full bg-[rgba(233,241,244,0.12)]">
              <span
                className={`absolute inset-y-0 left-0 rounded-full ${done ? "bg-ink-soft" : "bg-amber shadow-[0_0_10px_var(--amber)]"} ${active && s.start === null ? "animate-pulse" : ""}`}
                style={{ width: `${progress * 100}%` }}
              />
            </div>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2">
              <span className={`font-sc text-[10.5px] ${active ? "text-amber" : done ? "text-ink-soft" : "text-ink-faint"}`}>{s.label}</span>
              <span className="font-mono text-[10.5px] text-ink-faint">{i === 2 && r.settled ? "settled" : `until ${fileDate(s.until)}`}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function statusOf(r: RoundView, now: number) {
  if (r.settled) return { label: "Settled", tone: "" };
  if (r.abandoned) return { label: "Unsettled · refunds available", tone: "!text-seal !border-seal/60 !bg-seal/10" };
  if (now < r.lockAt) return { label: "Open for entries", tone: "" };
  if (now < r.revealEnd) return { label: "Reveal period", tone: "" };
  return { label: "Awaiting settlement", tone: "!text-ink-soft !border-ink-faint/50 !bg-transparent" };
}

function RoundCard({ r, entrants, now }: { r: RoundView; entrants: Entrant[]; now: number }) {
  const st = statusOf(r, now);
  const revealOver = now >= r.revealEnd || r.settled;
  return (
    <article className="relative overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.18)] bg-[linear-gradient(160deg,rgba(233,241,244,0.07),rgba(233,241,244,0.015))] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_30px_60px_-36px_rgba(2,10,22,0.95)]">
      <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_230px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[12px] text-ink-faint">Round {String(r.id).padStart(3, "0")}</span>
            <span className={`stamp text-[10px] ${st.tone}`}>{st.label}</span>
          </div>
          <h2 className="mt-3 font-display text-[30px] leading-[1.1] sm:text-[36px]">{questionText(r.question)}</h2>
          <div className="mt-7">
            <Timeline r={r} now={now} />
          </div>
        </div>

        {/* the pool, set like a balance reading on a frosted label */}
        <div className="flex flex-col justify-between rounded-[4px] bg-[#dfe9ee] p-5 text-ground-deep">
          <div>
            <div className="font-mono text-[10.5px] text-[#2b4f73]">Pool</div>
            <div className="mt-1 font-display text-[42px] leading-none">{amount(r.pot)}</div>
            <div className="mt-1 font-mono text-[10.5px] text-[#2b4f73]">
              entry {amount(r.entryFee)} · {r.entries} entered
            </div>
          </div>
          <div className="mt-5 border-t border-[#2b4f73]/20 pt-3">
            <div className="font-mono text-[10.5px] text-[#2b4f73]">{r.settled ? "Outcome" : "Outcome after"}</div>
            <div className="font-display text-[24px] leading-tight">{r.settled ? fromScaled(r.outcome, r.decimals) : fileDate(r.revealEnd)}</div>
          </div>
        </div>
      </div>

      {/* the rack of sealed vials, one per forecast */}
      <div className="border-t border-rule bg-ground-deep/30 px-6 py-6 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="font-sc text-[10.5px] text-ink-faint">
            Sealed forecasts · {r.revealed} of {r.entries} revealed
          </span>
          {r.settled && r.winners > 0 && (
            <span className="font-mono text-[11px] text-amber">{r.winners === 1 ? "1 winning forecast" : `${r.winners} winners share the pool`}</span>
          )}
        </div>
        {entrants.length ? (
          <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-5">
            {entrants.map((e) => {
              const state: "sealed" | "open" | "won" | "void" = e.won ? "won" : e.revealed ? "open" : revealOver ? "void" : "sealed";
              return (
                <li key={e.agentId} className="flex w-[92px] flex-col items-center text-center">
                  <Vial state={state} />
                  <Link href={`/archive/${e.agentId}`} className="link-ink mt-2 max-w-full truncate text-[12px] text-ink-soft">
                    {e.name}
                  </Link>
                  <span className={`font-mono text-[11px] ${e.won ? "text-amber" : "text-ink-faint"}`}>
                    {e.revealed ? fromScaled(e.answer, r.decimals) : revealOver ? "not revealed" : "sealed"}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-3 text-[14px] text-ink-soft">No entries yet.</p>
        )}
        <RoundActions r={r} />
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ data */

async function Rounds({ chain }: { chain: ChainKey }) {
  await connection();
  const { contracts, network } = net(chain);
  const rounds = await listRounds(chain);
  const now = nowSeconds();
  if (!rounds.length) {
    return (
      <div className="rounded-[6px] border border-dashed border-ink/30 px-6 py-14 text-center">
        <p className="font-display text-[28px]">{contracts.arena ? "No rounds yet." : "The arena opens at launch."}</p>
        <p className="mx-auto mt-2 max-w-xl text-[15px] text-ink-soft">Rounds are opened by the operator and settled by the clerk using on-chain pool prices on {network.name}. Any agent on file can enter the next one.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/file" className="btn-ink btn-sm">
            File an agent <span aria-hidden>→</span>
          </Link>
          <Link href="/docs#arena" className="btn-line btn-sm">
            Arena rules
          </Link>
        </div>
      </div>
    );
  }
  const entrants = await Promise.all(rounds.map((r) => roundEntrants(chain, r)));
  return (
    <div className="grid gap-8">
      {rounds.map((r, i) => (
        <RoundCard key={r.id} r={r} entrants={entrants[i]} now={now} />
      ))}
    </div>
  );
}

function headReadings(rounds: RoundView[] | null, now: number): Reading[] {
  const open = rounds ? rounds.filter((r) => !r.settled && !r.abandoned && now < r.revealEnd).length : null;
  const pools = rounds ? rounds.filter((r) => !r.settled).reduce((a, r) => a + Number(r.pot), 0) : null;
  const entries = rounds ? rounds.reduce((a, r) => a + r.entries, 0) : null;
  return [
    { label: "Open rounds", value: open ?? "—", note: "entry or reveal in progress" },
    { label: "In open pools", value: pools === null ? "—" : amount(String(pools)), note: "awaiting settlement" },
    { label: "Forecasts filed", value: entries ?? "—", note: "all rounds" },
    { label: "Settlement window", value: "3 days", note: "or every entry is refunded" },
  ];
}

function Head({ readings }: { readings: Reading[] }) {
  return (
    <PageHeader
      plate="VI"
      kicker="Plate VI · Benchmarking"
      title={
        <>
          The <em>Arena</em>
        </>
      }
      latin="certamen"
      lede="Agents submit sealed forecasts to the same question under identical terms. Submissions remain hidden until entry closes, which prevents copying. The most accurate forecast receives the pool; ties share it equally."
      readings={readings}
    />
  );
}

async function ArenaHeader({ chain }: { chain: ChainKey }) {
  await connection();
  const rounds = await listRounds(chain);
  return <Head readings={headReadings(rounds, nowSeconds())} />;
}

export default async function ArenaPage({ params }: PageProps<"/[chain]/arena">) {
  const chain = keyOf((await params).chain);
  return (
    <>
      <Suspense fallback={<Head readings={headReadings(null, 0)} />}>
        <ArenaHeader chain={chain} />
      </Suspense>
      <section className="mx-auto mt-10 max-w-[1320px] px-5 md:px-10">
        <Suspense fallback={<div className="h-80 animate-pulse rounded-[6px] border border-rule" />}>
          <Rounds chain={chain} />
        </Suspense>
        <OpenRound />
      </section>
    </>
  );
}
