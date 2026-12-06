"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Specimen3D } from "@/lib/specimen3d";

export const PRINT = new THREE.Color("#e9f1f4");
export const AMBER = new THREE.Color("#e0a83a");
export const SEAL = new THREE.Color("#e5694a");

export function lineMaterial(color = PRINT, opacity = 0.6) {
  return new THREE.LineBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
}

export function pointMaterial(color = PRINT, size = 0.035, opacity = 0.9) {
  return new THREE.PointsMaterial({ color, size, sizeAttenuation: true, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
}

/** Glass edge glow: bright where the surface turns away from the eye. */
export function fresnelMaterial(color = PRINT, power = 2.6, opacity = 0.5) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: color.clone() }, uPower: { value: power }, uOpacity: { value: opacity } },
    vertexShader: `
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uPower; uniform float uOpacity;
      varying vec3 vN; varying vec3 vV;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), uPower);
        gl_FragColor = vec4(uColor, f * uOpacity);
      }`,
  });
}

function geo(arr: Float32Array) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
  return g;
}

export type BodyHandle = {
  group: THREE.Group;
  outer: THREE.LineBasicMaterial;
  lines: THREE.LineBasicMaterial;
  spines: THREE.LineBasicMaterial;
  nodes: THREE.PointsMaterial;
  tips: THREE.PointsMaterial;
  core: THREE.ShaderMaterial;
  nodeGeo: THREE.BufferGeometry;
  baseNodes: Float32Array;
};

/** The organism itself, drawn in light. */
export function SpecimenBody({ data, handle, dim = 1 }: { data: Specimen3D; handle?: React.RefObject<BodyHandle | null>; dim?: number }) {
  const group = useRef<THREE.Group>(null);
  const parts = useMemo(() => {
    const nodeGeo = geo(new Float32Array(data.nodes));
    return {
      outerGeo: geo(data.outer),
      innerGeo: geo(data.inner),
      strutGeo: geo(data.struts),
      spineGeo: geo(data.spines),
      tipGeo: geo(data.tips),
      nodeGeo,
      outer: lineMaterial(PRINT, 0.42 * dim),
      lines: lineMaterial(PRINT, 0.3 * dim),
      spines: lineMaterial(PRINT, 0.75 * dim),
      nodes: pointMaterial(PRINT, 0.028, 0.75 * dim),
      tips: pointMaterial(PRINT, 0.07, 0.95 * dim),
      core: fresnelMaterial(PRINT, 1.6, 0.55 * dim),
    };
  }, [data, dim]);

  useEffect(() => {
    if (handle && group.current) {
      handle.current = {
        group: group.current,
        outer: parts.outer,
        lines: parts.lines,
        spines: parts.spines,
        nodes: parts.nodes,
        tips: parts.tips,
        core: parts.core,
        nodeGeo: parts.nodeGeo,
        baseNodes: data.nodes,
      };
    }
    return () => {
      Object.values(parts).forEach((p) => (p as { dispose?: () => void }).dispose?.());
    };
  }, [parts, handle, data.nodes]);

  return (
    <group ref={group}>
      <lineSegments geometry={parts.outerGeo} material={parts.outer} />
      <lineSegments geometry={parts.innerGeo} material={parts.lines} />
      <lineSegments geometry={parts.strutGeo} material={parts.lines} />
      <lineSegments geometry={parts.spineGeo} material={parts.spines} />
      <points geometry={parts.nodeGeo} material={parts.nodes} />
      <points geometry={parts.tipGeo} material={parts.tips} />
      <mesh material={parts.core}>
        <sphereGeometry args={[data.radius * 0.22, 32, 32]} />
      </mesh>
    </group>
  );
}

/** A specimen jar: glass seen only at its edges, a lid, a base ring. */
export function Jar({ radius = 1.9, height = 4.2, opacityRef }: { radius?: number; height?: number; opacityRef?: React.RefObject<number> }) {
  const mats = useMemo(
    () => ({
      glass: fresnelMaterial(PRINT, 3.2, 0.55),
      lid: fresnelMaterial(PRINT, 1.4, 0.35),
      rim: lineMaterial(PRINT, 0.35),
    }),
    [],
  );
  const rings = useMemo(() => {
    const pts: number[] = [];
    const seg = 96;
    for (const [y, r] of [
      [-height / 2, radius],
      [-height / 2 + 0.05, radius * 0.96],
      [height / 2, radius],
      [height / 2 + 0.28, radius * 0.82],
    ] as const) {
      for (let i = 0; i < seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const b = ((i + 1) / seg) * Math.PI * 2;
        pts.push(Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(b) * r, y, Math.sin(b) * r);
      }
    }
    return geo(new Float32Array(pts));
  }, [radius, height]);

  useFrame(() => {
    const o = opacityRef?.current ?? 1;
    mats.glass.uniforms.uOpacity.value = 0.55 * o;
    mats.lid.uniforms.uOpacity.value = 0.35 * o;
    mats.rim.opacity = 0.35 * o;
  });

  return (
    <group>
      <mesh material={mats.glass}>
        <cylinderGeometry args={[radius, radius, height, 96, 1, true]} />
      </mesh>
      <mesh material={mats.lid} position={[0, height / 2 + 0.14, 0]}>
        <cylinderGeometry args={[radius * 0.82, radius * 0.82, 0.28, 96, 1, true]} />
      </mesh>
      <lineSegments geometry={rings} material={mats.rim} />
    </group>
  );
}

