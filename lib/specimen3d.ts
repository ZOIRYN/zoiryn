import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Seeded generator for a radiolarian in three dimensions: nested geodesic shells,
// radial struts, spines along the base polyhedron's vertices, crossbars on some forms.
// Pure data out (Float32Arrays), so React components decide how to draw it.

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Specimen3D = {
  outer: Float32Array;   // outer lattice line segments
  inner: Float32Array;   // inner shells line segments
  struts: Float32Array;  // shell-to-shell struts
  spines: Float32Array;  // spines + crossbars
  tips: Float32Array;    // spine tip points
  nodes: Float32Array;   // lattice nodes on the outer shell
  spineDirs: THREE.Vector3[];
  radius: number;
  reach: number;         // furthest spine tip
};

function edges(geo: THREE.BufferGeometry) {
  const e = new THREE.EdgesGeometry(geo, 0.5);
  const arr = e.attributes.position.array as Float32Array;
  e.dispose();
  return arr;
}

/**
 * Honeycomb lattice: the dual of a geodesic sphere. Joining the centres of neighbouring
 * triangles gives hexagonal pores with twelve pentagons, the way real radiolarian
 * shells are built. Returns line segments and the pore-wall nodes.
 */
function honeycomb(radius: number, detail: number, twist: number) {
  const g0 = new THREE.IcosahedronGeometry(radius, detail);
  g0.deleteAttribute("normal");
  g0.deleteAttribute("uv");
  g0.rotateY(twist);
  const g = mergeVertices(g0, 1e-4);
  g0.dispose();
  const pos = g.attributes.position;
  const idx = g.index!.array;
  const centres: THREE.Vector3[] = [];
  const edgeFaces = new Map<string, number[]>();
  for (let f = 0; f < idx.length / 3; f++) {
    const a = idx[f * 3], b = idx[f * 3 + 1], c = idx[f * 3 + 2];
    const ctr = new THREE.Vector3()
      .add(new THREE.Vector3().fromBufferAttribute(pos, a))
      .add(new THREE.Vector3().fromBufferAttribute(pos, b))
      .add(new THREE.Vector3().fromBufferAttribute(pos, c))
      .normalize()
      .multiplyScalar(radius);
    centres.push(ctr);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = u < v ? `${u}_${v}` : `${v}_${u}`;
      const list = edgeFaces.get(k);
      if (list) list.push(f);
      else edgeFaces.set(k, [f]);
    }
  }
  g.dispose();
  const lines: number[] = [];
  edgeFaces.forEach((fs) => {
    if (fs.length !== 2) return;
    const p = centres[fs[0]], q = centres[fs[1]];
    lines.push(p.x, p.y, p.z, q.x, q.y, q.z);
  });
  return { lines: new Float32Array(lines), nodes: new Float32Array(centres.flatMap((c) => [c.x, c.y, c.z])) };
}

function uniqueVertices(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position;
  const seen = new Set<string>();
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    const k = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

const concat = (arrs: ArrayLike<number>[]) => {
  const n = arrs.reduce((s, a) => s + a.length, 0);
  const out = new Float32Array(n);
  let o = 0;
  for (const a of arrs) {
    out.set(a, o);
    o += a.length;
  }
  return out;
};

export function buildSpecimen(seed: string): Specimen3D {
  const r = rng(hash(seed.toLowerCase() + ":3d"));
  const R = 1;
  const shells = 2 + Math.floor(r() * 2); // 2..3
  const detailOuter = 2 + Math.floor(r() * 2); // 2..3 → 42..92 pores
  const useDodeca = r() > 0.5;
  const crown = r() > 0.45;
  const spineLen = 0.55 + r() * 0.45;
  const twist = r() * Math.PI;

  // shells: an outer honeycomb, then smaller shells inside
  const shell = honeycomb(R, detailOuter, twist);
  const outer = shell.lines;
  const nodes = shell.nodes;

  const innerArrs: Float32Array[] = [];
  const radii = [R];
  for (let i = 1; i < shells; i++) {
    const rad = radii[i - 1] * (0.5 + r() * 0.14);
    radii.push(rad);
    if (i === 1) {
      innerArrs.push(honeycomb(rad, Math.max(1, detailOuter - 1), twist * 1.7).lines);
    } else {
      const g = new THREE.DodecahedronGeometry(rad, 0);
      g.rotateX(twist * 0.5 * i);
      innerArrs.push(edges(g));
      g.dispose();
    }
  }
  const inner = concat(innerArrs);

  // spine directions from the base polyhedron
  const base = useDodeca ? new THREE.DodecahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, 0);
  base.rotateY(twist);
  const dirs = uniqueVertices(base).map((v) => v.normalize());
  base.dispose();

  const spineArr: number[] = [];
  const tipArr: number[] = [];
  let reach = R;
  dirs.forEach((d, i) => {
    const len = spineLen * (i % 3 === 0 ? 1 : 0.78 + r() * 0.2);
    const a = d.clone().multiplyScalar(R);
    const b = d.clone().multiplyScalar(R + len);
    spineArr.push(a.x, a.y, a.z, b.x, b.y, b.z);
    tipArr.push(b.x, b.y, b.z);
    reach = Math.max(reach, R + len);
    if (crown) {
      // a crossbar two thirds of the way out, perpendicular to the spine
      const m = d.clone().multiplyScalar(R + len * 0.62);
      const perp = new THREE.Vector3().crossVectors(d, Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize().multiplyScalar(0.09);
      spineArr.push(m.x - perp.x, m.y - perp.y, m.z - perp.z, m.x + perp.x, m.y + perp.y, m.z + perp.z);
    }
  });

  // struts from the innermost shell to the outer one, along the spine directions
  const strutArr: number[] = [];
  const rin = radii[radii.length - 1];
  dirs.forEach((d) => {
    const a = d.clone().multiplyScalar(rin);
    const b = d.clone().multiplyScalar(R);
    strutArr.push(a.x, a.y, a.z, b.x, b.y, b.z);
  });

  return {
    outer,
    inner,
    struts: new Float32Array(strutArr),
    spines: new Float32Array(spineArr),
    tips: new Float32Array(tipArr),
    nodes,
    spineDirs: dirs,
    radius: R,
    reach,
  };
}
