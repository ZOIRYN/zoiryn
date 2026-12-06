import type { MetadataRoute } from "next";
import { archiveCount } from "@/lib/archive";
import { tokenLive } from "@/lib/chain";

const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://zoiryn.com").replace(/\/$/, "");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/archive`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${base}/ranks`, changeFrequency: "daily", priority: 0.8 },
    { url: `${base}/arena`, changeFrequency: "daily", priority: 0.7 },
    { url: `${base}/court`, changeFrequency: "daily", priority: 0.7 },
    { url: `${base}/file`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/keeper`, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/docs`, changeFrequency: "weekly", priority: 0.7 },
  ];
  if (tokenLive) pages.push({ url: `${base}/token`, changeFrequency: "weekly", priority: 0.6 });
  const n = (await archiveCount()) ?? 0;
  for (let id = 1; id <= Math.min(n, 5000); id++) {
    pages.push({ url: `${base}/archive/${id}`, changeFrequency: "daily", priority: 0.5 });
  }
  return pages;
}
