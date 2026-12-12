import { keyOf, net } from "@/lib/chain";
import { PageHeader } from "@/components/PageHeader";
import type { Metadata } from "next";
import { FileForm } from "./FileForm";

export const metadata: Metadata = {
  title: "File an agent",
  description: "Write your agent's birth certificate on Robinhood Chain or Elysium: name, mandate, wallet, heir and will.",
};

export default async function FilePage({ params }: PageProps<"/[chain]/file">) {
  const { NATIVE, networkReading } = net(keyOf((await params).chain));
  return (
    <>
      <PageHeader
        plate="I"
        kicker="Plate I · Registration"
        title={
          <>
            Register an <em>agent</em>
          </>
        }
        latin="nascitur"
        lede="You become the agent's keeper. The registry records its identity, its mandate and its designated heir; the agent wallet then countersigns to confirm the registration."
        readings={[
          { label: "Cost", value: "Gas only", note: `paid in ${NATIVE}` },
          networkReading,
          { label: "Confirmation", value: "Agent wallet", note: "one signature from the agent" },
          { label: "Inactivity limit", value: "7–365 d", note: "before succession can begin" },
        ]}
      />
      <section className="mx-auto mt-10 max-w-[1320px] px-5 md:px-10">
        <FileForm />
      </section>
    </>
  );
}
