// Procedural specimen engraving. Every agent is drawn as a radiolarian-like
// organism whose form is seeded by its address, so no two plates match and the
// same agent always gets the same drawing.

type Rand = () => number;

export function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): Rand {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n: number) => Math.round(n * 100) / 100;

export type SpecimenTraits = {
  symmetry: number;
  rings: number;
  spines: number;
  form: "radial" | "lattice" | "crown";
};

export function traitsOf(seed: string): SpecimenTraits {
  const r = mulberry32(hash(seed.toLowerCase()));
  const symmetry = 5 + Math.floor(r() * 8);
  const rings = 2 + Math.floor(r() * 3);
  const spines = symmetry * (1 + Math.floor(r() * 2));
  const forms = ["radial", "lattice", "crown"] as const;
  return { symmetry, rings, spines, form: forms[Math.floor(r() * 3)] };
}

type Shape =
  | { k: "c"; cx: number; cy: number; r: number; w: number; fill?: boolean }
  | { k: "l"; x1: number; y1: number; x2: number; y2: number; w: number }
  | { k: "p"; points: string; w: number };

/** The engraving as plain shapes, so React and the share-card renderer draw the same thing. */
export function specimenShapes(seed: string, detail = 1): Shape[] {
  const r = mulberry32(hash(seed.toLowerCase()));
  const t = traitsOf(seed);
  // burn the draws used by traitsOf so the rest of the drawing stays stable
  r(); r(); r(); r();

  const n = t.symmetry;
  const rot = r() * Math.PI;
  const outer = 58 + r() * 8;
  const radii: number[] = [outer];
  for (let i = 1; i < t.rings; i++) radii.push(radii[i - 1] * (0.52 + r() * 0.18));
  const core = radii[radii.length - 1] * (0.35 + r() * 0.2);

  const els: Shape[] = [];

  radii.forEach((rad, i) => {
    els.push({ k: "c", cx: 0, cy: 0, r: f(rad), w: i === 0 ? 1.1 : 0.7 });
    if (i === 0) els.push({ k: "c", cx: 0, cy: 0, r: f(rad - 2.2), w: 0.35 });
  });

  for (let i = 0; i < radii.length - 1; i++) {
    const a = radii[i];
    const b = radii[i + 1];
    const mid = (a + b) / 2;
    const gap = (a - b) / 2;
    const count = Math.max(n, Math.round((2 * Math.PI * mid) / (gap * 2.2)));
    const pr = Math.min(gap * 0.62, ((Math.PI * mid) / count) * 0.7);
    for (let j = 0; j < count; j++) {
      const th = rot + (j / count) * Math.PI * 2;
      const x = Math.cos(th) * mid;
      const y = Math.sin(th) * mid;
      if (t.form === "lattice") {
        const sz = pr * 0.95;
        const pts = Array.from({ length: 6 }, (_, q) => {
          const ph = th + (q / 6) * Math.PI * 2;
          return `${f(x + Math.cos(ph) * sz)},${f(y + Math.sin(ph) * sz)}`;
        }).join(" ");
        els.push({ k: "p", points: pts, w: 0.45 });
      } else {
        els.push({ k: "c", cx: f(x), cy: f(y), r: f(pr), w: 0.45 });
      }
    }
  }

  for (let j = 0; j < n; j++) {
    const th = rot + (j / n) * Math.PI * 2;
    els.push({ k: "l", x1: f(Math.cos(th) * core), y1: f(Math.sin(th) * core), x2: f(Math.cos(th) * outer), y2: f(Math.sin(th) * outer), w: 0.55 });
  }

  for (let j = 0; j < t.spines; j++) {
    const major = j % (t.spines / n) === 0;
    const th = rot + (j / t.spines) * Math.PI * 2 + (major ? 0 : Math.PI / t.spines);
    const len = major ? 22 + r() * 18 : 8 + r() * 9;
    const x2 = Math.cos(th) * (outer + len);
    const y2 = Math.sin(th) * (outer + len);
    els.push({ k: "l", x1: f(Math.cos(th) * outer), y1: f(Math.sin(th) * outer), x2: f(x2), y2: f(y2), w: major ? 0.9 : 0.5 });
    if (major && t.form === "crown") {
      const bx = Math.cos(th) * (outer + len * 0.6);
      const by = Math.sin(th) * (outer + len * 0.6);
      const px = -Math.sin(th) * 3.2;
      const py = Math.cos(th) * 3.2;
      els.push({ k: "l", x1: f(bx - px), y1: f(by - py), x2: f(bx + px), y2: f(by + py), w: 0.5 });
    }
    if (major) els.push({ k: "c", cx: f(x2), cy: f(y2), r: 1.1, w: 0.5 });
  }

  const corePts = Array.from({ length: n }, (_, q) => {
    const ph = rot + (q / n) * Math.PI * 2;
    return `${f(Math.cos(ph) * core)},${f(Math.sin(ph) * core)}`;
  }).join(" ");
  els.push({ k: "p", points: corePts, w: 0.8 });
  els.push({ k: "c", cx: 0, cy: 0, r: f(core * 0.38), w: 0.6 });

  // stipple shading on the lower-right, like a copper engraving
  const dots = Math.round(140 * detail);
  for (let j = 0; j < dots; j++) {
    const th = Math.PI * 0.05 + r() * Math.PI * 0.9;
    const rad = core + r() * (outer - core);
    els.push({ k: "c", cx: f(Math.cos(th) * rad), cy: f(Math.sin(th) * rad), r: f(0.25 + r() * 0.35), w: 0, fill: true });
  }
  return els;
}

