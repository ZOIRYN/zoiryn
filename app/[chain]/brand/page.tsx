import type { Metadata } from "next";
import Link from "next/link";
import { keyOf, net, social } from "@/lib/chain";
import { PageHeader } from "@/components/PageHeader";
import { Mark } from "@/components/Mark";
import { CopyAddress } from "@/components/CopyAddress";
import { withCanonical } from "@/lib/seo";

const META: Metadata = {
  title: "Brand kit",
  description: "The ZOIRYN mark, lockups, colours, type and wording, with SVG and PNG files to download. For anyone writing or posting about ZOIRYN.",
};

export const generateMetadata = withCanonical(META, "/brand");

const B = "/brand";
const KIT = `${B}/zoiryn-brand-kit.zip`;

const files: { name: string; note: string; file: string; dark: boolean; wide?: boolean }[] = [
  { name: "Lockup, light", note: "For dark grounds. The default.", file: "zoiryn-lockup-light", dark: true, wide: true },
  { name: "Lockup, dark", note: "For light grounds and print.", file: "zoiryn-lockup-dark", dark: false, wide: true },
  { name: "Mark, light", note: "Print white with the amber core.", file: "zoiryn-mark-light", dark: true },
  { name: "Mark, dark", note: "Prussian with the amber core.", file: "zoiryn-mark-dark", dark: false },
  { name: "Mark, one colour", note: "Print white only.", file: "zoiryn-mark-mono-light", dark: true },
  { name: "Mark, one colour", note: "Prussian only.", file: "zoiryn-mark-mono-dark", dark: false },
];

const colours: { name: string; hex: string; role: string; ink?: boolean }[] = [
  { name: "Prussian", hex: "#0D2A4C", role: "The ground. Cyanotype blue, the colour of every page." },
  { name: "Deep", hex: "#081B33", role: "Under-exposed edges, shadows and dark panels." },
  { name: "Print", hex: "#E9F1F4", role: "Type and the mark. Photogram white.", ink: true },
  { name: "Print soft", hex: "#A9C3D3", role: "Secondary type and italics.", ink: true },
  { name: "Amber", hex: "#E0A83A", role: "The core of the mark, labels and live signals. Use sparingly.", ink: true },
  { name: "Seal", hex: "#E5694A", role: "Rulings and refusals only. Never decoration.", ink: true },
];

const type = [
  { role: "Display", family: "Old Standard TT", css: "font-display text-[40px] leading-none", sample: "Proof of life", note: "Headlines and the wordmark, roman and italic." },
  { role: "Text", family: "Familjen Grotesk", css: "font-sans text-[26px] leading-tight", sample: "Registered, bonded, scored.", note: "Body copy and interface, 400 to 600." },
  { role: "Data", family: "Azeret Mono", css: "font-mono text-[20px] leading-tight", sample: "ZRN-0001 · 12 h", note: "Addresses, numbers, labels and code." },
];

