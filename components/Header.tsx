"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Mark, Wordmark } from "./Mark";
import { multiChain, social } from "@/lib/chain";
import { useNet } from "@/lib/net-client";
import { TelegramMark, XMark } from "./Social";
import { NetworkList, NetworkSwitch } from "./NetworkSwitch";

export { Mark };

const drawersFor = (networkName: string, tokenLive: boolean) => [
  { href: "/archive", name: "The Archive", latin: "collectio", note: `All registered agents, read directly from ${networkName}.` },
  { href: "/field", name: "Agents in the field", latin: "in agro", note: "Every ERC-8004 agent on Robinhood Chain, and which are on file." },
  { href: "/check", name: "Check an agent", latin: "inspectio", note: "Look up any wallet before you trust it." },
  { href: "/ranks", name: "Register of merit", latin: "ordo meriti", note: "Agents ranked by score, bond, arena wins and record." },
  { href: "/keeper", name: "Keeper's desk", latin: "custodia", note: "Heartbeats, succession, bonds and mandate vaults." },
  { href: "/arena", name: "The Arena", latin: "certamen", note: "Sealed forecasts under identical terms." },
  { href: "/court", name: "The Court", latin: "iudicium", note: "Claims adjudicated by a staked jury." },
  { href: "/method", name: "How a grade is made", latin: "ratio", note: "The clerk's formula in full, and how to recompute any grade." },
  { href: "/docs", name: "Documentation", latin: "methodus", note: "Runner kit, scoring methodology and contracts." },
  { href: "/log", name: "Builder log", latin: "acta", note: "What the team ships, read from the public repository." },
  { href: "/faq", name: "Questions", latin: "quaestiones", note: "Plain answers on filing, heartbeats, bonds, the court and the token." },
  // the token drawer appears only once $ZOIRYN is live
  ...(tokenLive ? [{ href: "/token", name: "$ZOIRYN", latin: "pignus", note: "The collateral asset of the registry." }] : []),
];