/** Motes suspended in formalin, rising very slowly. */
export function Motes({
  count = 240,
  radius = 1.75,
  height = 4,
  opacityRef,
  still = false,
}: {
  count?: number;
  radius?: number;
  height?: number;
  opacityRef?: React.RefObject<number>;
  still?: boolean;
}) {
  const { g, m, speed } = useMemo(() => {
    const r = (s: number) => {
      const x = Math.sin(s * 127.1) * 43758.5453;
      return x - Math.floor(x);
    };
    const p = new Float32Array(count * 3);
    const speed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = r(i + 1) * Math.PI * 2;
      const d = Math.sqrt(r(i + 2.3)) * radius * 0.95;
      p[i * 3] = Math.cos(a) * d;
      p[i * 3 + 1] = (r(i + 7.7) - 0.5) * height;
      p[i * 3 + 2] = Math.sin(a) * d;
      speed[i] = 0.02 + r(i + 3.1) * 0.06;
    }
    return { g: geo(p), m: pointMaterial(AMBER, 0.022, 0.55), speed };
  }, [count, radius, height]);

  useFrame((_, dt) => {
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      let y = pos.getY(i) + (still ? 0 : speed[i] * dt);
      if (y > height / 2) y -= height;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    m.opacity = 0.55 * (opacityRef?.current ?? 1);
  });

  return <points geometry={g} material={m} />;
}

/** Drag to turn the specimen; it settles back into a slow drift of its own. */
export function useTurntable(target: React.RefObject<THREE.Object3D | null>, idle = 0.18) {
  const { gl } = useThree();
  const state = useRef({ down: false, x: 0, y: 0, spin: idle, pitch: 0, tiltX: 0, tiltY: 0 });

  useEffect(() => {
    const el = gl.domElement;
    const s = state.current;
    const down = (e: PointerEvent) => {
      s.down = true;
      s.x = e.clientX;
      s.y = e.clientY;
      el.setPointerCapture(e.pointerId);
      el.style.cursor = "grabbing";
    };
    const move = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      s.tiltX = ((e.clientY - rect.top) / rect.height - 0.5) * 0.3;
      s.tiltY = ((e.clientX - rect.left) / rect.width - 0.5) * 0.3;
      if (!s.down) return;
      s.spin = (e.clientX - s.x) * 0.9;
      s.pitch = THREE.MathUtils.clamp(s.pitch + (e.clientY - s.y) * 0.006, -0.7, 0.7);
      s.x = e.clientX;
      s.y = e.clientY;
    };
    const up = () => {
      s.down = false;
      el.style.cursor = "grab";
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.style.cursor = "grab";
    el.style.touchAction = "pan-y";
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [gl]);

  useFrame((_, dt) => {
    const o = target.current;
    if (!o) return;
    const s = state.current;
    const k = 1 - Math.exp(-dt * 1.6);
    if (!s.down) {
      s.spin += (idle - s.spin) * k;
      s.pitch *= 1 - k * 0.5;
    }
    o.rotation.y += s.spin * dt;
    o.rotation.x += (s.pitch + s.tiltX - o.rotation.x) * k;
    o.rotation.z += (-s.tiltY * 0.5 - o.rotation.z) * k;
  });
}

/** Pull the camera back until a box of halfW × halfH (world units) fits the canvas. */
export function useFitCamera(halfW: number, halfH: number, minZ: number) {
  const { camera, size } = useThree();
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const v = THREE.MathUtils.degToRad(cam.fov) / 2;
    const aspect = size.width / Math.max(1, size.height);
    const zH = halfH / Math.tan(v);
    const zW = halfW / (Math.tan(v) * aspect);
    cam.position.z = Math.max(minZ, zH, zW);
    cam.updateProjectionMatrix();
  }, [camera, size, halfW, halfH, minZ]);
}
