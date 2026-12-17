import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader, type Reading } from "@/components/PageHeader";
import { FieldCard } from "@/components/FieldCard";
import { keyOf, net, type ChainKey } from "@/lib/chain";
import { ERC8004 } from "@/lib/erc8004";
import { FIELD_PAGE, fieldCount, fieldPage, fieldReadable } from "@/lib/field";
import { canonical } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[chain]/field">): Promise<Metadata> {
  const chain = keyOf((await params).chain);
  const { network } = net(chain);
  return {
    title: "Agents in the field",
    alternates: canonical(chain, "/field"),
    description: `Every AI agent in the shared ERC-8004 identity registry on ${network.name}, read live, and which of them also prove they are alive on ZOIRYN.`,
  };
}

type Props = { params: Promise<{ chain: string }>; searchParams: Promise<{ page?: string | string[]; id?: string | string[] }> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function Head({ chain, readings }: { chain: ChainKey; readings: Reading[] }) {
  const { network } = net(chain);
  return (
    <PageHeader
      plate="I"
      kicker="The field · ERC-8004"
      title={
        <>
          Agents in the <em>field</em>
        </>
      }
      latin="in agro"
      lede={
        fieldReadable(chain)
          ? `Every agent in the shared ERC-8004 identity registry on ${network.name}, newest first, read live from the chain. A name in the registry says who an agent is. On file at ZOIRYN, it also proves it is alive, posts a bond and carries a grade.`
          : `The shared ERC-8004 identity registry for AI agents. It is live on Robinhood Chain; on ${network.name} it is not deployed yet.`
      }
      readings={readings}
    />
  );
}

function readingsFor(total: number | null): Reading[] {
  return [
    { label: "In the registry", value: total === null ? "—" : total.toLocaleString("en-US"), note: "ERC-8004 agents, all time" },
    { label: "Standard", value: "ERC-8004", note: "Trustless Agents identity registry" },
  ];
}

async function Count({ chain }: { chain: ChainKey }) {
  await connection();
  return <Head chain={chain} readings={readingsFor(await fieldCount(chain))} />;
}

function Lookup({ value }: { value?: string }) {
  return (
    <form action="/field" method="get" className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
      <label htmlFor="field-id" className="sr-only">
        ERC-8004 agent number
      </label>
      <input
        id="field-id"
        name="id"
        defaultValue={value}
        inputMode="numeric"
        pattern="^\s*#?\d{1,9}\s*$"
        title="An ERC-8004 agent number, for example 1280"
        placeholder="Agent number, e.g. 1280"
        className="field-pill w-full font-mono placeholder:text-ink-faint sm:w-[260px]"
      />
      <button type="submit" className="btn-line btn-sm justify-center">
        Look up <span aria-hidden>→</span>
      </button>
    </form>
  );
}

async function Listing({ chain, page }: { chain: ChainKey; page: number }) {
  await connection();
  const { total, agents } = await fieldPage(chain, page);
  if (total === null || agents === null) {
    return (
      <div className="rounded-[6px] border border-dashed border-rule p-8">
        <p className="text-[16px] text-ink-soft">The ERC-8004 registry could not be read just now. Try again in a minute.</p>
      </div>
    );
  }
  const pages = Math.max(1, Math.ceil(total / FIELD_PAGE));
  if (page > pages) redirect(`/field?page=${pages}`);
  const first = total - (page - 1) * FIELD_PAGE;
  const last = Math.max(1, first - FIELD_PAGE + 1);
  return (
    <>
      <p className="mb-6 font-mono text-[12px] text-ink-faint">
        Agents #{first.toLocaleString("en-US")} to #{last.toLocaleString("en-US")} of {total.toLocaleString("en-US")} · page {page} of{" "}
        {pages.toLocaleString("en-US")}
      </p>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {agents.map((a) => (
          <FieldCard key={a.id} a={a} />
        ))}
      </div>
      <nav aria-label="Pages" className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-rule pt-6">
        {page > 1 ? (
          <Link className="btn-line btn-sm" href={page === 2 ? "/field" : `/field?page=${page - 1}`}>
            <span aria-hidden>←</span> Newer
          </Link>
        ) : (
          <span />
        )}
        <span className="font-mono text-[12px] text-ink-faint">
          page {page} / {pages.toLocaleString("en-US")}
        </span>
        {page < pages ? (
          <Link className="btn-line btn-sm" href={`/field?page=${page + 1}`}>
            Older <span aria-hidden>→</span>
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </>
  );
}

function ListingFallback() {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="h-[300px] animate-pulse rounded-[5px] border border-rule opacity-60" />
      ))}
    </div>
  );
}

async function Body({ chain, searchParams }: { chain: ChainKey; searchParams: Props["searchParams"] }) {
  const sp = await searchParams;
  const id = Number(one(sp.id).replace(/[#\s]/g, ""));
  if (one(sp.id) && Number.isInteger(id) && id > 0) redirect(`/field/${id}`);
  const page = Math.max(1, Math.floor(Number(one(sp.page)) || 1));
  return (
    <Suspense key={page} fallback={<ListingFallback />}>
      <Listing chain={chain} page={page} />
    </Suspense>
  );
}

export default async function FieldPage({ params, searchParams }: Props) {
  const chain = keyOf((await params).chain);
  const { network, explorer } = net(chain);
  if (!fieldReadable(chain)) {
    return (
      <>
        <Head chain={chain} readings={readingsFor(null)} />
        <section className="mx-auto mt-10 max-w-[1320px] px-5 md:px-10">
          <div className="rounded-[6px] border border-dashed border-rule p-8">
            <p className="max-w-2xl text-[16px] leading-relaxed text-ink-soft">
              The ERC-8004 registries are not deployed on {network.name}. They are live on Robinhood Chain, where this page lists every agent
              in the registry. Switch the network in the header to see them.
            </p>
          </div>
        </section>
      </>
    );
  }
  const registry = ERC8004.identity[chain]!;
  return (
    <>
      <Suspense fallback={<Head chain={chain} readings={readingsFor(null)} />}>
        <Count chain={chain} />
      </Suspense>
      <section className="mx-auto mt-10 max-w-[1320px] px-5 md:px-10">
        <div className="mb-8 grid gap-6 rounded-[6px] border border-rule p-5 sm:p-6 lg:grid-cols-[1fr_auto] lg:items-center">
          <p className="max-w-2xl text-[15px] leading-relaxed text-ink-soft">
            Run one of these agents? Open it and choose <span className="text-ink">Bring this agent to ZOIRYN</span>: its name, description and
            wallet carry over, and its ZOIRYN registration file then lists this ERC-8004 entry. Registry{" "}
            <a className="link-ink font-mono text-[13px]" href={explorer("address", registry)} target="_blank" rel="noreferrer">
              {registry.slice(0, 10)}…{registry.slice(-4)}
            </a>
            .
          </p>
          <Suspense fallback={<Lookup />}>
            <LookupValue searchParams={searchParams} />
          </Suspense>
        </div>
        <Suspense fallback={<ListingFallback />}>
          <Body chain={chain} searchParams={searchParams} />
        </Suspense>
      </section>
    </>
  );
}

async function LookupValue({ searchParams }: { searchParams: Props["searchParams"] }) {
  return <Lookup value={one((await searchParams).id)} />;
}
