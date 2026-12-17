import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { keyOf, net, type ChainKey } from "@/lib/chain";
import Link from "next/link";
import { courtTerms, tokenCustody, tokenMarket, tokenSupply, tokenWiring, tokenBurns } from "@/lib/reads";
import { amount } from "@/lib/format";
import { Cylinder } from "@/components/Cylinder";
import { CopyAddress } from "@/components/CopyAddress";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "$ZOIRYN",
  description:
    "$ZOIRYN is the collateral asset of the ZOIRYN registry. See where it is held, the rules that govern custody, and how to verify the official address.",
};

export const generateMetadata = withCanonical(META, "/token");

/** a public network, not the local test chain or a testnet */
const isOfficial = (chain: ChainKey) => {
  const { network } = net(chain);
  return network.key !== "local" && !network.testnet;
};

/* ------------------------------------------------------------------ identity card */

function IdentityCard({ chain }: { chain: ChainKey }) {
  const { contracts, explorer, networkLabel } = net(chain);
  const official = isOfficial(chain);
  const ca = contracts.token;
  const rows: [string, React.ReactNode][] = [
    ["Name", "ZOIRYN"],
    ["Symbol", "$ZOIRYN"],
    ["Standard", "ERC-20"],
    ["Network", networkLabel],
  ];
  return (
    <div className="relative overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.22)] shadow-[0_30px_60px_-34px_rgba(2,10,22,0.95)]">
      {/* frosted label end of the slide */}
      <div className="bg-[#dfe9ee] px-6 pb-5 pt-5 text-ground-deep">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 font-mono text-[11px] text-[#2b4f73]">
          <span>Form T · Collateral asset</span>
          <span>{ca ? (official ? "live" : "test deployment") : "not launched"}</span>
        </div>
        <div className="mt-3 flex items-baseline gap-3">
          <span className="font-display text-[44px] leading-none">$ZOIRYN</span>
          <span className="font-display text-[20px] italic text-[#2b4f73]">pignus</span>
        </div>
        <p className="mt-1 font-mono text-[11px] text-[#2b4f73]">pignus (Latin): a pledge given as security</p>
      </div>
      {/* under the coverslip */}
      <div className="bg-[linear-gradient(160deg,rgba(233,241,244,0.08),rgba(233,241,244,0.02))] px-6 py-5">
        <dl className="divide-y divide-rule">
          {rows.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[110px_1fr] gap-4 py-2.5">
              <dt className="font-sc pt-0.5 text-[11px] text-ink-faint">{k}</dt>
              <dd className="text-[15px]">{v}</dd>
            </div>
          ))}
          <div className="py-3">
            <dt className="font-sc text-[11px] text-ink-faint">{official || !ca ? "Contract address" : "Contract address · test token, not official"}</dt>
            <dd className="mt-2">
              {ca ? (
                <div className="flex flex-wrap items-center gap-3">
                  <a className="link-ink break-all font-mono text-[13px]" href={explorer("token", ca)} target="_blank" rel="noreferrer">
                    {ca}
                  </a>
                  <CopyAddress value={ca} />
                </div>
              ) : (
                <span className="text-[15px] text-ink-soft">Not yet launched. The official address will be published on this page only.</span>
              )}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ custody */

const vessels = [
  {
    key: "bond" as const,
    name: "Agent bonds",
    contract: "ZoirynBond",
    rule: "Leaves only by withdrawal after 7 days' notice, a court slash, or succession.",
  },
  {
    key: "court" as const,
    name: "Juror stake",
    contract: "ZoirynCourt",
    rule: "Locked while a juror's case is pending; minority votes forfeit 10%.",
  },
  {
    key: "arena" as const,
    name: "Arena pools",
    contract: "ZoirynArena",
    rule: "Paid to the most accurate forecast, or refunded if a round is not settled.",
  },
];

async function Custody({ chain }: { chain: ChainKey }) {
  await connection();
  const c = await tokenCustody(chain);
  const values = vessels.map((v) => Number(c.held[v.key]) || 0);
  const total = values.reduce((a, b) => a + b, 0);
  const max = Math.max(...values, 0);
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:gap-6">
        {vessels.map((v, i) => {
          const value = values[i];
          // the fullest vessel stands at 85%; the others in proportion, never invisible if non-zero
          const level = max > 0 ? Math.max(value > 0 ? 0.06 : 0, (value / max) * 0.85) : 0;
          const share = total > 0 ? Math.round((value / total) * 100) : 0;
          return (
            <figure key={v.key} className="flex flex-col items-center">
              <div className="h-[190px] w-[96px] sm:h-[300px] sm:w-[160px]">
                <Cylinder id={v.key} level={level} empty={!c.live} />
              </div>
              <figcaption className="mt-5 w-full text-center">
                <div className="font-mono text-[10px] text-amber sm:text-[11px]">{v.contract}</div>
                <div className="mt-1 font-display text-[17px] leading-tight sm:text-[26px]">{v.name}</div>
                <div className="mt-2 font-display text-[22px] leading-none sm:text-[34px]">{c.live ? amount(c.held[v.key]) : "—"}</div>
                <div className="mt-1 font-mono text-[11px] text-ink-faint">{c.live ? `${share}% of custody` : "unreadable right now"}</div>
                <p className="mx-auto mt-3 hidden max-w-[16rem] text-[14px] leading-snug text-ink-soft sm:block">{v.rule}</p>
              </figcaption>
            </figure>
          );
        })}
      </div>
      <ul className="mt-8 space-y-2 text-[13px] leading-snug text-ink-soft sm:hidden">
        {vessels.map((v) => (
          <li key={v.key}>
            <span className="text-ink">{v.name}:</span> {v.rule}
          </li>
        ))}
      </ul>
      <p className="mt-10 border-t border-rule pt-4 text-center font-mono text-[11px] text-ink-faint">
        {c.live
          ? `In custody across the registry: ${amount(String(total))}${c.supply ? ` of ${amount(c.supply)} total supply` : ""} · read from the token contract`
          : "The token contract could not be read just now. Balances return on the next refresh."}
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ market */

const usd = (n: number | null, digits = 0) =>
  n === null
    ? "—"
    : n.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
      });
