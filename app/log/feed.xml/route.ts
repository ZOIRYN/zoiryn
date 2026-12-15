import { REPO_URL, shipLog } from "@/lib/builds";
import { SITE_URL } from "@/lib/check";

/** Atom feed of the builder log: commits on main and releases, newest first. */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
const iso = (at: number) => new Date(at * 1000).toISOString();

export async function GET() {
  const log = (await shipLog()) ?? [];
  const updated = log[0] ? iso(log[0].at) : new Date().toISOString();
  const entries = log
    .map(
      (s) => `  <entry>
    <id>${esc(s.url)}</id>
    <title>${esc(s.kind === "release" ? `Release: ${s.title}` : s.title)}</title>
    <link rel="alternate" type="text/html" href="${esc(s.url)}"/>
    <updated>${iso(s.at)}</updated>
    <summary>${esc(s.kind === "release" ? `Release ${s.id}` : `Commit ${s.id} on main`)}</summary>
  </entry>`,
    )
    .join("\n");
  const body = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${SITE_URL}/log</id>
  <title>ZOIRYN builder log</title>
  <subtitle>What the ZOIRYN team ships, read from ${REPO_URL}</subtitle>
  <link rel="self" type="application/atom+xml" href="${SITE_URL}/log/feed.xml"/>
  <link rel="alternate" type="text/html" href="${SITE_URL}/log"/>
  <author><name>ZOIRYN</name><uri>${SITE_URL}</uri></author>
  <updated>${updated}</updated>
${entries}
</feed>
`;
  return new Response(body, {
    headers: { "content-type": "application/atom+xml; charset=utf-8", "cache-control": "public, max-age=900, s-maxage=900" },
  });
}
