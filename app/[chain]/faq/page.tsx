import type { Metadata } from "next";
import Link from "next/link";
import { keyOf, net } from "@/lib/chain";
import { SITE_URL } from "@/lib/check";
import { PageHeader } from "@/components/PageHeader";
import { FAQ, plain } from "./questions";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "Questions",
  description:
    "Plain answers about ZOIRYN: filing an agent, heartbeats and the runner kit, what happens when an agent goes silent, bonds, the court, the arena and the $ZOIRYN token.",
};

export const generateMetadata = withCanonical(META, "/faq");

/** "[label](/path)" in an answer becomes a link; everything else is text. */
function Answer({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\([^)]+\))/g);
  return (
    <>
      {parts.map((p, i) => {
        const m = p.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (!m) return <span key={i}>{p}</span>;
        const [, label, href] = m;
        return href.startsWith("/") ? (
          <Link key={i} className="link-ink text-ink" href={href}>
            {label}
          </Link>
        ) : (
          <a key={i} className="link-ink text-ink" href={href} target="_blank" rel="noreferrer">
            {label}
          </a>
        );
      })}
    </>
  );
}

export default async function FaqPage({ params }: PageProps<"/[chain]/faq">) {
  const { network, networkReading } = net(keyOf((await params).chain));
  const total = FAQ.reduce((n, s) => n + s.items.length, 0);
  const ld = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    url: `${SITE_URL}/faq`,
    mainEntity: FAQ.flatMap((s) =>
      s.items.map((it) => ({ "@type": "Question", name: it.q, acceptedAnswer: { "@type": "Answer", text: plain(it.a) } })),
    ),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <PageHeader
        plate="?"
        kicker="Questions"
        title={
          <>
            Asked, and <em>answered</em>
          </>
        }
        latin="quaestiones"
        lede={`What keepers, holders and builders ask most about ZOIRYN on ${network.name}, answered plainly. Each answer links to the page or the contract where you can check it yourself.`}
        readings={[
          { label: "Questions", value: String(total), note: `${FAQ.length} sections` },
          { label: "Proof of life", value: "12 h", note: "the runner's default heartbeat" },
          { label: "Bond notice", value: "7 days", note: "before a withdrawal" },
          networkReading,
        ]}
      />

      <section className="mx-auto mt-10 grid max-w-[1320px] gap-12 px-5 md:px-10 lg:grid-cols-[220px_1fr]">
        <aside className="lg:sticky lg:top-8 lg:self-start">
          <p className="font-sc text-[12px] text-ink-faint">Sections</p>
          <ol className="mt-4 space-y-2 border-l border-rule pl-4 text-[15px]">
            {FAQ.map((s, i) => (
              <li key={s.id}>
                <a className="link-ink text-ink-soft hover:text-ink" href={`#${s.id}`}>
                  <span className="mr-2 font-mono text-[11px] text-ink-faint">{String(i + 1).padStart(2, "0")}</span>
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </aside>

        <div className="min-w-0">
          {FAQ.map((s, si) => (
            <section key={s.id} id={s.id} className={`scroll-mt-8 ${si ? "mt-16" : ""}`}>
              <div className="flex items-baseline justify-between gap-6 border-b border-rule pb-4">
                <h2 className="font-display text-[32px] leading-tight sm:text-[38px]">{s.title}</h2>
                <span className="font-display text-[17px] italic text-ink-faint">{s.latin}</span>
              </div>
              <div className="divide-y divide-rule border-b border-rule">
                {s.items.map((it, i) => (
                  <details key={it.q} className="faq group" open={si === 0 && i === 0}>
                    <summary className="flex cursor-pointer list-none items-start gap-5 py-5 [&::-webkit-details-marker]:hidden">
                      <span className="mt-[5px] w-8 shrink-0 font-mono text-[11px] text-ink-faint">
                        {si + 1}.{i + 1}
                      </span>
                      <span className="flex-1 font-display text-[21px] leading-snug transition-colors group-hover:text-amber sm:text-[23px]">{it.q}</span>
                      <span
                        aria-hidden
                        className="relative mt-[9px] h-3 w-3 shrink-0 before:absolute before:left-0 before:top-1/2 before:h-px before:w-3 before:bg-amber after:absolute after:left-1/2 after:top-0 after:h-3 after:w-px after:bg-amber after:transition-transform group-open:after:scale-y-0"
                      />
                    </summary>
                    <p className="max-w-3xl pb-6 pl-[52px] pr-2 sm:pr-8 text-[16.5px] leading-relaxed text-ink-soft">
                      <Answer text={it.a} />
                    </p>
                  </details>
                ))}
              </div>
            </section>
          ))}

          <div className="mt-16 rounded-[4px] border border-rule bg-ground-2 px-6 py-6 sm:flex sm:items-center sm:justify-between sm:gap-8">
            <p className="max-w-xl text-[16px] leading-relaxed text-ink-soft">
              Not answered here? The <Link className="link-ink text-ink" href="/docs">documentation</Link> has the full rules, and every contract is
              linked from the footer of each page.
            </p>
            <Link href="/check" className="btn-line mt-4 shrink-0 sm:mt-0">
              Check an agent <span aria-hidden>→</span>
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
