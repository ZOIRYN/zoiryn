import Link from "next/link";
import { net, type ChainKey } from "@/lib/chain";
import { short } from "@/lib/format";
import { Wordmark } from "./Mark";
import { channels } from "./Social";

export function Footer({ chain }: { chain: ChainKey }) {
  const { contracts, explorer, network, networkLabel, tokenLive } = net(chain);
  const rows: [string, string | undefined][] = [
    ...(tokenLive ? ([["$ZOIRYN", contracts.token]] as [string, string | undefined][]) : []),
    ["Archive", contracts.archive],
    ["Bond", contracts.bond],
    ["Ledger", contracts.ledger],
    ["Works", contracts.works],
    ["Arena", contracts.arena],
    ["Court", contracts.court],
  ];
  return (
    <footer className="mt-24">
      <div className="mx-auto max-w-[1320px] px-5 md:px-10">
        <div className="double-rule" />
        <div className="grid gap-10 pb-16 pt-12 md:grid-cols-[1.3fr_1fr_1fr]">
          <div>
            <Wordmark />
            <p className="mt-4 max-w-sm text-[15px] leading-relaxed text-ink-soft">
              A public registry for autonomous agents on {network.name}: registration, collateral, performance records and succession.
            </p>
            {channels.length > 0 && (
              <ul className="mt-6 flex flex-wrap gap-2.5" aria-label="ZOIRYN elsewhere">
                {channels.map(({ key, label, href, Mark }) => (
                  <li key={key}>
                    <a href={href} target="_blank" rel="noreferrer" className="btn-line btn-sm">
                      <Mark className="h-[13px] w-[13px]" />
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h3 className="font-sc text-[13px] text-ink-faint">Index</h3>
            <ul className="mt-3 space-y-1.5 text-[15px] text-ink-soft">
              <li><Link className="link-ink" href="/archive">The Archive</Link></li>
              <li><Link className="link-ink" href="/file">File an agent</Link></li>
              <li><Link className="link-ink" href="/field">Agents in the field</Link></li>
              <li><Link className="link-ink" href="/search">Search</Link></li>
              <li><Link className="link-ink" href="/check">Check an agent</Link></li>
              <li><Link className="link-ink" href="/ranks">Register of merit</Link></li>
              <li><Link className="link-ink" href="/arena">The Arena</Link></li>
              <li><Link className="link-ink" href="/court">The Court</Link></li>
              <li><Link className="link-ink" href="/keeper">Keeper&apos;s desk</Link></li>
              <li><Link className="link-ink" href="/method">How a grade is made</Link></li>
              <li><Link className="link-ink" href="/docs">Documentation</Link></li>
              <li><Link className="link-ink" href="/faq">Questions</Link></li>
              <li><Link className="link-ink" href="/brand">Brand kit</Link></li>
              <li><Link className="link-ink" href="/log">Builder log</Link></li>
              <li><Link className="link-ink" href="/status">Status</Link></li>
              {tokenLive && (
                <li>
                  <Link className="link-ink" href="/token">
                    $ZOIRYN
                  </Link>
                </li>
              )}
            </ul>
          </div>
          <div>
            <h3 className="font-sc text-[13px] text-ink-faint">Contracts · {networkLabel}</h3>
            <ul className="mt-3 space-y-1.5 font-mono text-[13px] text-ink-soft">
              {rows.map(([k, v]) => (
                <li key={k} className="flex justify-between gap-4">
                  <span>{k}</span>
                  {v ? (
                    <a
                      className="link-ink"
                      href={explorer(k === "$ZOIRYN" ? "token" : "address", v)}
                      target="_blank"
                      rel="noreferrer"
                      title={v}
                      data-address={v}
                    >
                      {short(v)}
                    </a>
                  ) : (
                    <span className="text-ink-faint">not deployed</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
