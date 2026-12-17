"use client";

import { Specimen } from "@/lib/specimen";

/**
 * The same engraving, drawn from its seed in the browser too, so a page of many specimens
 * sends each one's seed to the client instead of its full path data a second time.
 */
export function SpecimenLite(props: { seed: string; className?: string; detail?: number; title?: string }) {
  return <Specimen {...props} />;
}
