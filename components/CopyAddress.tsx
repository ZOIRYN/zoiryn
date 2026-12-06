"use client";

import { useState } from "react";

export function CopyAddress({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {}
      }}
      className="btn-dark btn-sm !px-3 !py-1.5 !text-[12px]"
      aria-label="Copy contract address"
    >
      {done ? "Copied" : "Copy"}
    </button>
  );
}
