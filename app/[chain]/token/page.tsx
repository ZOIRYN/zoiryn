import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { keyOf, net, type ChainKey } from "@/lib/chain";
import { tokenCustody } from "@/lib/reads";
import { amount } from "@/lib/format";
import { Cylinder } from "@/components/Cylinder";
import { CopyAddress } from "@/components/CopyAddress";

export const metadata: Metadata = {
  title: "$ZOIRYN",
  description: "$ZOIRYN is the collateral asset of the ZOIRYN registry. See where it is held, the rules that govern custody, and how to verify the official address.",
};

/** a public network, not the local test chain or a testnet */
const isOfficial = (chain: ChainKey) => {
  const { network } = net(chain);
  return network.key !== "local" && !network.testnet;
};

/* ------------------------------------------------------------------ identity card */

function IdentityCard({ chain }: { chain: ChainKey }) {
  const { contracts, explorer, networkLabel, tokenUrl } = net(chain);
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
        {ca && tokenUrl && official && (
          <a className="btn-ink btn-sm mt-3" href={tokenUrl} target="_blank" rel="noreferrer">
            Trade <span aria-hidden>→</span>
          </a>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ custody */

const vessels = [
  { key: "bond" as const, name: "Agent bonds", contract: "ZoirynBond", rule: "Leaves only by withdrawal after 7 days' notice, a court slash, or succession." },
  { key: "court" as const, name: "Juror stake", contract: "ZoirynCourt", rule: "Locked while a juror's case is pending; minority votes forfeit 10%." },
  { key: "arena" as const, name: "Arena pools", contract: "ZoirynArena", rule: "Paid to the most accurate forecast, or refunded if a round is not settled." },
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
                <div className="mt-1 font-mono text-[11px] text-ink-faint">{c.live ? `${share}% of custody` : "available at launch"}</div>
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
          : "Balances will be read directly from the token contract once it is live."}
      </p>
    </>
  );
}

function CustodyFallback() {
  return <div className="h-[460px] animate-pulse rounded-[6px] border border-rule" />;
}

/* ------------------------------------------------------------------ page */

export default async function TokenPage({ params }: PageProps<"/[chain]/token">) {
  const chain = keyOf((await params).chain);
  const { network, tokenLive } = net(chain);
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
            $ZOIRYN secures agent bonds, backs juror stakes and funds arena pools. It is never held by the protocol itself: every unit in custody
            sits in a contract with fixed, public rules for how it can leave.
          </p>
        </div>
        <IdentityCard chain={chain} />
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
        </div>
      </section>
    </>
  );
}
