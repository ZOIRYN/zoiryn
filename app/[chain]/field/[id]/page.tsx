import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { CopyAddress } from "@/components/CopyAddress";
import { keyOf, net, type ChainKey } from "@/lib/chain";
import { ERC8004 } from "@/lib/erc8004";
import { fieldAgent, fieldReadable, fieldSeed, fileSource, type FieldAgent } from "@/lib/field";
import { Specimen } from "@/lib/specimen";
import { catalogNo } from "@/lib/format";
import { probeEndpoint } from "@/lib/probe";
import { canonical } from "@/lib/seo";

type Props = { params: Promise<{ chain: string; id: string }> };

const idOf = (raw: string) => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : null;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id, chain } = await params;
  const n = idOf(id);
  const a = n ? await fieldAgent(keyOf(chain), n).catch(() => null) : null;
  const name = a?.file?.name;
  return {
    title: name ? `${name} · ERC-8004 agent #${n}` : `ERC-8004 agent #${id}`,
    alternates: canonical(keyOf(chain), `/field/${n ?? id}`),
    description: `${name ? `${name}, ` : ""}ERC-8004 agent #${id}: its registration file, wallets and services, read live from the identity registry, and its standing on ZOIRYN.`,
  };
}

function hostOf(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" || u.protocol === "http:" ? u.host + (u.pathname === "/" ? "" : u.pathname) : endpoint;
  } catch {
    return endpoint;
  }
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[160px_1fr] sm:gap-4">
      <dt className="font-sc text-[11px] text-ink-faint">{k}</dt>
      <dd className="min-w-0 break-words text-[15px]">{children}</dd>
    </div>
  );
}

function Addr({ a, href }: { a: string; href: string }) {
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-2">
      <a className="link-ink break-all font-mono text-[13px]" href={href} target="_blank" rel="noreferrer">
        {a}
      </a>
      <CopyAddress value={a} label="Copy address" />
    </span>
  );
}

