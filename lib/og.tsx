import "server-only";
import { specimenSvg } from "./specimen";

// Fonts for share cards. Satori needs TTF/OTF, so ask Google Fonts for the
// truetype files and keep them in memory for the life of the server.
const cache = new Map<string, Promise<ArrayBuffer | null>>();

async function fetchFont(family: string, axis: string): Promise<ArrayBuffer | null> {
  try {
    // without a browser user agent Google serves plain truetype, which is what satori reads
    const css = await fetch(`https://fonts.googleapis.com/css2?family=${family}:${axis}&display=swap`).then((r) => r.text());
    const url = css.match(/src: url\((.+?)\) format\('(?:truetype|opentype)'\)/)?.[1];
    if (!url) return null;
    return await fetch(url).then((r) => r.arrayBuffer());
  } catch {
    return null;
  }
}

function font(key: string, family: string, axis: string) {
  if (!cache.has(key)) cache.set(key, fetchFont(family, axis));
  return cache.get(key)!;
}

export async function ogFonts() {
  const [display, italic, sans, mono] = await Promise.all([
    font("os", "Old+Standard+TT", "wght@400"),
    font("osi", "Old+Standard+TT", "ital,wght@1,400"),
    font("fg", "Familjen+Grotesk", "wght@500"),
    font("az", "Azeret+Mono", "wght@400"),
  ]);
  const out: { name: string; data: ArrayBuffer; style: "normal" | "italic"; weight: 400 | 500 }[] = [];
  if (display) out.push({ name: "Old Standard", data: display, style: "normal", weight: 400 });
  if (italic) out.push({ name: "Old Standard", data: italic, style: "italic", weight: 400 });
  if (sans) out.push({ name: "Familjen", data: sans, style: "normal", weight: 500 });
  if (mono) out.push({ name: "Azeret", data: mono, style: "normal", weight: 400 });
  return out;
}

export const OG = { width: 1200, height: 630 };
export const C = { ground: "#0d2a4c", deep: "#081b33", print: "#e9f1f4", soft: "#a9c3d3", faint: "#8aa6bc", amber: "#e0a83a", seal: "#e5694a", frost: "#dfe9ee", frostInk: "#2b4f73" };

export function Engraving({ seed, size, opacity = 1 }: { seed: string; size: number; opacity?: number }) {
  const svg = specimenSvg(seed, { detail: 1.3, size, scale: 1.5 });
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt="" width={size} height={size} style={{ opacity }} src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} />;
}

/** The ZOIRYN mark, as markup the card renderer understands. */
export function MarkImg({ size = 44 }: { size?: number }) {
  const spines = Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4 - Math.PI / 2);
  const lines = spines
    .map((a, i) => {
      const L = i % 2 ? 26 : 29;
      return `<line x1="${32 + Math.cos(a) * 17.5}" y1="${32 + Math.sin(a) * 17.5}" x2="${32 + Math.cos(a) * L}" y2="${32 + Math.sin(a) * L}"/>`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="${C.print}" stroke-width="2.2" stroke-linecap="round"><circle cx="32" cy="32" r="17.5"/>${lines}<circle cx="32" cy="32" r="3" fill="${C.amber}" stroke="none"/></svg>`;
  // eslint-disable-next-line @next/next/no-img-element
  return <img alt="" width={size} height={size} src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`} />;
}
