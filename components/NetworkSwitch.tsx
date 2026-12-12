"use client";

import { useEffect, useRef, useState } from "react";
import { CHAIN_COOKIE, multiChain, type ChainKey } from "@/lib/chain";
import { useNet } from "@/lib/net-client";
import { PUBLIC_NETWORKS } from "@/lib/networks";

/**
 * Moves the visitor to another network. Every network keeps its own registry, so agent
 * numbers do not carry across: a dossier opens that network's archive instead. The page
 * reloads so every reading comes from the new chain.
 */
function switchTo(key: ChainKey) {
  document.cookie = `${CHAIN_COOKIE}=${key}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  const [, first = ""] = window.location.pathname.split("/");
  window.location.assign(first ? `/${first}` : "/");
}

/** The network names with their chain ids; used in the header menu and the mobile index. */
export function NetworkList() {
  const { network } = useNet();
  return (
    <>
      <p className="px-3 pb-2 pt-1.5 font-sc text-[11px] text-ink-faint">Registry network</p>
      <ul className="divide-y divide-rule border-t border-rule">
        {PUBLIC_NETWORKS.map((n) => {
          const here = n.key === network.key;
          const row = (
            <>
              <span className="flex items-center justify-between gap-3">
                <span className="font-display text-[19px] leading-tight">{n.name}</span>
                {here ? (
                  <span className="font-sc text-[10px] text-amber">reading now</span>
                ) : (
                  <span aria-hidden className="text-ink-faint transition-transform group-hover:translate-x-1">→</span>
                )}
              </span>
              <span className="mt-0.5 block font-mono text-[11px] text-ink-faint">
                chain {n.chain.id} · gas {n.native}
              </span>
            </>
          );
          return (
            <li key={n.key}>
              {here ? (
                <div aria-current="true" className="border-l-2 border-amber px-3 py-2.5">
                  {row}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => switchTo(n.key as ChainKey)}
                  className="group block w-full border-l-2 border-transparent px-3 py-2.5 text-left transition-colors hover:border-amber/50 hover:bg-ground"
                >
                  {row}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="px-3 pb-1 pt-2.5 text-[12px] leading-snug text-ink-faint">Each network keeps its own registry, bonds and records.</p>
    </>
  );
}

export function NetworkSwitch({ className = "" }: { className?: string }) {
  const { network } = useNet();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  // a local or testnet build has nowhere to switch to
  if (!multiChain) return null;

  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={`Network: ${network.name}. Switch network`}
        className="btn-line btn-sm"
      >
        <span className="h-[6px] w-[6px] rounded-full bg-print/80 shadow-[0_0_6px_rgba(233,241,244,0.6)]" aria-hidden />
        {network.name}
        <svg width="9" height="6" viewBox="0 0 9 6" aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="M1 1l3.5 3.5L8 1" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      </button>

      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-40 w-[min(300px,calc(100vw-40px))] rounded-[3px] border border-rule bg-ground-2 p-2 shadow-[0_24px_48px_-20px_rgba(2,10,22,0.95)]">
          <NetworkList />
        </div>
      )}
    </div>
  );
}