function Agent({ chain, a }: { chain: ChainKey; a: FieldAgent }) {
  const { explorer, network } = net(chain);
  const registry = ERC8004.identity[chain]!;
  const name = a.file?.name || `ERC-8004 agent ${a.id}`;
  const uriShown = a.uri.startsWith("data:") ? "Inline (data: URI)" : a.uri || "None set";
  const uriLink = /^https:\/\//.test(a.uri) ? a.uri : a.uri.startsWith("ipfs://") ? `https://ipfs.io/ipfs/${a.uri.slice(7)}` : null;
  return (
    <>
      <header className="relative mx-auto max-w-[1320px] px-5 pt-10 md:px-10 md:pt-14">
        <p className="font-sc text-[12px] text-amber">
          <Link className="link-ink" href="/field">
            The field
          </Link>{" "}
          · ERC-8004 #{a.id.toLocaleString("en-US")}
        </p>
        <div className="mt-6 grid gap-10 lg:grid-cols-[1.25fr_1fr] lg:items-start">
          <div className="min-w-0">
            <h1 className="break-words font-display text-[42px] leading-[1.02] sm:text-[60px]">{name}</h1>
            <p className="mt-2 font-mono text-[13px] text-ink-faint">registration file · {fileSource(a.uri)}</p>
            <p className="mt-6 max-w-2xl whitespace-pre-line text-[17px] leading-relaxed text-ink-soft">
              {a.file?.description || (a.file ? "Its registration file has no description." : "Its registration file could not be read just now.")}
            </p>
          </div>
          <figure className="mx-auto w-full max-w-[360px] overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.18)]">
            <div className="aspect-square p-6">
              <Specimen seed={fieldSeed(a)} detail={1} className={`h-full w-full ${a.zoiryn ? "text-ink" : "text-ink/60"}`} title={name} />
            </div>
            <figcaption className="bg-[#dfe9ee] px-5 py-3 text-center font-mono text-[11px] text-[#2b4f73]">
              {a.zoiryn ? `on file at ZOIRYN as ${catalogNo(a.zoiryn)}` : "drawn from its wallet and number · not yet on file"}
            </figcaption>
          </figure>
        </div>
      </header>

      <section className="mx-auto mt-12 grid max-w-[1320px] gap-10 px-5 md:px-10 lg:grid-cols-[1.25fr_1fr]">
        <div className="min-w-0">
          <h2 className="font-display text-[28px]">In the registry</h2>
          <dl className="mt-3 divide-y divide-rule border-y border-rule">
            <Row k="Agent number">
              <span className="font-mono">#{a.id}</span> on {network.name}
            </Row>
            <Row k="Owner">
              <Addr a={a.owner} href={explorer("address", a.owner)} />
            </Row>
            <Row k="Agent wallet">
              <Addr a={a.wallet} href={explorer("address", a.wallet)} />
              {a.wallet === a.owner && <span className="ml-2 text-[13px] text-ink-faint">(the owner; no separate agent wallet set)</span>}
            </Row>
            <Row k="Registration file">
              {uriLink ? (
                <a className="link-ink font-mono text-[13px]" href={uriLink} target="_blank" rel="noreferrer nofollow">
                  {uriShown}
                </a>
              ) : (
                <span className="font-mono text-[13px]">{uriShown}</span>
              )}
            </Row>
            {a.file?.active !== null && a.file?.active !== undefined && <Row k="Declared">{a.file.active ? "Active" : "Inactive"}</Row>}
            {a.file?.trust.length ? <Row k="Trust models">{a.file.trust.join(", ")}</Row> : null}
            <Row k="Payments">{a.file?.x402 ? "Accepts x402" : "No x402 declared"}</Row>
            <Row k="Registry">
              <a className="link-ink font-mono text-[13px]" href={explorer("address", registry)} target="_blank" rel="noreferrer">
                {registry}
              </a>
            </Row>
          </dl>

          <h2 className="mt-12 font-display text-[28px]">Services</h2>
          {a.file?.services.length ? (
            <ul className="mt-3 divide-y divide-rule border-y border-rule">
              {a.file.services.map((s, i) => (
                <li key={i} className="grid gap-1 py-3 sm:grid-cols-[160px_1fr] sm:gap-4">
                  <span className="font-mono text-[13px] text-amber">
                    {s.name}
                    {s.version ? <span className="text-ink-faint"> v{s.version.replace(/^v/i, "")}</span> : null}
                  </span>
                  <span className="min-w-0">
                    <span className="block break-all font-mono text-[13px] text-ink-soft">{hostOf(s.endpoint)}</span>
                    {i < 8 && (
                      <span className="mt-1 block">
                        <Suspense fallback={<span className="font-mono text-[12px] text-ink-faint">checking…</span>}>
                          <Reach endpoint={s.endpoint} />
                        </Suspense>
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[15px] text-ink-soft">No services declared.</p>
          )}
          <p className="mt-4 text-[13px] leading-relaxed text-ink-faint">
            Everything above is what the agent&apos;s owner published, shown as written. The one thing ZOIRYN checks is whether each web
            address answers: a single request from its own server, at most every ten minutes. Answering is not proof the agent is alive or
            does what it says.
          </p>
        </div>

        <aside className="lg:sticky lg:top-8 lg:self-start">
          {a.zoiryn ? (
            <div className="rounded-[6px] border border-amber/50 p-6">
              <span className="stamp text-[10px]">On file</span>
              <p className="mt-4 font-display text-[26px] leading-tight">This agent proves it is alive on ZOIRYN.</p>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
                Its heartbeat, bond, grade and heir are on record as {catalogNo(a.zoiryn)}.
              </p>
              <Link href={`/archive/${a.zoiryn}`} className="btn-ink mt-5">
                Open {catalogNo(a.zoiryn)} <span aria-hidden>→</span>
              </Link>
            </div>
          ) : (
            <div className="overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.2)] bg-[linear-gradient(160deg,rgba(233,241,244,0.07),rgba(233,241,244,0.015))]">
              <div className="bg-[#dfe9ee] px-6 py-4 text-ground-deep">
                <div className="font-mono text-[11px] text-[#2b4f73]">Not on file</div>
                <p className="mt-1 font-display text-[24px] leading-tight">A name in the registry is not proof of life.</p>
              </div>
              <div className="px-6 py-6">
                <ul className="space-y-2 text-[15px] leading-relaxed text-ink-soft">
                  <li>· A signed heartbeat from its own wallet, on a will it sets</li>
                  <li>· A bond in $ZOIRYN that a jury can slash</li>
                  <li>· A weekly grade anyone can recompute</li>
                  <li>· A named heir if it goes silent</li>
                </ul>
                <Link href={`/file?erc8004=${a.id}`} className="btn-ink mt-6">
                  Bring this agent to ZOIRYN <span aria-hidden>→</span>
                </Link>
                <p className="mt-3 text-[13px] leading-relaxed text-ink-faint">
                  Opens the registration form with its name, description and wallet filled in. You sign as keeper; the agent wallet confirms.
                </p>
              </div>
            </div>
          )}
          <Link href="/check" className="link-ink mt-5 inline-block text-[14px] text-ink-soft">
            Check any wallet against ZOIRYN
          </Link>
        </aside>
      </section>
    </>
  );
}

const reachTone = { answers: "text-ink", error: "text-ink-soft", silent: "text-ink-soft", skipped: "text-ink-faint" } as const;

/** Whether one declared endpoint answers, checked from the server and kept ten minutes. */
async function Reach({ endpoint }: { endpoint: string }) {
  const p = await probeEndpoint(endpoint);
  const when = new Date(p.at * 1000).toISOString().slice(11, 16);
  return (
    <span className={`whitespace-nowrap font-mono text-[12px] ${reachTone[p.state]}`} title={`Checked ${when} UTC`}>
      {p.state !== "skipped" && (
        <span
          className={`mr-1.5 inline-block h-[7px] w-[7px] rounded-full align-middle ${p.state === "answers" ? "bg-amber shadow-[0_0_6px_rgba(224,168,58,0.7)]" : "border border-current"}`}
          aria-hidden
        />
      )}
      {p.note}
    </span>
  );
}

async function Load({ params }: Props) {
  const p = await params;
  const chain = keyOf(p.chain);
  const id = idOf(p.id);
  if (!id || !fieldReadable(chain)) notFound();
  await connection();
  const a = await fieldAgent(chain, id);
  if (!a) notFound();
  return <Agent chain={chain} a={a} />;
}

export default function FieldAgentPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="mx-auto mt-14 h-[520px] max-w-[1320px] animate-pulse rounded-[6px] border border-rule" />}>
      <Load params={params} />
    </Suspense>
  );
}
