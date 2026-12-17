import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { SITE_URL } from "./check";
import { safeUrl } from "./field";

/**
 * Does an agent's declared endpoint answer? One HEAD request (GET when HEAD is refused) from
 * the ZOIRYN server, https on a public host only, at most three redirects, four seconds. Any
 * HTTP reply below 500 counts as answering, except 404 and 410: an API that wants a key or a POST
 * still answers, an address that is gone does not.
 * Nothing it returns is read or kept beyond the status code and the time it took.
 */

export type Probe = {
  state: "answers" | "error" | "silent" | "skipped";
  code?: number;
  ms?: number;
  note: string;
  /** when the check ran, unix seconds */
  at: number;
};

const TIMEOUT = 4000;

async function once(url: URL, method: "HEAD" | "GET") {
  const res = await fetch(url, {
    method,
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { "user-agent": `ZOIRYN endpoint check (+${SITE_URL}/field)`, accept: "*/*" },
    cache: "no-store",
  });
  await res.body?.cancel().catch(() => {});
  return res;
}

export async function probeEndpoint(endpoint: string): Promise<Probe> {
  "use cache: remote";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });
  cacheTag("probe");
  const at = Math.floor(Date.now() / 1000);
  const raw = endpoint.trim();
  if (/^http:\/\//i.test(raw)) return { state: "skipped", note: "Plain http, not checked", at };
  if (!/^https:\/\//i.test(raw)) return { state: "skipped", note: "Not a web address, not checked", at };
  let target = safeUrl(raw);
  if (!target) return { state: "skipped", note: "Private or unusual address, not checked", at };
  const t0 = performance.now();
  try {
    for (let hop = 0; hop <= 3; hop++) {
      let res = await once(target, "HEAD");
      // some servers refuse or mishandle HEAD; ask once more with GET before judging
      if (res.status === 405 || res.status === 501 || res.status === 404) res = await once(target, "GET");
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        const next = safeUrl(new URL(res.headers.get("location")!, target).toString());
        if (!next) return { state: "skipped", note: "Redirects somewhere not checked", at };
        target = next;
        continue;
      }
      const ms = Math.round(performance.now() - t0);
      if (res.status >= 500) return { state: "error", code: res.status, ms, note: `Server error · ${res.status}`, at };
      if (res.status === 404 || res.status === 410) return { state: "error", code: res.status, ms, note: `Not found · ${res.status}`, at };
      return { state: "answers", code: res.status, ms, note: `Answers · ${res.status} · ${ms} ms`, at };
    }
    return { state: "silent", note: "Too many redirects", at };
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { state: "silent", note: timeout ? `No answer within ${TIMEOUT / 1000} s` : "Could not connect", at };
  }
}
