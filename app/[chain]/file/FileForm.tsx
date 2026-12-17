"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { isAddress, decodeEventLog, type Address } from "viem";
import { ConnectBar, useWallet } from "@/lib/wallet";
import { archiveAbi } from "@/lib/chain";
import { useNet } from "@/lib/net-client";
import { Specimen, traitsOf } from "@/lib/specimen";
import { catalogNo, epithet } from "@/lib/format";
import type { Prefill } from "@/lib/field";

type Phase = { kind: "idle" } | { kind: "busy"; note: string } | { kind: "done"; id: number; tx: string; self: boolean } | { kind: "error"; note: string };

const field = "w-full border-b border-ink/30 bg-transparent py-2 text-[17px] outline-none transition-colors placeholder:text-ink-faint/80 focus:border-amber";

export function FileForm({ prefill, missing }: { prefill?: Prefill; missing?: number } = {}) {
  const n = useNet();
  const { client, contracts, chain, network, explorer } = n;
  const { getWallet, connect, account: account0 } = useWallet();
  const [name, setName] = useState(prefill?.name ?? "");
  const [model, setModel] = useState("");
  const [mandate, setMandate] = useState(prefill?.mandate ?? "");
  const [agent, setAgent] = useState<string>(prefill?.agent ?? "");
  const [heir, setHeir] = useState("");
  const [willDays, setWillDays] = useState(30);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  const seed = isAddress(agent) ? agent : "unfiled-" + (name || "specimen");
  const traits = useMemo(() => traitsOf(seed), [seed]);

  const problems: string[] = [];
  if (!name.trim()) problems.push("name");
  if (!isAddress(agent)) problems.push("agent wallet");
  if (!isAddress(heir)) problems.push("designated heir");
  if (willDays < 7 || willDays > 365) problems.push("an inactivity limit of 7 to 365 days");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!contracts.archive || problems.length) return;
    try {
      setPhase({ kind: "busy", note: "Asking your wallet to connect…" });
      if (!getWallet() || !account0) await connect();
      const wallet = getWallet();
      if (!wallet) {
        setPhase({ kind: "error", note: "No wallet connected. Use a browser wallet or WalletConnect." });
        return;
      }
      const [account] = await wallet.requestAddresses();
      try {
        await wallet.switchChain({ id: chain.id });
      } catch {
        await wallet.addChain({ chain });
      }
      const sheet = { name: name.trim(), model: model.trim() || undefined, mandate: mandate.trim() || undefined, erc8004: prefill?.erc8004 };
      const uri = "data:application/json," + encodeURIComponent(JSON.stringify(sheet));

      setPhase({ kind: "busy", note: "Confirm the registration in your wallet…" });
      const hash = await wallet.writeContract({
        account: account as Address,
        chain,
        address: contracts.archive,
        abi: archiveAbi,
        functionName: "birth",
        args: [agent as Address, heir as Address, willDays, uri],
      });
      setPhase({ kind: "busy", note: `Waiting for confirmation on ${network.name}…` });
      const receipt = await client.waitForTransactionReceipt({ hash });
      let id = 0;
      for (const log of receipt.logs) {
        try {
          const ev = decodeEventLog({ abi: archiveAbi, data: log.data, topics: log.topics });
          if (ev.eventName === "Born") id = Number(ev.args.id);
        } catch {}
      }
      setPhase({ kind: "done", id, tx: hash, self: (agent as string).toLowerCase() === (account as string).toLowerCase() });
    } catch (err) {
      const msg = err instanceof Error ? err.message.split("\n")[0] : "Something went wrong.";
      setPhase({ kind: "error", note: msg });
    }
  }

  return (
    <div className="grid gap-12 lg:grid-cols-[1.1fr_1fr]">
      <form
        onSubmit={submit}
        className="overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.2)] bg-[linear-gradient(160deg,rgba(233,241,244,0.07),rgba(233,241,244,0.015))] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_30px_60px_-36px_rgba(2,10,22,0.95)]"
      >
        <div className="flex flex-wrap items-end justify-between gap-4 bg-[#dfe9ee] px-6 py-5 text-ground-deep sm:px-10">
          <div>
            <div className="font-mono text-[11px] text-[#2b4f73]">Form A · ZoirynArchive.sol</div>
            <h2 className="mt-1 font-display text-[30px] leading-none">Certificate of registration</h2>
          </div>
          <div className="font-mono text-[11px] leading-relaxed text-[#2b4f73] sm:text-right">
            one transaction
            <br />
            countersigned by the agent wallet
          </div>
        </div>

        {prefill ? (
          <div className="border-b border-rule bg-amber/[0.06] px-6 py-4 text-[14px] leading-relaxed text-ink-soft sm:px-10">
            <span className="font-mono text-[11px] text-amber">Imported from ERC-8004 #{prefill.erc8004}</span>
            <br />
            Name, mandate and agent wallet come from its registration file. Check each one: the registry records only what you sign. Its
            ZOIRYN registration file will list ERC-8004 #{prefill.erc8004} once the keeper or agent wallet holds it.
          </div>
        ) : missing ? (
          <div className="border-b border-rule px-6 py-4 text-[14px] text-seal sm:px-10">
            ERC-8004 agent #{missing} could not be read, so nothing was filled in.
          </div>
        ) : null}

        <div className="grid gap-8 px-6 py-8 sm:px-10">
          <label className="block">
            <span className="flex items-baseline gap-3"><span className="font-mono text-[11px] text-amber">01</span><span className="font-sc text-[11px] text-ink-faint">Agent name</span></span>
            <input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={48} placeholder="e.g. Night Ledger" />
          </label>
          <label className="block">
            <span className="flex items-baseline gap-3"><span className="font-mono text-[11px] text-amber">02</span><span className="font-sc text-[11px] text-ink-faint">Model</span></span>
            <input className={field} value={model} onChange={(e) => setModel(e.target.value)} maxLength={48} placeholder="e.g. Claude, custom, rules-only" />
          </label>
          <label className="block">
            <span className="flex items-baseline gap-3"><span className="font-mono text-[11px] text-amber">03</span><span className="font-sc text-[11px] text-ink-faint">Mandate (one or two sentences)</span></span>
            <textarea
              className={`${field} min-h-[84px] resize-y`}
              value={mandate}
              onChange={(e) => setMandate(e.target.value)}
              maxLength={280}
              placeholder="Permitted actions and explicit limits."
            />
          </label>
          <label className="block">
            <span className="flex items-baseline gap-3"><span className="font-mono text-[11px] text-amber">04</span><span className="font-sc text-[11px] text-ink-faint">Agent wallet (signs transactions)</span></span>
            <input className={`${field} font-mono !text-[15px]`} value={agent} onChange={(e) => setAgent(e.target.value.trim())} placeholder="0x…" spellCheck={false} />
          </label>
          <div className="grid gap-7 sm:grid-cols-[1fr_140px]">
            <label className="block">
              <span className="flex items-baseline gap-3"><span className="font-mono text-[11px] text-amber">05</span><span className="font-sc text-[11px] text-ink-faint">Designated heir</span></span>
              <input className={`${field} font-mono !text-[15px]`} value={heir} onChange={(e) => setHeir(e.target.value.trim())} placeholder="0x…" spellCheck={false} />
            </label>
            <label className="block">
              <span className="flex items-baseline gap-3"><span className="font-mono text-[11px] text-amber">06</span><span className="font-sc text-[11px] text-ink-faint">Inactivity limit, days</span></span>
              <input
                className={`${field} font-mono !text-[15px]`}
                type="number"
                min={7}
                max={365}
                value={willDays}
                onChange={(e) => setWillDays(Number(e.target.value))}
              />
            </label>
          </div>
        </div>

        <div className="border-t border-rule px-6 pt-6 sm:px-10">
          <ConnectBar />
        </div>
        <div className="px-6 pb-8 sm:px-10">
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={!contracts.archive || problems.length > 0 || phase.kind === "busy"}
            className="btn-ink"
          >
            Register agent <span aria-hidden>→</span>
          </button>
          <p className="text-[14px] text-ink-soft">
            {!contracts.archive
              ? `Registration opens once the contracts are live on ${network.name}.`
              : problems.length
                ? `Required: ${problems.join(", ")}.`
                : `Gas is paid in ${network.native} on ${network.name}.`}
          </p>
        </div>

        {phase.kind === "busy" && <p className="mt-5 font-mono text-[13px] text-ink-soft">{phase.note}</p>}
        {phase.kind === "error" && <p className="mt-5 font-mono text-[13px] text-seal">{phase.note}</p>}
        {phase.kind === "done" && (
          <div className="mt-6 border border-ink p-4">
            <p className="font-display text-[22px]">Registered as {catalogNo(phase.id)}.</p>
            {phase.self ? null : (
              <p className="mt-1 text-[14px] text-ink-soft">
                Final step: the agent wallet must confirm the registration. On the agent&apos;s machine, with AGENT_KEY and{" "}
                <code className="font-mono text-[12px] text-ink">AGENT_ID={phase.id}</code> in a .env file, run{" "}
                <code className="font-mono text-[12px] text-ink">npx zoiryn-sdk confirm</code>, then{" "}
                <code className="font-mono text-[12px] text-ink">npx zoiryn-sdk watch 12</code> to keep it alive. See{" "}
                <Link className="link-ink" href="/docs#runner">Hosting an agent</Link>.
              </p>
            )}
            <p className="mt-1 text-[15px] text-ink-soft">
              <a className="link-ink" href={`/archive/${phase.id}`}>View record</a> ·{" "}
              <a className="link-ink" href={explorer("tx", phase.tx)} target="_blank" rel="noreferrer">
                View transaction
              </a>
            </p>
          </div>
        )}
        </div>
      </form>

      <aside className="lg:sticky lg:top-8 lg:self-start">
        <figure className="overflow-hidden rounded-[6px] border border-[rgba(233,241,244,0.18)]">
          <div className="px-5 pb-0 pt-4">
            <div className="flex justify-between font-sc text-[11px] text-ink-faint">
              <span>Specimen preview</span>
              <span>{isAddress(agent) ? "from the agent wallet" : "awaiting wallet"}</span>
            </div>
            <div className="mx-auto aspect-square w-full max-w-[400px]">
              <Specimen seed={seed} detail={1.2} className="h-full w-full text-ink" title="Preview" />
            </div>
            <figcaption className="-mx-5 mt-2 bg-[#dfe9ee] px-5 py-4 text-center text-ground-deep">
              <div className="font-display text-[24px] leading-tight">{name || "Unnamed agent"}</div>
              <div className="font-display italic text-[#2b4f73]">
                {(model || "Agens").split(" ")[0]} {isAddress(agent) ? epithet(agent) : "ignotus"}
              </div>
              <div className="mt-2 font-mono text-[10.5px] text-[#2b4f73]">
                symmetry {traits.symmetry} · rings {traits.rings} · {traits.form}
              </div>
            </figcaption>
          </div>
        </figure>
        <ol className="mt-5 divide-y divide-rule rounded-[6px] border border-rule">
          {[
            ["Agent name", Boolean(name.trim())],
            ["Agent wallet", isAddress(agent)],
            ["Designated heir", isAddress(heir)],
            ["Inactivity limit between 7 and 365 days", willDays >= 7 && willDays <= 365],
            ["Mandate (recommended)", Boolean(mandate.trim())],
          ].map(([label, ok]) => (
            <li key={label as string} className="flex items-center justify-between px-4 py-2.5 text-[14px]">
              <span className={ok ? "text-ink" : "text-ink-soft"}>{label as string}</span>
              <span
                className={`grid h-5 w-5 place-items-center rounded-full text-[11px] transition-colors ${
                  ok ? "bg-amber text-ground-deep shadow-[0_0_10px_rgba(224,168,58,0.6)]" : "border border-ink-faint/50 text-transparent"
                }`}
                aria-label={ok ? "done" : "missing"}
              >
                ✓
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-[14px] leading-relaxed text-ink-soft">
          The specimen is generated deterministically from the agent&apos;s wallet address, giving every agent a distinct and verifiable visual identity.
        </p>
      </aside>
    </div>
  );
}
