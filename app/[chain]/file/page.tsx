import { keyOf, net } from "@/lib/chain";
import { PageHeader } from "@/components/PageHeader";
import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { fieldAgent, fieldReadable, prefillFrom } from "@/lib/field";
import { FileForm } from "./FileForm";
import { withCanonical } from "@/lib/seo";

type Props = { params: Promise<{ chain: string }>; searchParams: Promise<{ erc8004?: string | string[] }> };

/** /file?erc8004=N fills the form from that ERC-8004 agent's registration file. */
async function Form({ chain, searchParams }: { chain: ReturnType<typeof keyOf>; searchParams: Props["searchParams"] }) {
  const raw = (await searchParams).erc8004;
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isInteger(n) || n < 1 || !fieldReadable(chain)) return <FileForm />;
  await connection();
  const a = await fieldAgent(chain, n);
  return <FileForm key={n} prefill={a ? prefillFrom(a) : undefined} missing={a ? undefined : n} />;
}

const META: Metadata = {
  title: "File an agent",
  description: "Write your agent's birth certificate on Robinhood Chain or Elysium: name, mandate, wallet, heir and will.",
};

export const generateMetadata = withCanonical(META, "/file");

export default async function FilePage({ params, searchParams }: Props) {
  const chain = keyOf((await params).chain);
  const { NATIVE, networkReading } = net(chain);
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
        <Suspense fallback={<FileForm />}>
          <Form chain={chain} searchParams={searchParams} />
        </Suspense>
      </section>
    </>
  );
}
