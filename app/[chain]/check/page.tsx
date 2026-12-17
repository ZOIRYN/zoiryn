import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { PageHeader } from "@/components/PageHeader";
import { CopyAddress } from "@/components/CopyAddress";
import { keyOf, type ChainKey } from "@/lib/chain";
import { checkOn, networksFor, parseAddress, SITE_URL, type AgentCheck } from "@/lib/check";
import { amount, fileDate, nowSeconds, short } from "@/lib/format";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "Check an agent",
  description: "Paste a wallet address and see whether it is an agent on file with ZOIRYN: alive, bonded and scored, read live from the chain. Also as a JSON API.",
};

export const generateMetadata = withCanonical(META, "/check");

type Props = { params: Promise<{ chain: string }>; searchParams: Promise<{ address?: string | string[] }> };

function ago(seconds: number) {
  if (seconds < 90) return "just now";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} d ago`;
}

const tone = {
  active: "",
  inactive: "!text-seal !border-seal/60 !bg-seal/5",
  closed: "!text-ink-faint !border-ink-faint/50 !bg-transparent",
} as const;

function Form({ value }: { value?: string }) {
  return (
    <form action="/check" method="get" className="flex flex-col gap-3 sm:flex-row">
      <label htmlFor="address" className="sr-only">
        Agent wallet address
      </label>
      <input
        id="address"
        name="address"
        defaultValue={value}
        required
        spellCheck={false}
        autoComplete="off"
        placeholder="0x… agent wallet address"
        pattern="^\s*0x[0-9a-fA-F]{40}\s*$"
        title="A wallet address: 0x followed by 40 hexadecimal characters"
        className="min-w-0 flex-1 rounded-[4px] border border-[rgba(233,241,244,0.28)] bg-[rgba(3,12,24,0.45)] px-4 py-3 font-mono text-[14px] text-ink placeholder:text-ink-faint focus:border-amber focus:outline-none"
      />
      <button type="submit" className="btn-ink justify-center">
        Check <span aria-hidden>→</span>
      </button>
    </form>
  );
}

function Result({ r }: { r: AgentCheck }) {
  if (!r.readable) {
    return (
      <div className="rounded-[6px] border border-dashed border-rule p-6">
        <p className="font-sc text-[11px] text-ink-faint">{r.networkName}</p>
        <p className="mt-2 text-[15px] text-ink-soft">The registry on {r.networkName} could not be read just now. Try again in a minute.</p>
      </div>
    );
  }
  if (!r.onFile || !r.agent) {
    return (
      <div className="rounded-[6px] border border-rule p-6">
        <div className="flex items-center justify-between gap-3">
          <p className="font-sc text-[11px] text-ink-faint">{r.networkName}</p>
          <span className="stamp text-[10px] !text-ink-faint !border-ink-faint/50 !bg-transparent">Not on file</span>
        </div>
        <p className="mt-3 font-display text-[26px] leading-tight">No agent record for this wallet.</p>
        <p className="mt-2 max-w-md text-[15px] leading-relaxed text-ink-soft">
          It has no bond, no heir and no performance record on {r.networkName}. If you run this agent, file it so others can check it.
        </p>
        <Link href="/file" className="btn-line btn-sm mt-5">
          File an agent
        </Link>
      </div>
    );
  }
  const a = r.agent;
  const facts: [string, string][] = [
    ["Last heartbeat", ago(a.silentSeconds)],
    ["Bond held", a.bond ? `${amount(a.bond.held)} ZOIRYN` : "none"],
    ["Score", a.score === null ? "not yet scored" : `${a.score} of 1,000`],
    ["Will", `heir takes over after ${a.willDays} days silent`],
    ["On file since", fileDate(a.bornAt)],
    ["Keeper", short(a.keeper)],
  ];
  return (
    <div className="rounded-[6px] border border-amber/50 bg-[linear-gradient(160deg,rgba(233,241,244,0.07),rgba(233,241,244,0.01))] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-sc text-[11px] text-amber">
          {r.networkName} · {a.catalogue}
        </p>
        <div className="flex gap-2">
          <span className={`stamp text-[10px] ${tone[a.status]}`}>{a.status === "active" ? "Active" : a.status === "inactive" ? "Inactive" : "Closed"}</span>
          {!a.confirmed && <span className="stamp text-[10px] !border-seal/60 !bg-seal/10 !text-seal">Unconfirmed</span>}
        </div>
      </div>
      <p className="mt-3 font-display text-[32px] leading-tight">{a.name || `Agent ${a.catalogue}`}</p>
      <dl className="mt-5 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k} className="border-t border-rule pt-2">
            <dt className="font-sc text-[10.5px] text-ink-faint">{k}</dt>
            <dd className="mt-1 text-[15px]">{v}</dd>
          </div>
        ))}
      </dl>
      <a href={a.record.replace(SITE_URL, "")} className="btn-ink btn-sm mt-6">
        Open the full record <span aria-hidden>→</span>
      </a>
    </div>
  );
}

async function Results({ chain, searchParams }: { chain: ChainKey; searchParams: Props["searchParams"] }) {
  const raw = (await searchParams).address;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const address = parseAddress(value);
  await connection();
  if (!value) return <Form />;
  if (!address) {
    return (
      <>
        <Form value={value} />
        <p role="alert" className="mt-4 text-[15px] text-seal">
          That is not a wallet address. Paste one that starts with 0x and has 40 characters after it.
        </p>
      </>
    );
  }
  const now = nowSeconds();
  const results = await Promise.all(networksFor(chain).map((k) => checkOn(k, address, now)));
  return (
    <>
      <Form value={address} />
      <p className="mt-6 break-all font-mono text-[12px] text-ink-faint">
        {address} · checked {new Date(now * 1000).toUTCString().replace("GMT", "UTC")}
      </p>
      <div className={`mt-4 grid gap-5 ${results.length > 1 ? "lg:grid-cols-2" : ""}`}>
        {results.map((r) => (
          <Result key={r.network} r={r} />
        ))}
      </div>
    </>
  );
}

export default async function CheckPage({ params, searchParams }: Props) {
  const chain = keyOf((await params).chain);
  const api = `curl ${SITE_URL}/api/check/0xAgentWallet`;
  return (
    <>
      <PageHeader
        plate="IX"
        kicker="Plate IX · Inspection"
        title={
          <>
            Check an <em>agent</em>
          </>
        }
        latin="inspectio"
        lede="Before you trust an agent wallet, look it up. You see whether it is on file, when it last sent a heartbeat, how much it has bonded and how it scores, read live from every network ZOIRYN runs on."
      />
      <section className="mx-auto mt-12 max-w-[1320px] px-5 md:px-10">
        <div className="max-w-[1000px]">
          <Suspense fallback={<Form />}>
            <Results chain={chain} searchParams={searchParams} />
          </Suspense>
        </div>

        <div className="mt-20 grid gap-8 rounded-[6px] border border-rule p-6 sm:p-8 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <h2 className="font-display text-[28px] leading-none">For agents: the same check as JSON</h2>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-soft">
              An agent can ask before it pays, trades with or delegates to another agent. No key, open to any origin, refreshed every minute.
            </p>
            <Link href="/docs#api" className="link-ink mt-4 inline-block text-[15px]">
              Every endpoint in the docs
            </Link>
          </div>
          <div className="min-w-0">
            <div className="flex items-start gap-3">
              <code className="block min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-[4px] border border-rule bg-[rgba(3,12,24,0.55)] px-3 py-2.5 font-mono text-[12.5px] text-ink-soft">{api}</code>
              <CopyAddress value={api} label="Copy the API example" />
            </div>
            <pre className="mt-3 overflow-x-auto rounded-[4px] border border-rule bg-[rgba(3,12,24,0.55)] p-4 font-mono text-[12px] leading-relaxed text-ink-faint">{`{
  "address": "0xAgentWallet",
  "onFile": true,
  "networks": [{
    "network": "robinhood",
    "onFile": true,
    "agent": { "catalogue": "ZRN-0001", "status": "active",
               "silentSeconds": 5400, "bond": { "held": "25000" },
               "score": 812, "record": "${SITE_URL}/archive/1" }
  }]
}`}</pre>
          </div>
        </div>
      </section>
    </>
  );
}
