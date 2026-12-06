"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { buildSpecimen } from "@/lib/specimen3d";
import { AMBER, Jar, lineMaterial, Motes, pointMaterial, PRINT, SEAL, SpecimenBody, useFitCamera, useTurntable, type BodyHandle } from "./parts";

const ss = (x: number, a: number, b: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const tmp = new THREE.Color();

function tintBody(h: BodyHandle | null, k: number, seal: number) {
  if (!h) return;
  tmp.copy(PRINT).lerp(SEAL, seal);
  h.outer.opacity = 0.42 * k;
  h.lines.opacity = 0.3 * k;
  h.spines.opacity = 0.75 * k;
  h.nodes.opacity = 0.75 * k;
  h.tips.opacity = 0.95 * k;
  h.core.uniforms.uOpacity.value = 0.55 * k;
  h.spines.color.copy(tmp);
  h.outer.color.copy(tmp);
  h.tips.color.copy(tmp);
}

function circle(r: number, seg = 160) {
  const p: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const b = ((i + 1) / seg) * Math.PI * 2;
    p.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(b) * r, 0, Math.sin(b) * r);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(p), 3));
  return g;
}

const TICKS = 72;

function Content({ progress, still }: { progress: React.RefObject<number>; still: boolean }) {
  const data = useMemo(() => buildSpecimen("zoiryn-primus"), []);
  const twinData = useMemo(() => buildSpecimen("zoiryn-rival"), []);
  const heirData = useMemo(() => buildSpecimen("zoiryn-heir"), []);

  const body = useRef<BodyHandle | null>(null);
  const twin = useRef<BodyHandle | null>(null);
  const heir = useRef<BodyHandle | null>(null);
  const main = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);
  const twinG = useRef<THREE.Group>(null);
  const heirG = useRef<THREE.Group>(null);
  const ringG = useRef<THREE.Group>(null);
  const dialG = useRef<THREE.Group>(null);
  const jarOpacity = useRef(0);
  useTurntable(spin, still ? 0 : 0.16);
  useFitCamera(3.35, 2.85, 10.5);

  const fx = useMemo(() => {
    // bond: two amber orbits
    const ringA = circle(1.62);
    const ringB = circle(1.74);
    const ringMat = lineMaterial(AMBER, 0);
    // work: particles running out along three spines and back
    const dirs = data.spineDirs.slice(0, 4);
    const per = 14;
    const flowGeo = new THREE.BufferGeometry();
    flowGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(dirs.length * per * 3), 3));
    const flowMat = pointMaterial(AMBER, 0.06, 0);
    const laneGeo = new THREE.BufferGeometry();
    laneGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(dirs.flatMap((d) => [d.x * 0.3, d.y * 0.3, d.z * 0.3, d.x * 2.6, d.y * 2.6, d.z * 2.6])), 3),
    );
    const laneMat = lineMaterial(AMBER, 0);
    // grade: a dial of ticks
    const t: number[] = [];
    for (let i = 0; i < TICKS; i++) {
      const a = Math.PI / 2 - (i / TICKS) * Math.PI * 2;
      const r1 = 2.05;
      const r2 = i % 6 === 0 ? 2.28 : 2.17;
      t.push(Math.cos(a) * r1, Math.sin(a) * r1, 0, Math.cos(a) * r2, Math.sin(a) * r2, 0);
    }
    const tickArr = new Float32Array(t);
    const dialFaint = new THREE.BufferGeometry();
    dialFaint.setAttribute("position", new THREE.BufferAttribute(tickArr, 3));
    const dialBright = new THREE.BufferGeometry();
    dialBright.setAttribute("position", new THREE.BufferAttribute(tickArr.slice(), 3));
    const faintMat = lineMaterial(PRINT, 0);
    const brightMat = lineMaterial(PRINT, 0);
    return { ringA, ringB, ringMat, dirs, per, flowGeo, flowMat, laneGeo, laneMat, dialFaint, dialBright, faintMat, brightMat };
  }, [data]);

  useFrame(({ clock, camera }) => {
    const p = progress.current ?? 0;
    const t = clock.elapsedTime;
    const fade = 1 - ss(p, 7, 7.7);

    // I · born: grows from a spore
    const grow = 0.34 + 0.3 * ss(p, 0, 1) + 0.16 * ss(p, 2, 3) + 0.1 * ss(p, 4, 5);
    if (main.current) {
      main.current.scale.setScalar((grow * 1.62) / data.reach);
      // VI · tested: steps aside for a rival
      const aside = ss(p, 5, 5.5) * (1 - ss(p, 6.4, 7));
      main.current.position.x = -0.8 * aside;
      // VII · judged: a shudder
      const judged = ss(p, 6, 6.3) * (1 - ss(p, 6.6, 7));
      main.current.position.y = still ? 0 : Math.sin(t * 38) * 0.025 * judged;
      // VIII · inherited: drifts up and away
      main.current.position.y += 0.9 * ss(p, 7, 8);
    }
    const seal = ss(p, 6, 6.35) * (1 - ss(p, 6.75, 7.2));
    tintBody(body.current, (0.35 + 0.65 * ss(p, 0.1, 0.9)) * (1 - 0.82 * ss(p, 7, 7.8)), seal);

    // II · housed
    jarOpacity.current = ss(p, 1, 1.6) * fade;

    // III · bonded: amber orbits close in when the bond is cut
    const bond = ss(p, 2, 2.6) * (1 - ss(p, 7, 7.5));
    fx.ringMat.opacity = 0.85 * bond;
    fx.ringMat.color.copy(AMBER).lerp(SEAL, seal);
    if (ringG.current) {
      ringG.current.rotation.set(1.15 + Math.sin(t * 0.3) * 0.08, t * 0.25, 0.25);
      ringG.current.scale.setScalar((0.82 + 0.18 * ss(p, 2, 2.8)) * (1 - 0.2 * ss(p, 6.2, 6.8)) * grow * 1.35);
      ringG.current.position.x = main.current?.position.x ?? 0;
    }

    // IV · at work: calls run out along the allowed lanes
    const work = ss(p, 3, 3.4) * (1 - ss(p, 4.3, 4.9));
    fx.flowMat.opacity = 0.95 * work;
    fx.laneMat.opacity = 0.22 * work;
    const pos = fx.flowGeo.attributes.position as THREE.BufferAttribute;
    fx.dirs.forEach((d, di) => {
      for (let j = 0; j < fx.per; j++) {
        const u = ((still ? 0 : t * 0.35) + j / fx.per + di * 0.17) % 1;
        const r = 0.3 + u * 2.3;
        pos.setXYZ(di * fx.per + j, d.x * r, d.y * r, d.z * r);
      }
    });
    pos.needsUpdate = true;

    // V · graded: the dial fills to the score
    const graded = ss(p, 4, 4.4) * (1 - ss(p, 5.6, 6.1));
    fx.faintMat.opacity = 0.2 * graded;
    fx.brightMat.opacity = 0.95 * graded;
    const filled = Math.floor(TICKS * 0.912 * ss(p, 4.1, 4.95));
    fx.dialBright.setDrawRange(0, filled * 2);
    if (dialG.current) dialG.current.quaternion.copy(camera.quaternion);

    // VI · tested: a rival enters the jar
    const rival = ss(p, 5.05, 5.55) * (1 - ss(p, 6.35, 6.9));
    tintBody(twin.current, rival, 0);
    if (twinG.current) {
      twinG.current.position.x = 1.32 + 0.5 * (1 - rival);
      twinG.current.rotation.y = -t * 0.2;
      twinG.current.scale.setScalar((0.54 * 1.62) / twinData.reach);
    }

    // VIII · inherited: a small heir appears where the agent was
    const inherit = ss(p, 7.25, 7.9);
    tintBody(heir.current, inherit, 0);
    if (heirG.current) {
      heirG.current.scale.setScalar(((0.12 + 0.2 * inherit) * 1.62) / heirData.reach);
      heirG.current.rotation.y = t * 0.3;
      heirG.current.position.y = -0.55;
    }
    if (heir.current) {
      heir.current.tips.color.copy(AMBER);
      heir.current.spines.color.copy(AMBER);
    }
  });

  return (
    <group position={[0, -0.05, 0]}>
      <Jar radius={2.25} height={4.6} opacityRef={jarOpacity} />
      <Motes radius={2.1} height={4.4} count={180} opacityRef={jarOpacity} still={still} />
      <group ref={main}>
        <group ref={spin}>
          <SpecimenBody data={data} handle={body} />
        </group>
      </group>
      <group ref={ringG}>
        <lineSegments geometry={fx.ringA} material={fx.ringMat} />
        <lineSegments geometry={fx.ringB} material={fx.ringMat} />
      </group>
      <points geometry={fx.flowGeo} material={fx.flowMat} />
      <lineSegments geometry={fx.laneGeo} material={fx.laneMat} />
      <group ref={dialG}>
        <lineSegments geometry={fx.dialFaint} material={fx.faintMat} />
        <lineSegments geometry={fx.dialBright} material={fx.brightMat} />
      </group>
      <group ref={twinG}>
        <SpecimenBody data={twinData} handle={twin} dim={0} />
      </group>
      <group ref={heirG}>
        <SpecimenBody data={heirData} handle={heir} dim={0} />
      </group>
    </group>
  );
}

export default function LifeScene({
  progress,
  active = true,
  still = false,
  onReady,
}: {
  progress: React.RefObject<number>;
  active?: boolean;
  still?: boolean;
  onReady?: () => void;
}) {
  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={[1, 1.75]}
      camera={{ fov: 30, position: [0, 0.4, 10.5] }}
      gl={{ antialias: true, alpha: true }}
      onCreated={() => requestAnimationFrame(() => onReady?.())}
    >
      <Content progress={progress} still={still} />
    </Canvas>
  );
}
