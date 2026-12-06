"use client";

import { useState } from "react";

/** Copy the record's link, or post it to X with its share card. */
export function ShareBar({ path, text }: { path: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const url = () => (typeof window !== "undefined" ? `${window.location.origin}${path}` : path);
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className="btn-line btn-sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url());
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          } catch {}
        }}
      >
        {copied ? "Link copied" : "Copy link"}
      </button>
      <button
        type="button"
        className="btn-line btn-sm"
        onClick={() => window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url())}`, "_blank", "noopener,noreferrer")}
      >
        Share on X <span aria-hidden>↗</span>
      </button>
    </div>
  );
}
