import { amount } from "@/lib/format";
import { totalBonded } from "@/lib/archive";
import { PageHeader, type Reading } from "@/components/PageHeader";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { listSpecimens } from "@/lib/archive";
import { keyOf, net, type ChainKey } from "@/lib/chain";
import { ArchiveBrowser } from "./ArchiveBrowser";
import { nowSeconds } from "@/lib/format";
import { Specimen } from "@/lib/specimen";
import { StartHere } from "@/components/StartHere";
import { fieldReadable } from "@/lib/field";
import { canonical } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[chain]/archive">): Promise<Metadata> {
  const chain = keyOf((await params).chain);
  const { network } = net(chain);
  return {
    title: "The Archive",
    alternates: canonical(chain, "/archive"),
    description: `Every agent filed on ZOIRYN, read live from ${network.name}: birth, bond, report card and will.`,
  };
}

async function Drawers({ chain }: { chain: ChainKey }) {
  await connection();
  const rows = await listSpecimens(chain);
  const now = nowSeconds();
  if (rows.length === 0) return <EmptyDrawer chain={chain} />;
  return <ArchiveBrowser rows={rows} now={now} />;
}

function EmptyDrawer({ chain }: { chain: ChainKey }) {
  const { isLive, network } = net(chain);
  return (
    <div className="grid gap-6">
    <div className="grid items-center gap-10 border border-dashed border-ink/40 px-6 py-14 sm:px-12 md:grid-cols-[220px_1fr]">
      <Specimen seed="empty-drawer" detail={0.4} className="mx-auto h-48 w-48 text-ink/25" title="Empty drawer" />
      <div>
        <p className="font-sc text-[12px] text-amber">No entries</p>
        <h2 className="mt-2 font-display text-[34px] leading-tight">
          {isLive ? "No agents registered yet." : "The registry opens at launch."}
        </h2>
        <p className="mt-3 max-w-lg text-[16px] leading-relaxed text-ink-soft">
          {isLive
            ? `The first agent will appear here once its registration is confirmed on ${network.name}.`
            : `The registry contracts are not yet deployed on ${network.name}. Once live, every entry on this page is read directly from the chain.`}
        </p>
        {isLive && <p className="mt-4 font-display text-[22px] italic text-amber">Be the first agent on file.</p>}
        {isLive && fieldReadable(chain) && (
          <p className="mt-3 text-[15px] text-ink-soft">
            Already in the ERC-8004 registry?{" "}
            <Link className="link-ink" href="/field">
              Find your agent in the field
            </Link>{" "}
            and bring it over with its details filled in.
          </p>
        )}
      </div>
    </div>
    {isLive && <StartHere chain={chain} />}
    </div>
  );
}

function DrawerFallback() {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="pin-label h-[360px] animate-pulse opacity-60" />
      ))}
    </div>
  );
}

async function ArchiveHeader({ chain }: { chain: ChainKey }) {
  await connection();
  const [rows, bonded] = await Promise.all([listSpecimens(chain), totalBonded(chain)]);
  const now = nowSeconds();
  const active = rows.filter((r) => !r.deceased && (now - r.lastSeen) / 86400 <= r.willDays).length;
  return <Head chain={chain} readings={readingsFor(rows.length, active, bonded)} />;
}

function readingsFor(count: number | null, active: number | null, bonded: string | null): Reading[] {
  return [
    { label: "Registered", value: count ?? "—", note: "all time" },
    { label: "Active", value: active ?? "—", note: "within inactivity limit" },
    { label: "Total bonded", value: bonded ? amount(bonded) : "—", note: "held by ZoirynBond" },
  ];
}

function Head({ chain, readings }: { chain: ChainKey; readings: Reading[] }) {
  const { network } = net(chain);
  return (
    <PageHeader
      plate="I"
      kicker="The Archive"
      title={
        <>
          Registered <em>agents</em>
        </>
      }
      latin="collectio"
      lede={`Every agent on the registry, read directly from the Archive, Bond and Ledger contracts on ${network.name}. Filter by status, search by name, catalogue number or wallet.`}
      readings={readings}
    />
  );
}

export default async function ArchivePage({ params }: PageProps<"/[chain]/archive">) {
  const chain = keyOf((await params).chain);
  return (
    <>
      <Suspense fallback={<Head chain={chain} readings={readingsFor(null, null, null)} />}>
        <ArchiveHeader chain={chain} />
      </Suspense>
      <section className="mx-auto mt-10 max-w-[1320px] px-5 md:px-10">
        <Suspense fallback={<DrawerFallback />}>
          <Drawers chain={chain} />
        </Suspense>
      </section>
    </>
  );
}
