"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const HeroScene = dynamic(() => import("./HeroScene"), { ssr: false });
const LifeScene = dynamic(() => import("./LifeScene"), { ssr: false });
const ViewerScene = dynamic(() => import("./ViewerScene"), { ssr: false });

/** Renders only while on screen; paused frames cost nothing. */
function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, on] as const;
}

function webgl() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function useWebGL() {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => setOk(webgl()));
    return () => cancelAnimationFrame(id);
  }, []);
  return ok;
}

/** True when the visitor asked the system for less motion. */
export function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduce(mq.matches);
    const id = requestAnimationFrame(on);
    mq.addEventListener("change", on);
    return () => {
      cancelAnimationFrame(id);
      mq.removeEventListener("change", on);
    };
  }, []);
  return reduce;
}

/** Fades the canvas in once WebGL has drawn its first frame. */
function Reveal({ children }: { children: (ready: () => void) => React.ReactNode }) {
  const [shown, setShown] = useState(false);
  return (
    <div className={`absolute inset-0 transition-opacity duration-[1400ms] ease-out ${shown ? "opacity-100" : "opacity-0"}`}>
      {children(() => setShown(true))}
    </div>
  );
}

export function HeroSpecimen({ seed, fallback, className = "" }: { seed?: string; fallback: React.ReactNode; className?: string }) {
  const [ref, on] = useOnScreen<HTMLDivElement>();
  const gl = useWebGL();
  const still = useReducedMotion();
  return (
    <div ref={ref} className={className} role="img" aria-label="A three-dimensional radiolarian specimen in a glass jar. Drag to rotate.">
      {gl === false ? fallback : <Reveal>{(ready) => <HeroScene seed={seed} active={on} still={still} onReady={ready} />}</Reveal>}
    </div>
  );
}

export function LifeSpecimen({ progress, fallback, className = "" }: { progress: React.RefObject<number>; fallback: React.ReactNode; className?: string }) {
  const [ref, on] = useOnScreen<HTMLDivElement>();
  const gl = useWebGL();
  const still = useReducedMotion();
  return (
    <div ref={ref} className={className} role="img" aria-label="The specimen changing through the eight stages of an agent's lifecycle as you scroll.">
      {gl === false ? fallback : <Reveal>{(ready) => <LifeScene progress={progress} active={on} still={still} onReady={ready} />}</Reveal>}
    </div>
  );
}

export function SpecimenViewer({ seed, dim, fallback, className = "" }: { seed: string; dim?: number; fallback: React.ReactNode; className?: string }) {
  const [ref, on] = useOnScreen<HTMLDivElement>();
  const gl = useWebGL();
  const still = useReducedMotion();
  return (
    <div ref={ref} className={className} role="img" aria-label="Three-dimensional specimen generated from this wallet. Drag to rotate.">
      {gl === false ? fallback : <Reveal>{(ready) => <ViewerScene seed={seed} dim={dim} active={on} still={still} onReady={ready} />}</Reveal>}
    </div>
  );
}
