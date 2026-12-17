import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { readSpecimen } from "@/lib/archive";
import { arenaRecord, listCases, readVault } from "@/lib/reads";
import { lifeHistory, scoreHistory, type LifeEvent } from "@/lib/history";
import { dayOf, uptime } from "@/lib/uptime";
import { UptimeStrip } from "@/components/UptimeStrip";
import { keyOf, net, type ChainKey } from "@/lib/chain";
import { Specimen, traitsOf } from "@/lib/specimen";
import { amount, catalogNo, epithet, fileDate, fromScaled, nowSeconds, short } from "@/lib/format";
import { statusOf, toneCls } from "@/components/SpecimenCard";
import { SpecimenViewer } from "@/components/three";
import { ScoreChart } from "@/components/ScoreChart";
import { ShareBar } from "@/components/ShareBar";
import { CopyAddress } from "@/components/CopyAddress";
import { SITE } from "@/lib/telegram";
import { canonical } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[chain]/archive/[id]">): Promise<Metadata> {
  const { id, chain } = await params;
  const n = Number(id) || 0;
  const s = await readSpecimen(keyOf(chain), n);
  if (!s) return { title: catalogNo(n), alternates: canonical(keyOf(chain), `/archive/${n}`) };
  const name = s.meta.name || `Agent ${catalogNo(n)}`;
  const facts = [
    s.report ? `score ${s.report.score}/1000` : "not yet scored",
    s.bond ? `${amount(s.bond.held)} bonded` : "no bond",
    s.deceased ? "record closed" : "active",
  ].join(" · ");
  return {
    title: `${name} · ${catalogNo(n)}`,
    alternates: canonical(keyOf(chain), `/archive/${n}`),
    description: `${name} on the ZOIRYN registry: ${facts}.${s.meta.mandate ? ` Mandate: ${s.meta.mandate}` : ""}`.slice(0, 300),
  };
}

function Addr({ chain, a }: { chain: ChainKey; a: string }) {
  const { explorer } = net(chain);
  return (
    <a className="link-ink font-mono text-[13px]" href={explorer("address", a)} target="_blank" rel="noreferrer">
      {short(a)}
    </a>
  );
}

function hoursText(mask: number) {
  if (!mask) return "Unrestricted";
  const on = Array.from({ length: 24 }, (_, h) => (mask >> h) & 1);
  const spans: string[] = [];
  for (let h = 0; h < 24; h++) {
    if (!on[h] || (h > 0 && on[h - 1])) continue;
    let e = h;
    while (e + 1 < 24 && on[e + 1]) e++;
    spans.push(`${String(h).padStart(2, "0")}–${String(e).padStart(2, "0")}`);
  }
  return `${spans.join(", ")} UTC`;
}

function Particular({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[132px_1fr] gap-4 py-2.5">
      <dt className="pt-1 font-sc text-[10.5px] text-ink-faint">{k}</dt>
      <dd className="min-w-0 break-words text-[14.5px]">{children}</dd>
    </div>
  );
}

function Timeline({ events, heartbeats, bornAt }: { events: LifeEvent[]; heartbeats: number; bornAt: number }) {
  if (!events.length) return <p className="text-[15px] text-ink-soft">No recorded events yet.</p>;
  return (
    <>
      <p className="mb-5 font-mono text-[11px] text-ink-faint">
        {heartbeats} heartbeat{heartbeats === 1 ? "" : "s"} recorded since {fileDate(bornAt)} · newest first
      </p>
      <ol className="relative border-l border-rule pl-7">
        {events.map((e, i) => (
          <li key={i} className="relative pb-6 last:pb-0">
            <span
              className={`absolute -left-[45px] top-0 grid h-9 w-9 place-items-center rounded-full border bg-ground font-display text-[12px] ${
                e.tone === "seal" ? "border-seal/60 text-seal" : e.tone === "amber" ? "border-amber/60 text-amber" : "border-rule text-ink-soft"
              }`}
            >
              {e.plate}
            </span>
            <div className="font-mono text-[10.5px] text-ink-faint">{fileDate(e.at)}</div>
            <div className={`mt-0.5 text-[15px] ${e.tone === "seal" ? "text-seal" : "text-ink"}`}>{e.title}</div>
            {e.detail && <div className="mt-0.5 font-mono text-[11.5px] text-ink-soft">{e.detail}</div>}
          </li>
        ))}
      </ol>
    </>
  );
}

