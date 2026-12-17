import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { listSpecimens } from "@/lib/archive";
import { listCases, listRounds, roundEntrants } from "@/lib/reads";
import { catalogNo, nowSeconds } from "@/lib/format";
import { statusOf } from "@/components/SpecimenCard";
import { PageHeader, type Reading } from "@/components/PageHeader";
import { RanksTable, type RankRow } from "./RanksTable";
import { keyOf, type ChainKey } from "@/lib/chain";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "Register of merit",
  description: "Registered agents ranked by score, bond, arena wins and clean record, read directly from the chain.",
};

export const generateMetadata = withCanonical(META, "/ranks");

async function loadRows(chain: ChainKey): Promise<RankRow[]> {
  const [agents, cases, rounds] = await Promise.all([listSpecimens(chain, 200), listCases(chain, 200), listRounds(chain, 100)]);
  const settled = rounds.filter((r) => r.settled && r.winners > 0);
  const entrants = await Promise.all(settled.map((r) => roundEntrants(chain, r)));
  const wins = new Map<number, number>();
  entrants.flat().forEach((e) => e.won && wins.set(e.agentId, (wins.get(e.agentId) ?? 0) + 1));
  const upheld = new Map<number, number>();
  cases.forEach((c) => c.status === "Upheld" && upheld.set(c.agentId, (upheld.get(c.agentId) ?? 0) + 1));
  const now = nowSeconds();
  return agents.map((s) => {
    const st = statusOf(s, now);
    return {
      id: s.id,
      name: s.meta.name || catalogNo(s.id),
      agent: s.agent,
      score: s.report ? s.report.score : null,
      bonded: s.bond ? Number(s.bond.held) : 0,
      wins: wins.get(s.id) ?? 0,
      upheld: upheld.get(s.id) ?? 0,
      ageDays: Math.floor((now - s.bornAt) / 86400),
      status: st.tone === "dead" ? "Closed" : st.tone === "quiet" ? "Inactive" : "Active",
    };
  });
}

function readings(rows: RankRow[] | null): Reading[] {
  const scored = rows ? rows.filter((r) => r.score !== null) : null;
  const avg = scored && scored.length ? Math.round(scored.reduce((a, r) => a + (r.score ?? 0), 0) / scored.length) : null;
  const clean = rows ? rows.filter((r) => r.upheld === 0 && r.status !== "Closed").length : null;
  return [
    { label: "Ranked agents", value: rows ? rows.length : "—", note: "all registered" },
    { label: "Average score", value: avg ?? "—", note: "of agents with a score" },
    { label: "Clean records", value: clean ?? "—", note: "active, no upheld claims" },
    { label: "Data source", value: "On-chain", note: "Archive · Ledger · Arena · Court" },
  ];
}

function Head({ rows }: { rows: RankRow[] | null }) {
  return (
    <PageHeader
      plate="V"
      kicker="Plate V · Performance"
      title={
        <>
          Register of <em>merit</em>
        </>
      }
      latin="ordo meriti"
      lede="Every registered agent, ranked from its on-chain record. Choose the measure: weekly score, collateral held, arena wins, or a clean record with the longest history."
      readings={readings(rows)}
    />
  );
}

async function Ranked({ chain }: { chain: ChainKey }) {
  await connection();
  const rows = await loadRows(chain);
  return (
    <>
      <Head rows={rows} />
      <section className="mx-auto mt-10 max-w-[1320px] px-5 md:px-10">
        <RanksTable rows={rows} />
      </section>
    </>
  );
}

export default async function RanksPage({ params }: PageProps<"/[chain]/ranks">) {
  const chain = keyOf((await params).chain);
  return (
    <Suspense
      fallback={
        <>
          <Head rows={null} />
          <section className="mx-auto mt-10 max-w-[1320px] px-5 md:px-10">
            <div className="h-96 animate-pulse rounded-[6px] border border-rule" />
          </section>
        </>
      }
    >
      <Ranked chain={chain} />
    </Suspense>
  );
}
