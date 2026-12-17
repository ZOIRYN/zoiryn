import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader } from "@/components/PageHeader";
import { CHAIN_KEYS, DEFAULT_CHAIN, keyOf, multiChain, net, type ChainKey } from "@/lib/chain";
import { networkStatus, type NetworkStatus } from "@/lib/status";
import { nowSeconds, short } from "@/lib/format";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "Status",
  description: "Live health of ZOIRYN on each network: the chain head, which RPC is answering, every contract and the clerk that files the weekly grades.",
};

export const generateMetadata = withCanonical(META, "/status");

function ago(s: number) {
  if (s < 90) return `${Math.max(0, Math.round(s))} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

const dot = (ok: boolean, warn = false) => (
  <span aria-hidden className={`inline-block h-2 w-2 shrink-0 rounded-full ${ok ? (warn ? "bg-[#a9c3d3]" : "bg-amber") : "bg-seal"}`} />
);

const rpcText: Record<NetworkStatus["rpc"], string> = {
  primary: "Primary RPC answering",
  "public fallback": "Public RPC answering",
  public: "Public RPC answering",
  down: "No RPC answering",
};

function Card({ s, now }: { s: NetworkStatus; now: number }) {
  const { explorer } = net(s.key);
  const lag = s.head ? now - s.head.at : null;
  const fresh = lag !== null && lag < 300;
  const unread = s.contracts.every((c) => c.live === null);
  const allLive = s.contracts.every((c) => c.live === true);
  const ok = s.rpc !== "down" && fresh && allLive;
  const rows: [React.ReactNode, string, React.ReactNode][] = [
    [dot(s.rpc !== "down"), "RPC", rpcText[s.rpc]],
    [dot(fresh), "Chain head", s.head ? `block ${s.head.block.toLocaleString("en-US")} · ${ago(lag!)}` : "unreadable"],
    [dot(allLive), "Contracts", unread ? "unreadable" : `${s.contracts.filter((c) => c.live).length} of ${s.contracts.length} deployed and answering`],
    [dot(s.agents !== null), "Agents on file", s.agents === null ? "unreadable" : String(s.agents)],
    [
      dot(Boolean(s.clerk)),
      "Clerk",
      s.clerk ? (
        <>
          <a className="link-ink font-mono text-[12.5px]" href={explorer("address", s.clerk.address)} target="_blank" rel="noreferrer">
            {short(s.clerk.address)}
          </a>{" "}
          · grades every agent daily at 00:10 UTC
        </>
      ) : (
        "not configured"
      ),
    ],
  ];
  return (
    <article className="rounded-[6px] border border-[rgba(233,241,244,0.18)] bg-[linear-gradient(160deg,rgba(233,241,244,0.07),rgba(233,241,244,0.01))] p-6 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="font-display text-[32px] leading-none">{s.name}</h2>
        <span className={`stamp text-[10px] ${ok ? "" : "!text-seal !border-seal/60 !bg-seal/5"}`}>{ok ? "Reading normally" : "Degraded"}</span>
      </div>
      <p className="mt-2 font-mono text-[11px] text-ink-faint">chain {s.chainId}</p>
      <dl className="mt-6 divide-y divide-rule border-y border-rule">
        {rows.map(([d, k, v]) => (
          <div key={k} className="grid grid-cols-[16px_110px_1fr] items-baseline gap-x-3 py-3 text-[14.5px] sm:grid-cols-[16px_140px_1fr]">
            <span className="self-center">{d}</span>
            <dt className="font-sc text-[10.5px] text-ink-faint">{k}</dt>
            <dd className="min-w-0 text-ink-soft">{v}</dd>
          </div>
        ))}
      </dl>
      <details className="mt-4 text-[13.5px]">
        <summary className="cursor-pointer text-ink-faint hover:text-ink">Every contract</summary>
        <ul className="mt-3 space-y-1.5">
          {s.contracts.map((c) => (
            <li key={c.name} className="flex items-center gap-2">
              {dot(c.live === true)}
              <span className="w-32 shrink-0">{c.name}</span>
              <a className="link-ink truncate font-mono text-[12px] text-ink-soft" href={explorer(c.name === "$ZOIRYN" ? "token" : "address", c.address)} target="_blank" rel="noreferrer">
                {c.address}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </article>
  );
}

async function Board({ first }: { first: ChainKey }) {
  await connection();
  const keys = (multiChain ? [first, ...CHAIN_KEYS.filter((k) => k !== first)] : [DEFAULT_CHAIN]).filter((k) => net(k).isLive);
  const all = await Promise.all(keys.map((k) => networkStatus(k)));
  const now = nowSeconds();
  return (
    <>
      <p className="mb-6 font-mono text-[12px] text-ink-faint">Checked {ago(now - Math.min(...all.map((s) => s.checkedAt)))} · refreshes every minute</p>
      <div className="grid gap-6 lg:grid-cols-2">
        {all.map((s) => (
          <Card key={s.key} s={s} now={now} />
        ))}
      </div>
    </>
  );
}

export default async function StatusPage({ params }: { params: Promise<{ chain: string }> }) {
  const chain = keyOf((await params).chain);
  return (
    <>
      <PageHeader
        plate="X"
        kicker="Plate X · Status"
        title={
          <>
            Is it <em>reading?</em>
          </>
        }
        latin="valetudo"
        lede="Every page on ZOIRYN is read from the chain. This is how that reading looks right now on each network: the chain head, which RPC is answering, every contract, and the clerk that files the weekly grades."
      />
      <section className="mx-auto mt-12 max-w-[1320px] px-5 md:px-10">
        <Suspense fallback={<div className="grid gap-6 lg:grid-cols-2">{[0, 1].map((i) => <div key={i} className="h-[420px] animate-pulse rounded-[6px] border border-rule" />)}</div>}>
          <Board first={chain} />
        </Suspense>
      </section>
    </>
  );
}
