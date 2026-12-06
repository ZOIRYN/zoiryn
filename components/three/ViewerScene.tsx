"use client";

import { useMemo, useRef } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import { buildSpecimen } from "@/lib/specimen3d";
import { SpecimenBody, useTurntable } from "./parts";

function Content({ seed, dim, still }: { seed: string; dim: number; still: boolean }) {
  const data = useMemo(() => buildSpecimen(seed), [seed]);
  const spin = useRef<THREE.Group>(null);
  useTurntable(spin, still ? 0 : 0.22);
  return (
    <group ref={spin} scale={1.9 / data.reach}>
      <SpecimenBody data={data} dim={dim} />
    </group>
  );
}

/** One agent's own organism, seeded by its wallet. Faded when its file is closed. */
export default function ViewerScene({
  seed,
  active = true,
  dim = 1,
  still = false,
  onReady,
}: {
  seed: string;
  active?: boolean;
  dim?: number;
  still?: boolean;
  onReady?: () => void;
}) {
  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={[1, 1.75]}
      camera={{ fov: 30, position: [0, 0, 8] }}
      gl={{ antialias: true, alpha: true }}
      onCreated={() => requestAnimationFrame(() => onReady?.())}
    >
      <Content seed={seed} dim={dim} still={still} />
    </Canvas>
  );
}