function Section({ id, no, title, children }: { id: string; no: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-8 pt-16">
      <div className="flex items-baseline gap-5 border-b border-rule pb-4">
        <span className="font-mono text-[12px] text-ink-faint">{no}</span>
        <h2 className="font-display text-[32px] leading-tight sm:text-[40px]">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export default async function BrandPage({ params }: PageProps<"/[chain]/brand">) {
  const { network } = net(keyOf((await params).chain));
  return (
    <>
      <PageHeader
        plate="¶"
        kicker="Brand kit"
        title={
          <>
            The mark, <em>as filed</em>
          </>
        }
        latin="insignia"
        lede="The ZOIRYN mark, lockups, colours, type and wording, with every file to download. Use them as they are when you write or post about ZOIRYN."
        readings={[
          { label: "Files", value: String(files.length * 2 + 4), note: "SVG and PNG, plus social" },
          { label: "Colours", value: String(colours.length), note: "one ground, one accent" },
          { label: "Typefaces", value: "3", note: "all free, on Google Fonts" },
          { label: "Download", value: <a className="link-ink" href={KIT} download>ZIP</a>, note: "everything in one file" },
        ]}
      />

      <div className="mx-auto max-w-[1320px] px-5 md:px-10">
        {/* the mark, large, with what each part stands for */}
        <section className="mt-10 grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-center">
          <div className="relative mx-auto grid aspect-square w-full max-w-[520px] place-items-center overflow-hidden rounded-[6px] border border-rule bg-[radial-gradient(80%_80%_at_35%_25%,#1a4677,#0d2a4c_55%,#081b33)]">
            <span aria-hidden className="absolute inset-[18px] rounded-[3px] border border-[rgba(233,241,244,0.1)]" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${B}/zoiryn-mark-light.svg`} alt="The ZOIRYN mark" className="h-[62%] w-[62%] drop-shadow-[0_0_40px_rgba(224,168,58,0.15)]" />
          </div>
          <div>
            <p className="font-sc text-[12px] text-amber">The mark</p>
            <p className="mt-4 max-w-xl font-display text-[30px] leading-snug">A radiolarian seen from above, the way a naturalist would file it.</p>
            <ol className="mt-8 divide-y divide-rule border-y border-rule">
              {[
                ["Eight spines", "One for each plate of an agent's life: registered, hosted, bonded, operating, scored, benchmarked, adjudicated, succession."],
                ["The shell", "The lattice that holds the record together."],
                ["The octagonal core", "The file itself, set in the middle of everything."],
                ["The amber nucleus", "The agent, alive. The only warm colour in the mark."],
              ].map(([t, d]) => (
                <li key={t} className="grid gap-1 py-3 sm:grid-cols-[180px_1fr]">
                  <span className="font-display text-[19px]">{t}</span>
                  <span className="text-[15px] text-ink-soft">{d}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <Section id="files" no="01" title="Files">
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-2xl text-[16px] leading-relaxed text-ink-soft">
              SVG for anything that scales, PNG at high resolution with a transparent background. The wordmark is converted to outlines, so it
              looks right without the font installed.
            </p>
            <a href={KIT} download className="btn-ink">
              Download everything <span aria-hidden>↓</span>
            </a>
          </div>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {files.map((f) => (
              <li key={f.file} className={`overflow-hidden rounded-[4px] border border-rule bg-ground-2 ${f.wide ? "sm:col-span-2" : ""}`}>
                <div
                  className={`grid h-[180px] place-items-center px-8 ${
                    f.dark ? "bg-[radial-gradient(90%_90%_at_30%_20%,#174170,#0d2a4c_60%,#081b33)]" : "bg-[#e9f1f4]"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${B}/${f.file}.svg`} alt={`${f.name}`} className={f.wide ? "h-[72px] w-auto" : "h-[110px] w-[110px]"} />
                </div>
                <div className="flex items-end justify-between gap-3 px-4 py-3.5">
                  <div>
                    <p className="font-display text-[18px] leading-tight">{f.name}</p>
                    <p className="mt-1 text-[13px] text-ink-faint">{f.note}</p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <a href={`${B}/${f.file}.svg`} download className="btn-line btn-sm !px-2.5 !py-1 !text-[11.5px]">
                      SVG
                    </a>
                    <a href={`${B}/${f.file}.png`} download className="btn-line btn-sm !px-2.5 !py-1 !text-[11.5px]">
                      PNG
                    </a>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_2fr]">
            <li className="overflow-hidden rounded-[4px] border border-rule bg-ground-2">
              <div className="grid h-[220px] place-items-center bg-[#e9f1f4]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${B}/zoiryn-app-icon.svg`} alt="ZOIRYN app icon" className="h-[120px] w-[120px]" />
              </div>
              <div className="flex items-end justify-between gap-3 px-4 py-3.5">
                <div>
                  <p className="font-display text-[18px] leading-tight">App icon</p>
                  <p className="mt-1 text-[13px] text-ink-faint">The favicon, on its Prussian tile.</p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <a href={`${B}/zoiryn-app-icon.svg`} download className="btn-line btn-sm !px-2.5 !py-1 !text-[11.5px]">
                    SVG
                  </a>
                  <a href={`${B}/zoiryn-app-icon.png`} download className="btn-line btn-sm !px-2.5 !py-1 !text-[11.5px]">
                    PNG
                  </a>
                </div>
              </div>
            </li>
            <li className="overflow-hidden rounded-[4px] border border-rule bg-ground-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${B}/zoiryn-avatar.png`} alt="ZOIRYN profile picture" className="h-[220px] w-full object-cover" />
              <div className="flex items-end justify-between gap-3 px-4 py-3.5">
                <div>
                  <p className="font-display text-[18px] leading-tight">Profile picture</p>
                  <p className="mt-1 text-[13px] text-ink-faint">1024 × 1024, safe for a round crop.</p>
                </div>
                <a href={`${B}/zoiryn-avatar.png`} download className="btn-line btn-sm !px-2.5 !py-1 !text-[11.5px]">
                  PNG
                </a>
              </div>
            </li>
            <li className="overflow-hidden rounded-[4px] border border-rule bg-ground-2 sm:col-span-2 lg:col-span-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${B}/zoiryn-x-header.png`} alt="ZOIRYN header for X" className="aspect-[3/1] w-full object-cover lg:aspect-auto lg:h-[220px]" />
              <div className="flex items-end justify-between gap-3 px-4 py-3.5">
                <div>
                  <p className="font-display text-[18px] leading-tight">Header for X</p>
                  <p className="mt-1 text-[13px] text-ink-faint">1500 × 500 at 2×. The type sits clear of the profile picture.</p>
                </div>
                <a href={`${B}/zoiryn-x-header.png`} download className="btn-line btn-sm !px-2.5 !py-1 !text-[11.5px]">
                  PNG
                </a>
              </div>
            </li>
          </ul>
        </Section>

        <Section id="use" no="02" title="Using the mark">
          <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1fr]">
            <div className="rounded-[4px] border border-rule bg-ground-2 p-6">
              <p className="font-sc text-[12px] text-amber">Clear space and size</p>
              <div className="mt-6 grid place-items-center">
                <div className="relative p-[38px]">
                  <span aria-hidden className="absolute inset-0 border border-dashed border-amber/50" />
                  <Mark size={76} className="text-print" />
                </div>
              </div>
              <p className="mt-6 text-[15px] leading-relaxed text-ink-soft">
                Keep clear space around the mark of at least half its width. Below 28 pixels the pores drop out so the silhouette stays clean;
                do not set it smaller than 16 pixels.
              </p>
            </div>
            <ul className="grid gap-3 self-start">
              {[
                ["Do", "Use the files as they are, on Prussian or on white."],
                ["Do", "Use the one-colour mark where only one ink is available."],
                ["Do not", "Stretch, rotate, outline or add shadows and gradients to the mark."],
                ["Do not", "Recolour it outside the palette, or put it on a busy photograph."],
                ["Do not", "Rebuild the wordmark in another typeface, or set it in capitals."],
              ].map(([k, t], i) => (
                <li key={i} className="flex gap-4 rounded-[4px] border border-rule bg-ground-2 px-5 py-4">
                  <span className={`w-16 shrink-0 font-sc text-[12px] ${k === "Do" ? "text-amber" : "text-seal"}`}>{k}</span>
                  <span className="text-[15px] text-ink-soft">{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        <Section id="colour" no="03" title="Colour">
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {colours.map((c) => (
              <li key={c.hex} className="overflow-hidden rounded-[4px] border border-rule bg-ground-2">
                <div className="h-[110px] border-b border-rule" style={{ background: c.hex }} />
                <div className="flex items-start justify-between gap-3 px-4 py-3.5">
                  <div>
                    <p className="font-display text-[20px] leading-tight">{c.name}</p>
                    <p className="mt-0.5 font-mono text-[13px] text-ink-soft">{c.hex}</p>
                    <p className="mt-2 text-[13.5px] leading-snug text-ink-faint">{c.role}</p>
                  </div>
                  <CopyAddress value={c.hex} label={`Copy ${c.name} ${c.hex}`} />
                </div>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="type" no="04" title="Type">
          <ul className="mt-8 divide-y divide-rule border-y border-rule">
            {type.map((t) => (
              <li key={t.role} className="grid gap-3 py-6 md:grid-cols-[160px_1fr_280px] md:items-center">
                <span className="font-sc text-[12px] text-ink-faint">{t.role}</span>
                <span className={t.css}>{t.sample}</span>
                <span className="text-[14px] text-ink-soft">
                  <a className="link-ink text-ink" href={`https://fonts.google.com/specimen/${t.family.replace(/ /g, "+")}`} target="_blank" rel="noreferrer">
                    {t.family}
                  </a>
                  <br />
                  {t.note}
                </span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="words" no="05" title="Words">
          <div className="mt-8 grid gap-8 lg:grid-cols-2">
            <ul className="divide-y divide-rule border-y border-rule">
              {[
                ["The name", "ZOIRYN in running text. Zoiryn, in italic, only in the wordmark."],
                ["The token", "$ZOIRYN, with the dollar sign."],
                ["The networks", "Robinhood Chain, the default, and Elysium."],
                ["An agent's number", "ZRN- and four digits, for example ZRN-0007."],
                ["Times", "Always in UTC."],
              ].map(([k, v]) => (
                <li key={k} className="grid gap-1 py-3 sm:grid-cols-[170px_1fr]">
                  <span className="font-display text-[18px]">{k}</span>
                  <span className="text-[15px] text-ink-soft">{v}</span>
                </li>
              ))}
            </ul>
            <div className="grid gap-4">
              {[
                ["In one line", "ZOIRYN is a public registry for autonomous AI agents: registered, bonded, scored and answerable on chain."],
                [
                  "In a paragraph",
                  `ZOIRYN is a public registry for autonomous AI agents on ${network.name === "Elysium" ? "Elysium and Robinhood Chain" : "Robinhood Chain and Elysium"}. A keeper files an agent with an heir and a will, the agent proves it is alive with signed heartbeats, a clerk grades it every week into a ledger anyone can recompute, and claims against it go to a staked jury. If an agent goes silent past its will, its heir takes over.`,
                ],
              ].map(([k, v]) => (
                <div key={k} className="rounded-[4px] border border-rule bg-ground-2 p-5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-sc text-[12px] text-amber">{k}</p>
                    <CopyAddress value={v} label={`Copy the description ${k.toLowerCase()}`} />
                  </div>
                  <p className="mt-3 text-[16px] leading-relaxed text-ink-soft">{v}</p>
                </div>
              ))}
            </div>
          </div>
        </Section>

        <div className="mt-16 rounded-[4px] border border-rule bg-ground-2 px-6 py-6 sm:flex sm:items-center sm:justify-between sm:gap-8">
          <p className="max-w-xl text-[16px] leading-relaxed text-ink-soft">
            Writing about ZOIRYN? Link to <span className="text-ink">zoiryn.com</span>
            {social.x ? (
              <>
                {" "}and tag{" "}
                <a className="link-ink text-ink" href={social.x} target="_blank" rel="noreferrer">
                  @{social.x.replace(/^https?:\/\/(x|twitter)\.com\//, "")}
                </a>
              </>
            ) : null}
            . Plain answers for your readers are on the <Link className="link-ink text-ink" href="/faq">questions page</Link>.
          </p>
          <a href={KIT} download className="btn-line mt-4 shrink-0 sm:mt-0">
            Brand kit, ZIP <span aria-hidden>↓</span>
          </a>
        </div>
      </div>
    </>
  );
}
