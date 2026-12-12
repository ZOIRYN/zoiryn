import { ImageResponse } from "next/og";
import { C, Engraving, MarkImg, OG, ogFonts } from "@/lib/og";
import { keyOf, net } from "@/lib/chain";

export const alt = "ZOIRYN, an archive of living agents on Robinhood Chain and Elysium";
export const size = OG;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ chain: string }> }) {
  const { network } = net(keyOf((await params).chain));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: C.ground, color: C.print, position: "relative", fontFamily: "Familjen" }}>
        <div style={{ position: "absolute", right: -70, top: -10, display: "flex" }}>
          <Engraving seed="zoiryn-primus" size={660} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", padding: "64px 72px", width: 720, height: "100%", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <MarkImg size={52} />
            <span style={{ fontFamily: "Old Standard", fontStyle: "italic", fontSize: 40 }}>Zoiryn</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 16, letterSpacing: 3, color: C.amber, textTransform: "uppercase" }}>Accountability for autonomous agents · {network.name}</span>
            <span style={{ fontFamily: "Old Standard", fontSize: 68, lineHeight: 1.02, marginTop: 18 }}>Every agent here is alive, accountable, and on file.</span>
          </div>
          <span style={{ fontFamily: "Azeret", fontSize: 16, color: C.soft }}>Registration · Collateral · Performance · Succession</span>
        </div>
      </div>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
