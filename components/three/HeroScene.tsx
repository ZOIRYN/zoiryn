"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { buildSpecimen } from "@/lib/specimen3d";
import { Jar, Motes, SpecimenBody, useFitCamera, useTurntable } from "./parts";

function Content({ seed, still }: { seed: string; still: boolean }) {
  const data = useMemo(() => buildSpecimen(seed), [seed]);
  const spin = useRef<THREE.Group>(null);
  const float = useRef<THREE.Group>(null);
  useTurntable(spin, still ? 0 : 0.2);
  useFitCamera(2.1, 2.45, 10.6);
  useFrame(({ clock }) => {
    if (float.current && !still) float.current.position.y = Math.sin(clock.elapsedTime * 0.55) * 0.07;
  });
  const s = 1.5 / data.reach;
  return (
    <group position={[0, -0.15, 0]}>
      <Jar radius={1.72} height={3.8} />
      <Motes radius={1.6} height={3.6} still={still} />
      <group ref={float}>
        <group ref={spin} scale={s}>
          <SpecimenBody data={data} />
        </group>
      </group>
    </group>
  );
}

export default function HeroScene({
  seed = "zoiryn-primus",
  active = true,
  still = false,
  onReady,
}: {
  seed?: string;
  active?: boolean;
  still?: boolean;
  onReady?: () => void;
}) {
  return (
    <Canvas
      frameloop={active ? "always" : "never"}
      dpr={[1, 1.75]}
      camera={{ fov: 30, position: [0, 0.9, 10.6] }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ camera }) => {
        camera.lookAt(0, -0.1, 0);
        requestAnimationFrame(() => onReady?.());
      }}
    >
      <Content seed={seed} still={still} />
    </Canvas>
  );
}
