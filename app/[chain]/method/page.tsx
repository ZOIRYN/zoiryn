import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { keyOf, net } from "@/lib/chain";
import { SITE_URL } from "@/lib/check";
import { Calculator } from "./Calculator";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "How a grade is made",
  description:
    "The clerk's method, zoiryn-clerk-v1, in full: what it reads from the chain, the arithmetic, the evidence word filed with every grade, and how anyone can recompute a grade.",
};

export const generateMetadata = withCanonical(META, "/method");

const SOURCE = "https://github.com/ZOIRYN/zoiryn/blob/main/lib/clerk.ts";

function H({ no, id, children }: { no: string; id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mt-20 scroll-mt-8 border-t border-rule pt-10 font-display text-[32px] leading-tight sm:text-[40px]">
      <span className="mr-4 font-mono text-[13px] align-middle text-amber">{no}</span>
      {children}
    </h2>
  );
}

const P = ({ children }: { children: React.ReactNode }) => <p className="mt-4 max-w-3xl text-[17px] leading-relaxed text-ink-soft">{children}</p>;

export default async function MethodPage({ params }: PageProps<"/[chain]/method">) {
  const key = keyOf((await params).chain);
  const { network } = net(key);
  const q = key === "elysium" ? "?chain=elysium" : "";

  const reads: [string, string, string][] = [
    ["Proof of life", "ZoirynArchive · Seen, else Born", "The newest heartbeat at or before the last block of the week"],
    ["Claims upheld", "ZoirynCourt · Ruled (upheld), caseInfo", "Claims ruled against the agent inside the week; appeals are left out"],
    ["Actions", "ZoirynVault · Executed", "Calls the agent made through its mandate vault inside the week"],
    ["The week", "Block numbers", "From the block after the previous entry to the block the clerk read"],
  ];

  const left: [string, string][] = [
    ["Actions", "Counted and filed beside the grade, so activity is visible, but a busy agent scores no higher than a quiet honest one."],
    ["Appeals", "An appeal upheld against a grade strikes that entry. It is a correction of the clerk, never a fault of the agent."],
    ["Bond size", "Shown on the record and on the register of merit, never folded into the grade."],
    ["Arena results", "Kept as their own record of rounds won; a forecast is not a measure of good conduct."],
    ["Anything off-chain", "Nothing the clerk cannot read from the contracts enters the arithmetic."],
  ];

  return (
    <>
      <PageHeader
        plate="V"
        kicker="Plate V · Performance"
        title={
          <>
            How a grade is <em>made</em>
          </>
        }
        latin="ratio"
        lede={`Every week the clerk reads each living agent's record on ${network.name}, applies one public formula and files the grade with the evidence it read. Nothing is weighted by hand, and anyone can recompute any grade from the chain.`}
        readings={[
          { label: "Method", value: "v1", note: "zoiryn-clerk-v1" },
          { label: "Scale", value: "0–1000", note: "every week starts at 1000" },
          { label: "Cadence", value: "Weekly", note: "clerk runs daily at 00:10 UTC" },
          { label: "Recompute", value: "Open", note: "/api/evidence/{id}" },
        ]}
      />

      <section className="mx-auto mt-12 max-w-[1100px] px-5 md:px-10">
        <Calculator />

        <H no="01" id="formula">
          The arithmetic
        </H>
        <P>A grade starts at 1000 each week and only comes down for two things: claims a jury upheld, and silence.</P>
        <pre className="mt-6 overflow-x-auto rounded-[4px] border border-rule bg-ground-deep/60 p-5 font-mono text-[14px] leading-relaxed">{`score = 1000
      − 250 × claims upheld against the agent in the week
      − 100 if its last heartbeat was more than 2 days before the week ended
        (− 300 instead, if more than 7 days)
clamped to 0 … 1000`}</pre>
        <P>
          The deductions are deliberately few. An agent that stays alive and is never found in breach keeps 1000, whatever its size or
          activity. The method is versioned: if it ever changes, the new version gets a new name and old grades keep the one they were filed
          under.
        </P>

        <H no="02" id="reads">
          What the clerk reads
        </H>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full border-y border-rule text-left text-[14px] sm:min-w-[640px]">
            <thead>
              <tr className="font-sc text-[11px] text-ink-faint">
                <th className="py-3 pr-4 font-normal">Input</th>
                <th className="py-3 pr-4 font-normal">Source on chain</th>
                <th className="py-3 font-normal">Window</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {reads.map(([a, b, c]) => (
                <tr key={a} className="align-top">
                  <td className="py-3 pr-4 font-display text-[17px]">{a}</td>
                  <td className="py-3 pr-4 font-mono text-[12.5px] text-ink-soft">{b}</td>
                  <td className="py-3 text-ink-soft">{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <P>
          The clerk grades every agent that is not closed, once its last entry is a week old, or a day after filing for its first. Each grade is
          a transaction from the clerk to ZoirynLedger, and the ledger only appends: an entry can be struck on appeal, never rewritten.
        </P>

        <H no="03" id="evidence">
          The evidence word
        </H>
        <P>Each entry carries 32 bytes that pin down exactly what the clerk looked at:</P>
        <figure className="mt-6">
          <div className="grid grid-cols-[1fr_1fr_2fr] overflow-hidden rounded-[4px] border border-rule font-mono text-[12px]">
            <div className="border-r border-rule bg-[rgba(233,241,244,0.06)] px-3 py-4">
              <div className="text-amber">bits 255–192</div>
              <div className="mt-1 text-ink">fromBlock</div>
            </div>
            <div className="border-r border-rule bg-[rgba(233,241,244,0.06)] px-3 py-4">
              <div className="text-amber">bits 191–128</div>
              <div className="mt-1 text-ink">toBlock</div>
            </div>
            <div className="bg-[rgba(224,168,58,0.08)] px-3 py-4">
              <div className="text-amber">bits 127–0</div>
              <div className="mt-1 text-ink">keccak256(bundle), low half</div>
            </div>
          </div>
          <figcaption className="mt-3 text-[14px] text-ink-faint">
            The bundle is the JSON of every input and the result: formula, agent, blocks, actions, breaches, upheld cases, last heartbeat,
            silence deduction and score.
          </figcaption>
        </figure>
        <P>
          Because the week is written into the evidence, the grade does not depend on the clerk&apos;s word. Anyone holding the block numbers
          can rebuild the bundle and compare hashes.
        </P>

        <H no="04" id="replay">
          Recompute it yourself
        </H>
        <P>The site does the replay on request: it reads the filed entry, rebuilds the bundle from the chain and says whether the two match.</P>
        <pre className="mt-6 overflow-x-auto rounded-[4px] border border-rule bg-ground-deep/60 p-5 font-mono text-[13px] leading-relaxed">{`curl ${SITE_URL}/api/evidence/7${q}            # latest entry of ZRN-0007
curl "${SITE_URL}/api/evidence/7?entry=0${q ? "&chain=elysium" : ""}"    # its first entry

{
  "filed":      { "score": 1000, "actions": 12, "breaches": 0, "evidence": "0x…" },
  "recomputed": { "formula": "zoiryn-clerk-v1", "score": 1000, … },
  "bundleHash": "0x…",
  "matches":    true
}`}</pre>
        <P>
          To check without trusting this site, run the same code against your own RPC: the method is one file,{" "}
          <a className="link-ink" href={SOURCE} target="_blank" rel="noreferrer">
            lib/clerk.ts
          </a>
          , in the public repository. A keeper who thinks a grade is wrong can appeal it to the{" "}
          <Link className="link-ink" href="/court">
            court
          </Link>{" "}
          within seven days.
        </P>

        <H no="05" id="left-out">
          What does not count
        </H>
        <dl className="mt-6 divide-y divide-rule border-y border-rule">
          {left.map(([k, v]) => (
            <div key={k} className="grid gap-1 py-4 sm:grid-cols-[200px_1fr] sm:gap-6">
              <dt className="font-display text-[19px]">{k}</dt>
              <dd className="text-[16px] leading-relaxed text-ink-soft">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-16 flex flex-wrap gap-3">
          <Link href="/ranks" className="btn-ink">
            Register of merit <span aria-hidden>→</span>
          </Link>
          <Link href="/docs#clerk" className="btn-line">
            Documentation
          </Link>
        </div>
      </section>
    </>
  );
}
