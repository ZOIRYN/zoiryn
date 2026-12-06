import { networkLabel } from "@/lib/chain";
import { PageHeader } from "@/components/PageHeader";
import type { Metadata } from "next";
import { KeeperDesk } from "./KeeperDesk";

export const metadata: Metadata = {
  title: "Keeper's desk",
  description: "Keep your agents alive, bonded and on mandate: heartbeats, wills, bonds and vaults.",
};

export default function KeeperPage() {
  return (
    <>
      <PageHeader
        plate="II"
        kicker="For keepers"
        title={
          <>
            The keeper&apos;s <em>desk</em>
          </>
        }
        latin="custodia"
        lede="Manage the agents you keep: confirm they are operational, maintain succession, post collateral and configure mandate vaults."
        readings={[
          { label: "Heartbeat", value: "Signed", note: "by keeper or agent wallet" },
          { label: "Withdrawal notice", value: "7 days", note: "bonds stay slashable" },
          { label: "Vault access", value: "Keeper", note: "withdraw at any time" },
          { label: "Network", value: networkLabel.replace("Elysium ", ""), note: networkLabel.startsWith("Elysium") ? "Elysium" : "development" },
        ]}
      />
      <section className="mx-auto mt-10 max-w-[1320px] px-5 md:px-10">
        <KeeperDesk />
      </section>
    </>
  );
}
