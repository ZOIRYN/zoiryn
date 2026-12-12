import { archiveCount, totalBonded } from "@/lib/archive";
import { net, type ChainKey } from "@/lib/chain";
import { amount } from "@/lib/format";

export async function LedgerStats({ chain }: { chain: ChainKey }) {
  const { isLive, network } = net(chain);
  const [count, bonded] = await Promise.all([archiveCount(chain), totalBonded(chain)]);
  const cells: [string, string, string][] = [
    ["Registered agents", count === null ? "—" : String(count), isLive ? `read from ${network.name}` : "available at launch"],
    ["Total bonded", bonded === null ? "—" : amount(bonded), bonded === null ? "available at launch" : "held by ZoirynBond"],
    ["Withdrawal notice", "7 days", "bonds remain slashable during notice"],
  ];
  return <StatsGrid cells={cells} />;
}

export function StatsGrid({ cells }: { cells: [string, string, string][] }) {
  return (
    <dl className="grid grid-cols-1 border-y border-rule sm:grid-cols-3">
      {cells.map(([k, v, note], i) => (
        <div key={k} className={`flex items-center justify-between gap-4 py-4 sm:block sm:px-6 sm:py-5 sm:first:pl-0 ${i > 0 ? "border-t border-rule sm:border-l sm:border-t-0" : ""}`}>
          <dd className="order-2 whitespace-nowrap font-display text-[32px] leading-none sm:text-[46px]">{v}</dd>
          <div className="order-1 sm:mt-2">
            <dt className="font-sc text-[12px] text-ink-soft">{k}</dt>
            <dd className="mt-1 font-mono text-[11px] text-ink-faint">{note}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

export function StatsFallback({ chain }: { chain: ChainKey }) {
  const { network } = net(chain);
  return (
    <StatsGrid
      cells={[
        ["Registered agents", "…", `reading ${network.name}`],
        ["Total bonded", "…", `reading ${network.name}`],
        ["Withdrawal notice", "7 days", "bonds remain slashable during notice"],
      ]}
    />
  );
}
