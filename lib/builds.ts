import { cacheLife } from "next/cache";

/** What the team ships, read from the public repository's Atom feeds (no API key, no rate-limited API). */

export const REPO = "ZOIRYN/zoiryn";
export const REPO_URL = `https://github.com/${REPO}`;

export type Ship = { kind: "commit" | "release"; id: string; title: string; url: string; at: number };

const unescape = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

function entries(xml: string) {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1]);
}
const tag = (e: string, name: string) => e.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1]?.trim() ?? "";
const href = (e: string) => e.match(/<link[^>]*href="([^"]+)"/)?.[1] ?? "";

async function feed(path: string): Promise<string> {
  const res = await fetch(`${REPO_URL}/${path}`, { headers: { accept: "application/atom+xml" } });
  if (!res.ok) throw new Error(`feed ${path}: ${res.status}`);
  return res.text();
}

/** Recent commits on main and published releases, newest first. */
export async function shipLog(): Promise<Ship[] | null> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 900, expire: 86_400 });
  try {
    const [commits, releases] = await Promise.all([feed("commits/main.atom"), feed("releases.atom").catch(() => "")]);
    const out: Ship[] = [];
    for (const e of entries(commits)) {
      const sha = tag(e, "id").split("/").pop() ?? "";
      // the full first line lives in the <pre> of the content; the title may be cut
      const pre = unescape(tag(e, "content")).replace(/<[^>]+>/g, "").trim();
      const title = (pre.split("\n")[0] || unescape(tag(e, "title"))).trim();
      if (!sha || !title) continue;
      out.push({ kind: "commit", id: sha.slice(0, 7), title, url: href(e), at: Date.parse(tag(e, "updated")) / 1000 });
    }
    for (const e of entries(releases)) {
      const title = unescape(tag(e, "title"));
      const url = href(e);
      if (!title || !url) continue;
      out.push({ kind: "release", id: url.split("/").pop() ?? "", title, url, at: Date.parse(tag(e, "updated")) / 1000 });
    }
    return out.filter((s) => Number.isFinite(s.at)).sort((a, b) => b.at - a.at);
  } catch {
    return null;
  }
}
