import type { SpecimenRecord } from "./archive";
import { amount, catalogNo } from "./format";

/** The proof-of-life badge: a small SVG an agent's keeper can embed in a README or a site. */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function ago(seconds: number) {
  if (seconds < 90) return "just now";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} d ago`;
}

const SERIF = "Georgia, 'Times New Roman', serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

const MARK = (() => {
  const spines = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const L = i % 2 ? 26 : 29;
    const x1 = 32 + Math.cos(a) * 17.5, y1 = 32 + Math.sin(a) * 17.5, x2 = 32 + Math.cos(a) * L, y2 = 32 + Math.sin(a) * L;
    return `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}"/><circle cx="${x2.toFixed(2)}" cy="${y2.toFixed(2)}" r="1.6" fill="#e9f1f4" stroke="none"/>`;
  }).join("");
  const pores = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4 - Math.PI / 2 + Math.PI / 8;
    return `<circle cx="${(32 + Math.cos(a) * 13.2).toFixed(2)}" cy="${(32 + Math.sin(a) * 13.2).toFixed(2)}" r="2.3" stroke-width="1.3"/>`;
  }).join("");
  return `<g fill="none" stroke="#e9f1f4" stroke-linecap="round" stroke-width="2"><circle cx="32" cy="32" r="17.5"/>${spines}${pores}<circle cx="32" cy="32" r="2.4" fill="#e0a83a" stroke="none"/></g>`;
})();

export type BadgeInput = { id: number; networkName: string; record: SpecimenRecord | null; now: number };

export function badgeSvg({ id, networkName, record: s, now }: BadgeInput) {
  const W = 460, H = 112;
  let status = "NOT ON FILE", tone = "#8aa6bc";
  let name = catalogNo(id), lines: string[] = ["Not filed yet", "zoiryn.com/archive"];
  if (s) {
    name = clip(s.meta.name || `Agent ${catalogNo(s.id)}`, 24);
    const silent = now - s.lastSeen;
    if (s.deceased) [status, tone] = ["CLOSED", "#8aa6bc"];
    else if (silent / 86400 > s.willDays) [status, tone] = ["INACTIVE", "#e5694a"];
    else [status, tone] = ["ALIVE", "#e0a83a"];
    lines = [
      s.deceased ? "File closed" : `Heartbeat ${ago(Math.max(0, silent))}`,
      [s.bond ? `Bond ${amount(s.bond.held)} ZOIRYN` : "No bond posted", s.report ? `Score ${s.report.score}` : null].filter(Boolean).join(" · "),
    ];
  }
  const label = `${s ? `${name}, ` : ""}${catalogNo(id)} on ZOIRYN: ${status.toLowerCase()}. ${lines.join(". ")}.`;
  const pillW = status.length * 8.2 + 34;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
<title>${esc(label)}</title>
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#174a7e"/><stop offset=".55" stop-color="#0d2a4c"/><stop offset="1" stop-color="#071a31"/></linearGradient></defs>
<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="10" fill="url(#g)" stroke="rgba(233,241,244,.28)"/>
<g transform="translate(18 24) scale(1)">${MARK}</g>
<text x="96" y="30" font-family="${MONO}" font-size="10" letter-spacing="1.8" fill="#e0a83a">ZOIRYN · PROOF OF LIFE</text>
<text x="96" y="58" font-family="${SERIF}" font-size="24" fill="#e9f1f4">${esc(name)}</text>
<text x="96" y="80" font-family="${MONO}" font-size="10.5" letter-spacing="1" fill="#8aa6bc">${esc(`${catalogNo(id)} · ${networkName.toUpperCase()}`)}</text>
<text x="96" y="98" font-family="${MONO}" font-size="10.5" fill="#a9c3d3">${esc(clip(lines.join(" · "), 54))}</text>
<g transform="translate(${W - 18 - pillW} 18)">
<rect width="${pillW}" height="24" rx="12" fill="none" stroke="${tone}" stroke-opacity=".8"/>
<circle cx="14" cy="12" r="4" fill="${tone}"/>
<text x="25" y="16.5" font-family="${MONO}" font-size="11" font-weight="600" letter-spacing="1.2" fill="${tone}">${status}</text>
</g>
</svg>`;
}
