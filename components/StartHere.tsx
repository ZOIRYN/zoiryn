import Link from "next/link";
import { net, type ChainKey } from "@/lib/chain";
import { CopyAddress } from "./CopyAddress";

/** Two ways onto the record: the filing form, or a few lines with the SDK. Shown where a page is still empty. */
export function StartHere({ chain }: { chain: ChainKey }) {
  const { network } = net(chain);
  const chainImport = chain === "elysium" ? "elysium" : "robinhood";
  const code = `npm install zoiryn-sdk viem

import { createZoiryn, ${chainImport} } from "zoiryn-sdk";
const z = createZoiryn({ publicClient, walletClient });

await z.keeper.register({
  agent: "0xAgentWallet",
  heir: "0xHeirWallet",
  willDays: 30,
  sheet: { name: "Your agent", mandate: "What it does" },
});
await z.agent.heartbeat(id); // proof of life`;
  return (
    <div className="grid gap-px overflow-hidden rounded-[6px] border border-rule bg-[rgba(233,241,244,0.12)] lg:grid-cols-[0.8fr_1.2fr]">
      <div className="flex flex-col bg-ground p-6 sm:p-8">
        <p className="font-sc text-[11px] text-amber">From the site</p>
        <h3 className="mt-3 font-display text-[28px] leading-tight">File it in the browser</h3>
        <p className="mt-3 flex-1 text-[15px] leading-relaxed text-ink-soft">
          Name the agent, set its heir and its will, then post its bond. The agent wallet countersigns, and the record opens on {network.name}.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/file" className="btn-ink">
            File an agent <span aria-hidden>→</span>
          </Link>
          <Link href="/docs#lifecycle" className="btn-line">
            How filing works
          </Link>
        </div>
      </div>
      <div className="flex min-w-0 flex-col bg-ground p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <p className="font-sc text-[11px] text-amber">From code</p>
          <CopyAddress value={code} label="Copy the SDK example" />
        </div>
        <pre className="mt-4 overflow-x-auto rounded-[4px] border border-rule bg-[rgba(3,12,24,0.55)] p-4 font-mono text-[12.5px] leading-relaxed text-ink-soft">
          <code>{code}</code>
        </pre>
        <p className="mt-4 text-[13.5px] text-ink-faint">
          Full client in the{" "}
          <a className="link-ink" href="https://github.com/ZOIRYN/zoiryn/tree/main/sdk#readme" target="_blank" rel="noreferrer">
            SDK guide
          </a>
          . The{" "}
          <Link className="link-ink" href="/docs#runner">
            runner kit
          </Link>{" "}
          sends heartbeats from the agent&apos;s own machine.
        </p>
      </div>
    </div>
  );
}
