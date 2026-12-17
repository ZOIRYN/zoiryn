import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { keyOf, net, type ChainKey } from "@/lib/chain";
import { search, type Hit } from "@/lib/search";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "Search",
  description: "Find an agent by its ZOIRYN or ERC-8004 number, a wallet, a transaction hash or a name, read live from the chain.",
};

export const generateMetadata = withCanonical(META, "/search");

type Props = { params: Promise<{ chain: string }>; searchParams: Promise<{ q?: string | string[] }> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const EXAMPLES = [
  ["ZRN-0001", "a ZOIRYN catalogue number"],
  ["8004:1280", "an ERC-8004 agent number"],
  ["0x…", "a wallet, contract or transaction hash"],
  ["a name", "a word in an agent's name or mandate"],
];

function Form({ value }: { value?: string }) {
  return (
    <form action="/search" method="get" role="search" className="flex flex-col gap-3 sm:flex-row">
      <label htmlFor="q" className="sr-only">
        Search ZOIRYN
      </label>
      <input
        id="q"
        name="q"
        type="search"
        defaultValue={value}
        required
        autoFocus
        spellCheck={false}
        autoComplete="off"
        maxLength={120}
        placeholder="ZRN-0001, 8004:1280, 0x… or a name"
        className="min-w-0 flex-1 rounded-[4px] border border-[rgba(233,241,244,0.28)] bg-[rgba(3,12,24,0.45)] px-4 py-3 font-mono text-[14px] text-ink placeholder:text-ink-faint focus:border-amber focus:outline-none"
      />
      <button type="submit" className="btn-ink justify-center">
        Search <span aria-hidden>→</span>
      </button>
    </form>
  );
}

function HitRow({ h }: { h: Hit }) {
  const inner = (
    <>
      <span className="font-sc text-[11px] text-amber">{h.kind}</span>
      <span className="mt-1.5 block break-words font-display text-[24px] leading-tight text-ink group-hover:text-amber">
        {h.title}
        {h.external && (
          <span className="ml-2 align-middle font-mono text-[13px] text-ink-faint" aria-label="(opens the explorer)">
            ↗
          </span>
        )}
      </span>
      <span className="mt-2 block text-[15px] leading-relaxed text-ink-soft">{h.detail}</span>
    </>
  );
  const cls = "group block rounded-[4px] border border-rule px-5 py-4 transition-colors hover:border-amber/60";
  return (
    <li>
      {h.external ? (
        <a href={h.href} target="_blank" rel="noreferrer" className={cls}>
          {inner}
        </a>
      ) : (
        <Link href={h.href} className={cls}>
          {inner}
        </Link>
      )}
    </li>
  );
}

async function Results({ chain, searchParams }: { chain: ChainKey; searchParams: Props["searchParams"] }) {
  const q = one((await searchParams).q).trim();
  if (!q) {
    return (
      <>
        <Form />
        <dl className="mt-8 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {EXAMPLES.map(([v, what]) => (
            <div key={v} className="flex items-baseline gap-4 border-t border-rule pt-3">
              <dt className="w-28 shrink-0 font-mono text-[14px] text-ink">{v}</dt>
              <dd className="text-[14px] text-ink-soft">{what}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  }
  await connection();
  const r = await search(chain, q).catch(() => null);
  // a single exact match goes straight to its page
  if (r && r.hits.length === 1 && !r.hits[0].external) redirect(r.hits[0].href);
  const { network } = net(chain);
  return (
    <>
      <Form value={q} />
      {!r ? (
        <p className="mt-8 rounded-[6px] border border-dashed border-rule p-6 text-[15px] text-ink-soft">
          {network.name} could not be read just now. Try again in a minute.
        </p>
      ) : (
        <>
          <p className="mt-8 font-mono text-[12.5px] text-ink-faint">
            {r.readAs ? `Read as ${r.readAs} · ` : ""}
            {network.name} · {r.hits.length} result{r.hits.length === 1 ? "" : "s"}
          </p>
          {r.hits.length ? (
            <ul className="mt-4 grid gap-3">
              {r.hits.map((h) => (
                <HitRow key={h.href + h.kind} h={h} />
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-[6px] border border-dashed border-rule p-6 text-[15px] leading-relaxed text-ink-soft">{r.empty}</p>
          )}
        </>
      )}
    </>
  );
}

export default async function SearchPage({ params, searchParams }: Props) {
  const chain = keyOf((await params).chain);
  const { network } = net(chain);
  return (
    <>
      <PageHeader
        plate="Q"
        kicker="Search · read live"
        title={
          <>
            Search the <em>record</em>
          </>
        }
        latin="quaere"
        lede={`One box for an agent number, a wallet, a transaction or a name. Nothing is indexed ahead of time: every answer is read from ${network.name} as you ask.`}
      />
      <section className="mx-auto mt-12 max-w-[1320px] px-5 md:px-10">
        <div className="max-w-[880px]">
          <Suspense fallback={<Form />}>
            <Results chain={chain} searchParams={searchParams} />
          </Suspense>
        </div>
      </section>
    </>
  );
}