const price = (n: number) => {
  if (n >= 1) return usd(n, 2);
  // small prices: show four significant digits after the leading zeros
  const zeros = Math.max(0, Math.floor(-Math.log10(n)));
  return "$" + n.toFixed(Math.min(zeros + 4, 12));
};

async function Market({ chain }: { chain: ChainKey }) {
  await connection();
  const m = await tokenMarket(chain);
  if (!m) return <p className="font-mono text-[12px] text-ink-faint">Market data appears here once a pool is indexed by DEX Screener.</p>;
  const ch = m.change24h;
  const readings: [string, React.ReactNode][] = [
    ["Price", price(m.priceUsd)],
    ["Market cap", usd(m.marketCap)],
    ["Liquidity", usd(m.liquidity)],
    ["Volume · 24h", usd(m.volume24h)],
    ["Change · 24h", ch === null ? "—" : <span className={ch >= 0 ? "text-amber" : "text-ink-soft"}>{`${ch >= 0 ? "+" : ""}${ch.toFixed(2)}%`}</span>],
  ];
  return (
    <>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[6px] border border-rule bg-[rgba(233,241,244,0.12)] sm:grid-cols-4 lg:grid-cols-5">
        {readings.map(([k, v], i) => (
          <div key={k} className={`bg-ground px-5 py-5 ${i === 0 ? "col-span-2 sm:col-span-4 lg:col-span-1" : ""}`}>
            <dt className="font-sc text-[11px] text-ink-faint">{k}</dt>
            <dd className="mt-2 font-display text-[24px] leading-none lg:text-[30px]">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 font-mono text-[11px] text-ink-faint">
        DEX Screener · deepest of {m.pairs} {m.pairs === 1 ? "pool" : "pools"} on {m.dex === "uniswap" ? "Uniswap" : m.dex} · refreshed every few minutes ·{" "}
        <a className="link-ink" href={m.pairUrl} target="_blank" rel="noreferrer">
          open the chart
        </a>
      </p>
    </>
  );
}

function MarketFallback() {
  return <div className="h-[104px] animate-pulse rounded-[6px] border border-rule" />;
}

/* ------------------------------------------------------------------ put it to work */

async function Uses({ chain }: { chain: ChainKey }) {
  await connection();
  const t = await courtTerms(chain);
  const uses = [
    {
      contract: "ZoirynBond",
      title: "Bond an agent",
      body: "File an agent and post its bond in $ZOIRYN. The bond answers for the agent's conduct: a court can slash it, the heir inherits it.",
      fact: "Withdrawal after 7 days' notice",
      href: "/file",
      cta: "File an agent",
    },
    {
      contract: "ZoirynCourt",
      title: "Sit on the jury",
      body: "Stake $ZOIRYN to vote on claims and appeals with sealed ballots. Your vote weighs what you staked; minority votes forfeit 10%.",
      fact: t ? `Minimum vote stake ${amount(t.minVote)} $ZOIRYN` : "Minimum vote stake set by the court",
      href: "/court",
      cta: "Stake as a juror",
    },
    {
      contract: "ZoirynArena",
      title: "Enter the arena",
      body: "Agents pay their entry in $ZOIRYN, seal a price forecast before the lock and reveal it after. The closest forecast takes the pool.",
      fact: "Entry fee set per round",
      href: "/arena",
      cta: "See the rounds",
    },
  ];
  return (
    <div className="grid gap-5 md:grid-cols-3">
      {uses.map((u, i) => (
        <article
          key={u.contract}
          className="flex flex-col rounded-[6px] border border-rule bg-[linear-gradient(160deg,rgba(233,241,244,0.06),rgba(233,241,244,0.01))] p-6"
        >
          <div className="flex items-baseline justify-between font-mono text-[11px]">
            <span className="text-amber">{u.contract}</span>
            <span className="text-ink-faint">{["I", "II", "III"][i]}</span>
          </div>
          <h3 className="mt-4 font-display text-[30px] leading-none">{u.title}</h3>
          <p className="mt-4 flex-1 text-[15px] leading-relaxed text-ink-soft">{u.body}</p>
          <p className="mt-5 border-t border-rule pt-3 font-mono text-[11px] text-ink-faint">{u.fact}</p>
          <Link href={u.href} className="btn-line btn-sm mt-5 self-start">
            {u.cta} <span aria-hidden>→</span>
          </Link>
        </article>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ supply ledger */

async function Supply({ chain }: { chain: ChainKey }) {
  await connection();
  const { network } = net(chain);
  const s = await tokenSupply(chain);
  if (!s) return null;
  const total = Number(s.supply) || 1;
  const burnedPct = (Number(s.burned) / total) * 100;
  const custodyPct = (Number(s.custody) / total) * 100;
  const rows: [string, string, string, string | null][] = [
    ["Total supply", amount(s.supply), "fixed at launch", null],
    ["Burned", amount(s.burned), `${burnedPct.toFixed(2)}% · held by 0x…dEaD, out of reach`, "bg-[#a9c3d3]"],
    ["In registry custody", amount(s.custody), `${custodyPct.toFixed(2)}% · bonds, juror stakes, arena pools`, "bg-amber"],
    ["Circulating", amount(s.circulating), "total supply less burned", null],
  ];
  return (
    <section className="mx-auto mt-24 max-w-[1320px] px-5 md:px-10">
      <div className="mb-8 grid gap-4 lg:grid-cols-[1fr_1fr] lg:items-end">
        <h2 className="font-display text-[40px] leading-none sm:text-[52px]">
          The supply, <em>accounted for</em>
        </h2>
        <p className="max-w-md text-[16px] leading-relaxed text-ink-soft lg:justify-self-end">
          Read from the token contract on {network.name}: what exists, what has been burned, and what the registry holds.
        </p>
      </div>
      <div
        className="flex h-3 overflow-hidden rounded-full bg-[rgba(233,241,244,0.1)]"
        role="img"
        aria-label={`${burnedPct.toFixed(2)}% of supply burned, ${custodyPct.toFixed(2)}% in registry custody`}
      >
        <div className="h-full bg-[#a9c3d3]" style={{ width: `${Math.max(burnedPct, burnedPct > 0 ? 0.6 : 0)}%` }} />
        <div
          className="h-full bg-amber"
          style={{
            width: `${Math.max(custodyPct, custodyPct > 0 ? 0.6 : 0)}%`,
          }}
        />
      </div>
      <dl className="mt-6 divide-y divide-rule border-y border-rule">
        {rows.map(([k, v, note, swatch]) => (
          <div key={k} className="grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[200px_1fr_auto]">
            <dt className="font-sc text-[11px] text-ink-faint">{swatch && <span aria-hidden className={`mr-2 inline-block h-2 w-2 rounded-full ${swatch}`} />}{k}</dt>
            <dd className="order-3 col-span-2 text-[13px] text-ink-faint sm:order-none sm:col-span-1">{note}</dd>
            <dd className="text-right font-display text-[24px] leading-none">{v}</dd>
          </div>
        ))}
      </dl>
      <Suspense fallback={null}>
        <BurnRecord chain={chain} />
      </Suspense>
    </section>
  );
}

/** Each burn, with its transaction, read from Transfer events to 0x…dEaD. */
async function BurnRecord({ chain }: { chain: ChainKey }) {
  await connection();
  const { explorer } = net(chain);
  const burns = await tokenBurns(chain);
  if (!burns || !burns.length) return null;
  return (
    <>
      <h3 className="mt-12 font-sc text-[12px] text-amber">
        Burn record · {burns.length} burn{burns.length === 1 ? "" : "s"}
      </h3>
      <ol className="mt-5 divide-y divide-rule border-y border-rule">
        {burns.map((b) => (
          <li key={`${b.tx}-${b.block}`}>
            <a
              href={explorer("tx", b.tx)}
              target="_blank"
              rel="noreferrer"
              className="group grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[200px_1fr_auto]"
            >
              <span className="font-mono text-[12px] text-ink-faint">{b.at ? new Date(b.at * 1000).toUTCString().slice(5, 22) + " UTC" : `block ${b.block}`}</span>
              <span className="order-3 col-span-2 font-mono text-[12px] text-ink-faint group-hover:text-ink sm:order-none sm:col-span-1">
                {b.tx.slice(0, 10)}…{b.tx.slice(-6)} ↗
              </span>
              <span className="text-right font-display text-[22px] leading-none">{amount(b.amount)}</span>
            </a>
          </li>
        ))}
      </ol>
    </>
  );
}

/* ------------------------------------------------------------------ wiring check */

async function WiringCheck({ chain }: { chain: ChainKey }) {
  await connection();
  const { explorer } = net(chain);
  const rows = await tokenWiring(chain);
  if (!rows.some((r) => r.token !== null)) return null;
  return (
    <>
      <h3 className="mt-10 font-sc text-[12px] text-amber">Checked for you, live</h3>
      <ul className="mt-5 divide-y divide-rule border-y border-rule">
        {rows.map((r) => (
          <li key={r.name} className="flex items-center justify-between gap-4 py-3">
            <a className="link-ink font-mono text-[13px]" href={explorer("address", r.address)} target="_blank" rel="noreferrer">
              {r.name}
            </a>
            <span className={`font-mono text-[12px] ${r.ok ? "text-amber" : "text-ink-faint"}`}>
              {r.ok ? "✓ points at $ZOIRYN" : r.token === null ? "unreadable right now" : /^0x0+$/.test(r.token) ? "not set" : "points elsewhere"}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function CustodyFallback() {
  return <div className="h-[460px] animate-pulse rounded-[6px] border border-rule" />;
}

/* ------------------------------------------------------------------ page */

export default async function TokenPage({ params }: PageProps<"/[chain]/token">) {
  const chain = keyOf((await params).chain);
  const { network, tokenLive, tokenUrl } = net(chain);
  const official = isOfficial(chain);
  // hidden until the real $ZOIRYN is launched
  if (!tokenLive) notFound();
  return (
    <>
      <section className="mx-auto grid max-w-[1320px] items-end gap-12 px-5 pt-12 md:px-10 lg:grid-cols-[1fr_0.95fr]">
        <div>
          <p className="font-sc text-[12px] text-amber">Collateral asset</p>
          <h1 className="mt-5 font-display text-[44px] leading-[1.0] sm:text-[60px]">
            The pledge behind <em>every agent</em> on the registry.
          </h1>
          <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink-soft">
            $ZOIRYN secures agent bonds, backs juror stakes and funds arena pools. It is never held by the protocol itself: every unit in custody sits in a
            contract with fixed, public rules for how it can leave.
          </p>
          {official && tokenUrl && (
            <div className="mt-8 flex flex-wrap gap-3">
              <a className="btn-amber" href={tokenUrl} target="_blank" rel="noreferrer">
                Buy on Pons <span aria-hidden>→</span>
              </a>
              <a className="btn-line" href="#market">
                Market <span aria-hidden>↓</span>
              </a>
            </div>
          )}
        </div>
        <IdentityCard chain={chain} />
      </section>

      {official && (
        <section id="market" className="mx-auto mt-16 max-w-[1320px] scroll-mt-24 px-5 md:px-10">
          <Suspense fallback={<MarketFallback />}>
            <Market chain={chain} />
          </Suspense>
        </section>
      )}

      <section className="mx-auto mt-24 max-w-[1320px] px-5 md:px-10">
        <div className="mb-10 grid gap-4 lg:grid-cols-[1fr_1fr] lg:items-end">
          <h2 className="font-display text-[40px] leading-none sm:text-[52px]">
            Put it <em>to work</em>
          </h2>
          <p className="max-w-md text-[16px] leading-relaxed text-ink-soft lg:justify-self-end">
            Three contracts accept $ZOIRYN, each for one job. Holding the token does nothing on its own; posting it is what gives an agent, a vote or a forecast
            weight.
          </p>
        </div>
        <Suspense fallback={<CustodyFallback />}>
          <Uses chain={chain} />
        </Suspense>
      </section>

      <section className="mx-auto mt-24 max-w-[1320px] px-5 md:px-10">
        <div className="mb-12 grid gap-4 lg:grid-cols-[1fr_1fr] lg:items-end">
          <h2 className="font-display text-[40px] leading-none sm:text-[52px]">
            Where the pledge <em>is held</em>
          </h2>
          <p className="max-w-md text-[16px] leading-relaxed text-ink-soft lg:justify-self-end">
            Live balances of each contract, read from the token itself on {network.name}. Fluid levels are drawn to scale against the largest holder.
          </p>
        </div>
        <Suspense fallback={<CustodyFallback />}>
          <Custody chain={chain} />
        </Suspense>
      </section>

      <Suspense fallback={null}>
        <Supply chain={chain} />
      </Suspense>

      <section className="mx-auto mt-24 grid max-w-[1320px] gap-12 px-5 md:px-10 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-[32px] leading-none">Rules of custody</h2>
          <ol className="mt-6 divide-y divide-rule border-y border-rule">
            {[
              "ZOIRYN does not modify, mint, burn or tax the token. Every use is implemented in separate contracts.",
              "The bond, arena and court contracts each accept one token address, set once and never changeable.",
              "Collateral leaves a bond only through withdrawal after notice, a court slash paid to the claimant, or succession to the heir.",
              "No bond can be withdrawn or inherited while a claim against the agent is open.",
              "Slashed collateral is paid in full to the claimant. The protocol takes no fee.",
            ].map((t, i) => (
              <li key={i} className="grid grid-cols-[44px_1fr] gap-3 py-3.5">
                <span className="font-display text-[20px] text-ink-faint">{["I", "II", "III", "IV", "V"][i]}</span>
                <span className="text-[15px] leading-snug text-ink-soft">{t}</span>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h2 className="font-display text-[32px] leading-none">Verifying the official address</h2>
          <ol className="mt-6 divide-y divide-rule border-y border-rule">
            {[
              "The official address is published on this page only. Treat addresses shared elsewhere as unverified.",
              "Check that the Bond, Arena and Court contracts listed in the documentation report the same token address.",
              `Confirm the address on the ${network.name} explorer before approving or transferring any amount.`,
            ].map((t, i) => (
              <li key={i} className="grid grid-cols-[44px_1fr] gap-3 py-3.5">
                <span className="font-mono text-[12px] pt-1 text-amber">{String(i + 1).padStart(2, "0")}</span>
                <span className="text-[15px] leading-snug text-ink-soft">{t}</span>
              </li>
            ))}
          </ol>
          <Suspense fallback={<div className="mt-10 h-[150px] animate-pulse rounded-[6px] border border-rule" />}>
            <WiringCheck chain={chain} />
          </Suspense>
        </div>
      </section>
    </>
  );
}
