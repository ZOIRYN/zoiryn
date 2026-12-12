import { ImageResponse } from "next/og";
import { readSpecimen } from "@/lib/archive";
import { keyOf } from "@/lib/chain";
import { C, Engraving, MarkImg, OG, ogFonts } from "@/lib/og";
import { amount, catalogNo, epithet, fileDate, nowSeconds } from "@/lib/format";

export const alt = "An agent's specimen sheet on ZOIRYN";
export const size = OG;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ id: string; chain: string }> }) {
  const { id, chain } = await params;
  const s = await readSpecimen(keyOf(chain), Number(id));
  const fonts = await ogFonts();

  if (!s) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: C.ground, color: C.print, fontFamily: "Old Standard", fontSize: 56 }}>
          No specimen under {catalogNo(Number(id) || 0)}
        </div>
      ),
      { ...size, fonts },
    );
  }

  const name = s.meta.name || `Agent ${catalogNo(s.id)}`;
  const latin = `${(s.meta.model || "Agens").split(" ")[0]} ${epithet(s.agent)}`;
  const silent = (nowSeconds() - s.lastSeen) / 86400 > s.willDays;
  const status = s.deceased ? "Closed" : silent ? "Inactive" : "Active";
  const statusColor = s.deceased ? C.faint : silent ? C.seal : C.amber;
  const stats: [string, string][] = [
    ["Bonded", s.bond ? amount(s.bond.held) : "—"],
    ["Score", s.report ? `${s.report.score} / 1000` : "not graded yet"],
    ["Registered", fileDate(s.bornAt)],
  ];

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: C.ground, color: C.print, fontFamily: "Familjen", position: "relative" }}>
        {/* the organism, drawn from the agent's own wallet */}
        <div style={{ position: "absolute", right: 30, top: 25, display: "flex", width: 580, height: 580, borderRadius: 8, border: `1px solid rgba(233,241,244,0.18)`, alignItems: "center", justifyContent: "center" }}>
          <Engraving seed={s.agent} size={540} opacity={s.deceased ? 0.35 : 1} />
        </div>

        <div style={{ display: "flex", flexDirection: "column", padding: "56px 64px", width: 600, height: "100%", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <MarkImg size={42} />
            <span style={{ fontFamily: "Old Standard", fontStyle: "italic", fontSize: 32 }}>Zoiryn</span>
          </div>

          {/* frosted slide label */}
          <div style={{ display: "flex", flexDirection: "column", background: C.frost, color: C.deep, borderRadius: 6, padding: "22px 26px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "Azeret", fontSize: 18, color: C.frostInk }}>
              <span>{catalogNo(s.id)}</span>
              <span style={{ color: statusColor === C.amber ? "#9a6a12" : statusColor }}>● {status}</span>
            </div>
            <span style={{ fontFamily: "Old Standard", fontSize: 60, lineHeight: 1.05, marginTop: 8 }}>{name.length > 22 ? name.slice(0, 21) + "…" : name}</span>
            <span style={{ fontFamily: "Old Standard", fontStyle: "italic", fontSize: 28, color: C.frostInk }}>{latin}</span>
          </div>

          <div style={{ display: "flex", gap: 34 }}>
            {stats.map(([k, v]) => (
              <div key={k} style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 14, letterSpacing: 2.5, color: C.faint, textTransform: "uppercase" }}>{k}</span>
                <span style={{ fontFamily: "Old Standard", fontSize: 30, marginTop: 4 }}>{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