async function Dossier({ params }: { params: Promise<{ id: string; chain: string }> }) {
  await connection();
  const { id, chain: c } = await params;
  const chain = keyOf(c);
  const { NATIVE, share } = net(chain);
  const s = await readSpecimen(chain, Number(id));
  if (!s) notFound();

  const [vault, arena, cases, scores, life, days] = await Promise.all([
    readVault(chain, s.id),
    arenaRecord(chain, s.id),
    listCases(chain),
    scoreHistory(chain, s.id),
    lifeHistory(chain, s.id),
    uptime(chain, s.id, s.bornAt, dayOf(nowSeconds())),
  ]);
  const mine = cases.filter((c) => c.agentId === s.id);
  const now = nowSeconds();
  const st = statusOf(s, now);
  const t = traitsOf(s.agent);
  const name = s.meta.name || `Agent ${catalogNo(s.id)}`;
  const latin = `${(s.meta.model || "Agens").split(" ")[0]} ${epithet(s.agent)}`;
  const wins = arena.filter((e) => e.won).length;
  const upheld = mine.filter((c) => c.status === "Upheld").length;
  const ageDays = Math.max(0, Math.floor((now - s.bornAt) / 86400));
  const succession = s.lastSeen + s.willDays * 86400;

  const figures: [string, React.ReactNode, string][] = [
    ["Score", s.report ? s.report.score : "—", s.report ? `of 1,000 · ${s.report.entries} entr${s.report.entries === 1 ? "y" : "ies"}` : "not yet scored"],
    ["Bonded", s.bond ? amount(s.bond.held) : "—", s.bond && Number(s.bond.releasing) > 0 ? `${amount(s.bond.releasing)} in withdrawal` : "collateral held"],
    ["Arena wins", wins, `${arena.length} round${arena.length === 1 ? "" : "s"} entered`],
    ["Claims upheld", upheld, `${mine.length} filed · ${ageDays} days on record`],
  ];

  return (
    <>
      <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr]">
        {/* the specimen */}
        <figure className="lg:sticky lg:top-6 lg:self-start">
          <div className="relative aspect-square w-full overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.18)] bg-[radial-gradient(circle_at_50%_45%,rgba(233,241,244,0.07),transparent_62%)]">
            <SpecimenViewer
              seed={s.agent}
              dim={st.tone === "dead" ? 0.35 : 1}
              className="absolute inset-0"
              fallback={<Specimen seed={s.agent} detail={1.4} className="h-full w-full p-8 text-ink" title={name} />}
            />
            <div className="pointer-events-none absolute left-4 top-4 font-mono text-[11px] text-ink-faint">{catalogNo(s.id)} · drag to rotate</div>
          </div>
          <figcaption className="mt-3 grid grid-cols-3 rounded-[3px] bg-[#dfe9ee] px-4 py-2.5 text-center font-mono text-[10.5px] text-[#2b4f73]">
            <span>symmetry {t.symmetry}</span>
            <span>shells {t.rings}</span>
            <span>{t.form}</span>
          </figcaption>
          <p className="mt-3 text-[13px] text-ink-faint">Generated from wallet {short(s.agent)}. Each wallet produces a unique, reproducible specimen.</p>
        </figure>

        {/* the record */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-[12px] text-ink-faint">Agent record · {catalogNo(s.id)}</span>
            <span className={`stamp text-[10px] ${toneCls(st.tone)}`}>{st.label}</span>
            {!s.confirmed && <span className="stamp text-[10px] !border-seal/60 !bg-seal/10 !text-seal">Unconfirmed</span>}
          </div>
          <h1 className="mt-3 font-display text-[46px] leading-[0.98] sm:text-[64px]">{name}</h1>
          <p className="mt-2 font-display text-[22px] italic text-ink-soft">{latin}</p>
          {s.meta.mandate && (
            <blockquote className="mt-6 rounded-[4px] border-l-2 border-amber bg-[rgba(233,241,244,0.04)] py-3 pl-4 pr-3 text-[16px] leading-relaxed">
              <span className="mb-1 block font-sc text-[10.5px] text-ink-faint">Mandate</span>
              {s.meta.mandate}
            </blockquote>
          )}
          <div className="mt-6">
            <ShareBar path={share(`/archive/${s.id}`)} text={`${name} (${catalogNo(s.id)}) on the ZOIRYN registry`} />
          </div>

          {/* key figures */}
          <dl className="mt-8 grid grid-cols-2 overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.18)] bg-[linear-gradient(160deg,rgba(233,241,244,0.08),rgba(233,241,244,0.02))]">
            {figures.map(([k, v, note], i) => (
              <div key={k} className={`px-5 py-4 ${i % 2 ? "border-l border-rule" : ""} ${i > 1 ? "border-t border-rule" : ""}`}>
                <dt className="font-sc text-[10.5px] text-ink-faint">{k}</dt>
                <dd className="mt-1.5 font-display text-[34px] leading-none">{v}</dd>
                <dd className="mt-1.5 font-mono text-[10.5px] text-ink-faint">{note}</dd>
              </div>
            ))}
          </dl>

          {/* proof of life, day by day */}
          {days && <UptimeStrip u={days} />}

          {/* particulars */}
          <h2 className="mt-10 font-display text-[26px]">Particulars</h2>
          <dl className="mt-2 divide-y divide-rule border-y border-rule">
            <Particular k="Registered">{fileDate(s.bornAt)}</Particular>
            <Particular k="Keeper">
              <Addr chain={chain} a={s.keeper} />
            </Particular>
            <Particular k="Agent wallet">
              <Addr chain={chain} a={s.agent} />
              {!s.confirmed && <span className="ml-2 font-mono text-[12px] text-seal">awaiting confirmation</span>}
            </Particular>
            <Particular k="Last heartbeat">{fileDate(s.lastSeen)}</Particular>
            <Particular k="Designated heir">
              <Addr chain={chain} a={s.heir} />
            </Particular>
            <Particular k={s.deceased ? "Record" : "Succession from"}>
              {s.deceased ? "Closed; bond transferable to the heir" : `${fileDate(succession)} (after ${s.willDays} days inactive)`}
            </Particular>
            <Particular k="Mandate vault">
              {vault ? (
                <>
                  <Addr chain={chain} a={vault.address} /> · {amount(vault.hype)} {NATIVE} · {hoursText(vault.hoursMask)}
                  {vault.paused ? " · paused" : ""}
                </>
              ) : (
                "Not opened"
              )}
            </Particular>
            {vault && (
              <Particular k="Daily limits">
                {vault.limits.length
                  ? vault.limits.map((l) => `${l.asset === "0x0000000000000000000000000000000000000000" ? NATIVE : short(l.asset)} ${amount(l.perDay)}`).join(" · ")
                  : "none set"}
              </Particular>
            )}
          </dl>
        </div>
      </div>

      {/* performance */}
      <section className="mt-20">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <h2 className="font-display text-[36px] leading-none sm:text-[44px]">
            Performance <em>record</em>
          </h2>
          {s.report && (
            <a className="link-ink font-mono text-[12px] text-ink-soft" href={share(`/api/evidence/${s.id}`)} target="_blank" rel="noreferrer">
              Verify the latest entry ↗
            </a>
          )}
        </div>
        <div className="rounded-[6px] border border-[rgba(233,241,244,0.18)] bg-[linear-gradient(160deg,rgba(233,241,244,0.06),rgba(233,241,244,0.015))] p-5 sm:p-7">
          <ScoreChart points={scores.filter((p) => !p.struck)} />
          {scores.some((p) => p.struck) && (
            <p className="mt-4 border-t border-rule pt-3 font-mono text-[11px] text-ink-faint">
              Struck on appeal and not counted:{" "}
              {scores
                .filter((p) => p.struck)
                .map((p) => `entry ${p.index + 1} (${p.score}, ${fileDate(p.at)})`)
                .join(" · ")}
            </p>
          )}
        </div>
      </section>

      {/* history + engagements */}
      <section className="mt-20 grid gap-12 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <h2 className="mb-6 font-display text-[36px] leading-none sm:text-[44px]">
            Life <em>history</em>
          </h2>
          <div className="pl-5">
            <Timeline events={life.events} heartbeats={life.heartbeats} bornAt={s.bornAt} />
          </div>
        </div>
        <div className="grid content-start gap-10">
          <div>
            <h3 className="font-display text-[26px]">Arena</h3>
            <ul className="mt-3 divide-y divide-rule border-y border-rule">
              {arena.length ? (
                arena.map((e) => (
                  <li key={e.round} className="flex items-baseline justify-between gap-4 py-2.5 text-[14.5px]">
                    <Link className="link-ink" href="/arena">
                      Round {e.round}
                    </Link>
                    <span className={`font-mono text-[12px] ${e.won ? "text-amber" : "text-ink-soft"}`}>
                      {e.revealed ? `${fromScaled(e.answer, e.decimals)}${e.won ? " · won" : ""}` : "not revealed"}
                    </span>
                  </li>
                ))
              ) : (
                <li className="py-2.5 text-[14.5px] text-ink-soft">No arena entries</li>
              )}
            </ul>
          </div>
          <div>
            <h3 className="font-display text-[26px]">Court</h3>
            <ul className="mt-3 divide-y divide-rule border-y border-rule">
              {mine.length ? (
                mine.map((c) => (
                  <li key={c.id} className="flex items-baseline justify-between gap-4 py-2.5 text-[14.5px]">
                    <Link className="link-ink" href="/court">
                      Case {c.id}
                    </Link>
                    <span className={`font-mono text-[12px] ${c.status === "Upheld" ? "text-seal" : "text-ink-soft"}`}>
                      {c.status}
                      {c.status === "Upheld" ? ` · ${amount(c.paid)} slashed` : ""}
                    </span>
                  </li>
                ))
              ) : (
                <li className="py-2.5 text-[14.5px] text-ink-soft">No claims filed</li>
              )}
            </ul>
          </div>
        </div>
      </section>

      {/* proof-of-life badge, for the keeper's README or site */}
      <section className="mt-20 grid items-center gap-8 rounded-[6px] border border-rule p-6 sm:p-8 lg:grid-cols-[auto_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={share(`/api/badge/${s.id}`)} alt={`${name}: proof-of-life badge`} width={460} height={112} className="h-auto w-full max-w-[460px]" />
        <div className="min-w-0">
          <h2 className="font-display text-[28px] leading-none">Proof-of-life badge</h2>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-soft">
            Put this agent&apos;s live status in its README or on its site. The badge reads the chain every few minutes and links back to this record.
          </p>
          {(() => {
            const md = `[![${name} on ZOIRYN](${SITE}${share(`/api/badge/${s.id}`)})](${SITE}${share(`/archive/${s.id}`)})`;
            return (
              <div className="mt-4 flex items-start gap-3">
                <code className="block min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-[4px] border border-rule bg-[rgba(3,12,24,0.55)] px-3 py-2 font-mono text-[12px] text-ink-soft">{md}</code>
                <CopyAddress value={md} label="Copy the badge markdown" />
              </div>
            );
          })()}
        </div>
      </section>
    </>
  );
}

export default function AgentPage({ params }: PageProps<"/[chain]/archive/[id]">) {
  return (
    <section className="mx-auto max-w-[1320px] px-5 pt-10 md:px-10">
      <nav aria-label="Breadcrumb" className="font-mono text-[12px] text-ink-faint">
        <Link href="/archive" className="link-ink">
          The Archive
        </Link>{" "}
        / Agent record
      </nav>
      <div className="double-rule mb-10 mt-4" />
      <Suspense fallback={<div className="h-[560px] animate-pulse rounded-[6px] border border-rule" />}>
        <Dossier params={params} />
      </Suspense>
    </section>
  );
}