/** Standalone SVG markup of the engraving (for share cards). */
export function specimenSvg(seed: string, { detail = 1, color = "#e9f1f4", size = 600, scale = 1 } = {}) {
  const sw = (w: number) => f(w * scale);
  const body = specimenShapes(seed, detail)
    .map((e) => {
      if (e.k === "c")
        return e.fill
          ? `<circle cx="${e.cx}" cy="${e.cy}" r="${e.r}" fill="${color}"/>`
          : `<circle cx="${e.cx}" cy="${e.cy}" r="${e.r}" stroke-width="${sw(e.w)}"/>`;
      if (e.k === "l") return `<line x1="${e.x1}" y1="${e.y1}" x2="${e.x2}" y2="${e.y2}" stroke-width="${sw(e.w)}"/>`;
      return `<polygon points="${e.points}" stroke-width="${sw(e.w)}"/>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-110 -110 220 220" fill="none" stroke="${color}" stroke-linecap="round">${body}</svg>`;
}

/** One decimal is finer than the engraving can show at any size it is drawn. */
const d1 = (n: number) => String(Math.round(n * 10) / 10);

/**
 * The engraving as a few paths instead of hundreds of elements: one stroked path per line
 * weight and one filled path for the stipple. Same drawing, a fraction of the markup, which
 * matters on pages that show dozens of specimens.
 */
export function specimenPaths(seed: string, detail = 1) {
  const strokes = new Map<number, string[]>();
  const dots: string[] = [];
  const ring = (cx: number, cy: number, r: number) =>
    `M${d1(cx - r)} ${d1(cy)}a${d1(r)} ${d1(r)} 0 1 0 ${d1(2 * r)} 0a${d1(r)} ${d1(r)} 0 1 0 ${d1(-2 * r)} 0`;
  for (const e of specimenShapes(seed, detail)) {
    if (e.k === "c" && e.fill) {
      dots.push(ring(e.cx, e.cy, e.r));
      continue;
    }
    const seg =
      e.k === "c"
        ? ring(e.cx, e.cy, e.r)
        : e.k === "l"
          ? `M${d1(e.x1)} ${d1(e.y1)}L${d1(e.x2)} ${d1(e.y2)}`
          : "M" + e.points.split(" ").map((pt) => pt.split(",").map((v) => d1(Number(v))).join(" ")).join("L") + "Z";
    const list = strokes.get(e.w) ?? [];
    list.push(seg);
    strokes.set(e.w, list);
  }
  return { strokes: [...strokes].map(([w, segs]) => ({ w, d: segs.join("") })), dots: dots.join("") };
}

export function Specimen({
  seed,
  className,
  detail = 1,
  title,
}: {
  seed: string;
  className?: string;
  detail?: number;
  title?: string;
}) {
  const { strokes, dots } = specimenPaths(seed, detail);
  return (
    <svg
      viewBox="-110 -110 220 220"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      role="img"
      aria-label={title ?? "Specimen engraving"}
    >
      {strokes.map((s) => (
        <path key={s.w} d={s.d} strokeWidth={s.w} />
      ))}
      {dots && <path d={dots} fill="currentColor" stroke="none" />}
    </svg>
  );
}
