import type { MetadataRoute } from "next";
import { archiveCount } from "@/lib/archive";
import { CHAIN_KEYS, multiChain, net, DEFAULT_CHAIN } from "@/lib/chain";
import { fieldReadable } from "@/lib/field";

const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://zoiryn.com").replace(/\/$/, "");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = [];
  // Robinhood Chain pages at their plain address, Elysium pages with ?chain=elysium
  for (const key of multiChain ? CHAIN_KEYS : [DEFAULT_CHAIN]) {
    const { share, tokenLive } = net(key);
    const url = (path: string) => `${base}${share(path)}`;
    const weight = key === DEFAULT_CHAIN ? 1 : 0.8;
    pages.push(
      { url: url("/"), changeFrequency: "daily", priority: 1 * weight },
      { url: url("/archive"), changeFrequency: "hourly", priority: 0.9 * weight },
      { url: url("/ranks"), changeFrequency: "daily", priority: 0.8 * weight },
      { url: url("/arena"), changeFrequency: "daily", priority: 0.7 * weight },
      { url: url("/court"), changeFrequency: "daily", priority: 0.7 * weight },
      { url: url("/file"), changeFrequency: "monthly", priority: 0.6 * weight },
      { url: url("/keeper"), changeFrequency: "monthly", priority: 0.5 * weight },
      { url: url("/docs"), changeFrequency: "weekly", priority: 0.7 * weight },
      { url: url("/faq"), changeFrequency: "monthly", priority: 0.7 * weight },
      { url: url("/brand"), changeFrequency: "yearly", priority: 0.3 * weight },
      { url: url("/check"), changeFrequency: "monthly", priority: 0.7 * weight },
      { url: url("/method"), changeFrequency: "monthly", priority: 0.7 * weight },
      { url: url("/search"), changeFrequency: "monthly", priority: 0.5 * weight },
      { url: url("/status"), changeFrequency: "hourly", priority: 0.3 * weight },
      { url: url("/log"), changeFrequency: "daily", priority: 0.5 * weight },
    );
    if (fieldReadable(key)) pages.push({ url: url("/field"), changeFrequency: "hourly", priority: 0.8 * weight });
    if (tokenLive) pages.push({ url: url("/token"), changeFrequency: "weekly", priority: 0.6 * weight });
    const n = (await archiveCount(key)) ?? 0;
    for (let id = 1; id <= Math.min(n, 5000); id++) {
      pages.push({ url: url(`/archive/${id}`), changeFrequency: "daily", priority: 0.5 * weight });
    }
  }
  return pages;
}