export function Header() {
  const { network, isTestnet, tokenLive } = useNet();
  const drawers = drawersFor(network.name, tokenLive);
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState("");
  const router = useRouter();

  // "/" opens search from anywhere, unless the visitor is typing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      setOpen(false);
      router.push("/search");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [router]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header className="relative z-30">
      <div className="mx-auto flex max-w-[1320px] items-center justify-between px-5 py-5 md:px-10">
        <div className="flex items-center gap-3">
          <Link href="/" aria-label="ZOIRYN, home" onClick={() => setOpen(false)}>
            <Wordmark />
          </Link>
          {isTestnet && <span className="stamp text-[10px] !border-seal/60 !bg-seal/10 !text-seal">Testnet</span>}
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <NetworkSwitch className="hidden lg:block" />
          {tokenLive && (
            <Link href="/token" className="btn-line btn-sm hidden sm:inline-flex" onClick={() => setOpen(false)}>
              <span className="h-[6px] w-[6px] rounded-full bg-amber shadow-[0_0_8px_rgba(224,168,58,0.8)]" aria-hidden />
              $ZOIRYN
            </Link>
          )}
          {social.x && (
            <a href={social.x} target="_blank" rel="noreferrer" aria-label="ZOIRYN on X" title="ZOIRYN on X" className="btn-line btn-sm btn-icon">
              <XMark />
            </a>
          )}
          {social.telegramBot && (
            <a
              href={`https://t.me/${social.telegramBot}`}
              target="_blank"
              rel="noreferrer"
              aria-label="ZOIRYN alerts on Telegram"
              title="ZOIRYN alerts on Telegram"
              className="btn-line btn-sm btn-icon hidden sm:inline-flex"
            >
              <TelegramMark />
            </a>
          )}
          <Link href="/search" aria-label="Search" title="Search ( / )" className="btn-line btn-sm btn-icon" onClick={() => setOpen(false)}>
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
              <circle cx="7" cy="7" r="4.8" />
              <path d="M10.6 10.6 14 14" />
            </svg>
          </Link>
          <button
            onClick={() => {
              setPath(window.location.pathname);
              setOpen((o) => !o);
            }}
            aria-expanded={open}
            aria-controls="catalogue"
            className="btn-line btn-sm"
          >
            <span className="grid grid-cols-3 gap-[3px]" aria-hidden>
              {Array.from({ length: 6 }).map((_, i) => (
                <span key={i} className={`h-[5px] w-[7px] rounded-[1px] border transition-colors ${open ? "border-amber bg-amber" : "border-current"}`} />
              ))}
            </span>
            {open ? "Close" : "Index"}
          </button>
          <Link href="/file" className="btn-ink btn-sm hidden sm:inline-flex">
            File an agent
          </Link>
        </div>
      </div>

      {open && (
        <div id="catalogue" role="dialog" aria-modal="true" aria-label="Catalogue" className="fixed inset-0 z-50 overflow-y-auto bg-ground-deep/[0.98] backdrop-blur-sm">
          <div className="mx-auto max-w-[1320px] px-5 pb-10 md:px-10">
            <div className="flex items-center justify-between py-5">
              <Link href="/" aria-label="ZOIRYN, home" onClick={() => setOpen(false)}>
                <Wordmark />
              </Link>
              <button
                onClick={() => setOpen(false)}
                autoFocus
                className="btn-amber btn-sm"
              >
                Close <span aria-hidden>×</span>
              </button>
            </div>
            <div className="double-rule mb-8" />
            <form action="/search" method="get" role="search" onSubmit={() => setOpen(false)} className="mb-10 flex max-w-[720px] gap-3">
              <label htmlFor="catalogue-q" className="sr-only">
                Search ZOIRYN
              </label>
              <input
                id="catalogue-q"
                name="q"
                type="search"
                required
                spellCheck={false}
                autoComplete="off"
                maxLength={120}
                placeholder="Search: number, 0x… or name"
                className="min-w-0 flex-1 rounded-[4px] border border-[rgba(233,241,244,0.28)] bg-[rgba(3,12,24,0.45)] px-4 py-2.5 font-mono text-[14px] text-ink placeholder:text-ink-faint focus:border-amber focus:outline-none"
              />
              <button type="submit" className="btn-line btn-sm">
                Search
              </button>
            </form>
            <p className="font-sc text-[12px] text-ink-faint">Index</p>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {drawers.map((d, i) => {
                const here = path === d.href || path.startsWith(d.href + "/");
                return (
                  <li key={d.href} className="rise" style={{ animationDelay: `${i * 45}ms` }}>
                    <Link
                      href={d.href}
                      onClick={() => setOpen(false)}
                      className="group relative block overflow-hidden rounded-[3px] border border-rule bg-ground-2 px-6 pb-8 pt-6 transition-colors hover:border-amber/60"
                    >
                      <span className={`block rounded-[2px] border px-4 py-3 transition-colors ${here ? "border-amber" : "border-amber/40 group-hover:border-amber"}`}>
                        <span className="block font-display text-[26px] leading-tight">{d.name}</span>
                        <span className="block font-display text-[15px] italic text-ink-soft">{d.latin}</span>
                      </span>
                      <span className="mt-4 block text-[14px] leading-snug text-ink-soft">{d.note}</span>
                      <span
                        className="absolute bottom-3 left-1/2 h-[7px] w-14 -translate-x-1/2 rounded-b-full border border-t-0 border-amber/60 transition-transform group-hover:translate-y-[2px]"
                        aria-hidden
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3 sm:hidden">
              <Link href="/file" onClick={() => setOpen(false)} className="btn-ink">
                File an agent <span aria-hidden>→</span>
              </Link>
              {social.telegramBot && (
                <a href={`https://t.me/${social.telegramBot}`} target="_blank" rel="noreferrer" className="btn-line">
                  <TelegramMark /> Alerts on Telegram
                </a>
              )}
            </div>
            {multiChain && (
              <div className="mt-8 max-w-[420px] rounded-[3px] border border-rule bg-ground-2 p-2 lg:hidden">
                <NetworkList />
              </div>
            )}
          </div>
        </div>
      )}
      <div className="mx-auto max-w-[1320px] px-5 md:px-10">
        <div className="double-rule" />
      </div>
    </header>
  );
}
