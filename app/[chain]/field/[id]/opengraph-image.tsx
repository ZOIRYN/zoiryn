import { ImageResponse } from "next/og";
import { keyOf, net } from "@/lib/chain";
import { fieldAgent, fieldSeed, fileSource } from "@/lib/field";
import { C, Engraving, MarkImg, OG, ogFonts } from "@/lib/og";
import { catalogNo, short } from "@/lib/format";

export const alt = "An ERC-8004 agent, as ZOIRYN reads it from the identity registry";
export const size = OG;
export const contentType = "image/png";

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** The card a shared /field/<id> link unfolds into: the agent's specimen, name, services and standing. */
export default async function Image({ params }: { params: Promise<{ id: string; chain: string }> }) {
  const { id, chain } = await params;
  const key = keyOf(chain);
  const { network } = net(key);
  const n = Number(id);
  const a = Number.isInteger(n) && n > 0 && n < 2 ** 31 ? await fieldAgent(key, n) : null;
  const fonts = await ogFonts();

  if (!a) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: C.ground, color: C.print, fontFamily: "Old Standard", fontSize: 56 }}>
          <MarkImg size={64} />
          <span style={{ marginTop: 24 }}>ERC-8004 agent #{id}</span>
          <span style={{ fontFamily: "Azeret", fontSize: 20, color: C.faint, marginTop: 12 }}>read live on zoiryn.com/field</span>
        </div>
      ),
      { ...size, fonts },
    );
  }

  const name = a.file?.name || `ERC-8004 agent #${a.id}`;
  const services = (a.file?.services ?? []).map((s) => s.name).slice(0, 4);
  const desc = a.file?.description ? clip(a.file.description.replace(/\s+/g, " "), name.length > 20 ? 110 : 150) : a.file ? "No description in its registration file." : "Its registration file could not be read.";

  return (
    new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", background: C.ground, color: C.print, fontFamily: "Familjen", position: "relative" }}>
          {/* drawn from the agent's wallet and number; faint until it is on file */}
          <div style={{ position: "absolute", right: 30, top: 25, display: "flex", width: 580, height: 580, borderRadius: 8, border: "1px solid rgba(233,241,244,0.18)", alignItems: "center", justifyContent: "center" }}>
            <Engraving seed={fieldSeed(a)} size={540} opacity={a.zoiryn ? 1 : 0.6} />
          </div>

          <div style={{ display: "flex", flexDirection: "column", padding: "56px 64px", width: 610, height: "100%", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <MarkImg size={42} />
              <span style={{ fontFamily: "Old Standard", fontStyle: "italic", fontSize: 32 }}>Zoiryn</span>
              <span style={{ fontFamily: "Azeret", fontSize: 15, color: C.faint, marginLeft: 10, letterSpacing: 1.5 }}>THE FIELD · {network.name.toUpperCase()}</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", background: C.frost, color: C.deep, borderRadius: 6, padding: "22px 26px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "Azeret", fontSize: 18, color: C.frostInk }}>
                <span>ERC-8004 · #{a.id.toLocaleString("en-US")}</span>
                <span style={{ color: a.zoiryn ? "#9a6a12" : C.frostInk }}>{a.zoiryn ? `On file · ${catalogNo(a.zoiryn)}` : "Not on file yet"}</span>
              </div>
              <span style={{ fontFamily: "Old Standard", fontSize: name.length > 20 ? 42 : 54, lineHeight: 1.08, marginTop: 8 }}>{clip(name, 44)}</span>
              <span style={{ fontSize: 19, lineHeight: 1.35, color: C.frostInk, marginTop: 10 }}>{desc}</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {services.map((s, i) => (
                  <span key={`${s}-${i}`} style={{ fontFamily: "Azeret", fontSize: 16, border: "1px solid rgba(233,241,244,0.35)", borderRadius: 999, padding: "4px 14px", color: C.soft }}>
                    {clip(s, 16)}
                  </span>
                ))}
                {a.file?.x402 && <span style={{ fontFamily: "Azeret", fontSize: 16, border: `1px solid ${C.amber}`, borderRadius: 999, padding: "4px 14px", color: C.amber }}>x402</span>}
              </div>
              <div style={{ display: "flex", gap: 28, fontFamily: "Azeret", fontSize: 16, color: C.faint }}>
                <span>wallet {short(a.wallet)}</span>
                <span>file {clip(fileSource(a.uri), 26)}</span>
              </div>
            </div>
          </div>
        </div>
      ),
      { ...size, fonts },
    )
  );
}
