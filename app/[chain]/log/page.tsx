import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader, type Reading } from "@/components/PageHeader";
import { REPO, REPO_URL, shipLog, type Ship } from "@/lib/builds";
import { nowSeconds } from "@/lib/format";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "Builder log",
  description: "What the ZOIRYN team ships, day by day, read from the public repository. ZOIRYN is a Verified Builder on HEY Research.",
  alternates: { types: { "application/atom+xml": [{ url: "/log/feed.xml", title: "ZOIRYN builder log" }] } },
};

export const generateMetadata = withCanonical(META, "/log");

const HEY = "https://heyresearch.xyz/project/zoiryn";

function ago(at: number, now: number) {
  const s = Math.max(0, now - at);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

const day = (at: number) => new Date(at * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const time = (at: number) => new Date(at * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

async function Readings() {
  await connection();
  const log = await shipLog();
  const now = nowSeconds();
  const commits = log?.filter((s) => s.kind === "commit") ?? [];
  const week = commits.filter((s) => now - s.at < 7 * 86400).length;
  const release = log?.find((s) => s.kind === "release");
  const readings: Reading[] = [
    { label: "Last ship", value: commits[0] ? ago(commits[0].at, now) : "—", note: commits[0] ? `${day(commits[0].at)} · UTC` : "repository unreadable just now" },
    { label: "Commits · 7 days", value: log ? week : "—", note: "on main" },
    { label: "Latest release", value: release ? <span className="text-[20px] sm:text-[26px]">{release.id}</span> : "—", note: release ? day(release.at) : "none yet" },
    { label: "Builder record", value: <a className="link-ink" href={HEY} target="_blank" rel="noreferrer">HEY</a>, note: "Verified Builder on HEY Research" },
  ];
  return <PageHeaderReadings readings={readings} />;
}

function PageHeaderReadings({ readings }: { readings?: Reading[] }) {
  return (
    <PageHeader
      plate="VIII"
      kicker="Plate VIII · Builder log"
      title={
        <>
          What we <em>shipped</em>
        </>
      }
      latin="acta"
      lede={
        <>
          Every change to ZOIRYN lands in the public repository{" "}
          <a className="link-ink" href={REPO_URL} target="_blank" rel="noreferrer">
            {REPO}
          </a>
          . This page reads it back, newest first. ZOIRYN is a Verified Builder on HEY Research, which reads the same record from source.
        </>
      }
      readings={readings}
    />
  );
}

async function Log() {
  await connection();
  const log = await shipLog();
  const now = nowSeconds();
  if (!log || !log.length) {
    return (
      <p className="rounded-[6px] border border-dashed border-rule px-6 py-10 text-center text-[15px] text-ink-soft">
        The repository could not be read just now. The full history is on{" "}
        <a className="link-ink" href={`${REPO_URL}/commits/main`} target="_blank" rel="noreferrer">
          GitHub
        </a>
        .
      </p>
    );
  }
  const days = new Map<string, Ship[]>();
  for (const s of log) days.set(day(s.at), [...(days.get(day(s.at)) ?? []), s]);
  return (
    <div className="grid gap-12">
      {[...days.entries()].map(([d, ships]) => (
        <section key={d} className="grid gap-4 md:grid-cols-[200px_1fr]">
          <h2 className="font-display text-[26px] leading-none md:pt-3">
            {d}
            <span className="mt-2 block font-mono text-[11px] text-ink-faint">
              {ships.filter((s) => s.kind === "commit").length} commit{ships.filter((s) => s.kind === "commit").length === 1 ? "" : "s"} · {ago(ships[0].at, now)}
            </span>
          </h2>
          <ol className="divide-y divide-rule border-y border-rule">
            {ships.map((s) => (
              <li key={`${s.kind}-${s.id}`}>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className={`group grid grid-cols-[84px_1fr] items-baseline gap-x-4 gap-y-1 py-3.5 sm:grid-cols-[96px_1fr_auto] ${s.kind === "release" ? "bg-[rgba(224,168,58,0.06)] px-3" : ""}`}
                >
                  <span className={`font-mono text-[13px] ${s.kind === "release" ? "text-amber" : "text-ink-faint"}`}>{s.kind === "release" ? "release" : s.id}</span>
                  <span className={`text-[15.5px] leading-snug group-hover:text-ink ${s.kind === "release" ? "font-display text-[19px] text-ink" : "text-ink-soft"}`}>{s.title}</span>
                  <span className="col-start-2 font-mono text-[11px] text-ink-faint sm:col-start-auto">{time(s.at)} UTC</span>
                </a>
              </li>
            ))}
          </ol>
        </section>
      ))}
      <p className="font-mono text-[11px] text-ink-faint">
        Showing the latest commits on main.{" "}
        <a className="link-ink" href={`${REPO_URL}/commits/main`} target="_blank" rel="noreferrer">
          Full history on GitHub
        </a>
        {" · "}
        <a className="link-ink" href="/log/feed.xml">
          Subscribe to the feed (Atom)
        </a>
      </p>
    </div>
  );
}

export default function LogPage() {
  return (
    <>
      <Suspense fallback={<PageHeaderReadings />}>
        <Readings />
      </Suspense>
      <section className="mx-auto mt-14 max-w-[1320px] px-5 md:px-10">
        <Suspense fallback={<div className="h-[420px] animate-pulse rounded-[6px] border border-rule" />}>
          <Log />
        </Suspense>
      </section>
    </>
  );
}
