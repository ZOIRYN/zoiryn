import Link from "next/link";
import { connection } from "next/server";
import { fieldNotes } from "@/lib/notes";
import { net, type ChainKey } from "@/lib/chain";
import { amount, catalogNo, nowSeconds } from "@/lib/format";
import { tokenBurns } from "@/lib/reads";
import { fieldPage, fieldReadable, type FieldAgent } from "@/lib/field";

function ago(at: number, now: number) {
  const s = Math.max(0, now - at);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** A naturalist's field notebook: what happened in the archive lately. */
export async function FieldNotes({ chain, limit = 10 }: { chain: ChainKey; limit?: number }) {
  await connection();
  const notes = await fieldNotes(chain, limit);
  const now = nowSeconds();
  if (!notes.length) return <Meanwhile chain={chain} />;
  return (
    <ol className="divide-y divide-rule border-y border-rule">
      {notes.map((n, i) => {
        const body = (
          <>
            <span className="font-mono text-[11px] text-ink-faint">{ago(n.at, now)}</span>
            <span className={`font-display text-[17px] ${n.tone === "seal" ? "text-seal" : n.tone === "amber" ? "text-amber" : "text-ink-faint"}`}>{n.plate}</span>
            <span className="text-[15px] leading-snug text-ink-soft group-hover:text-ink">{n.text}</span>
          </>
        );
        return (
          <li key={i}>
            {n.href ? (
              <Link href={n.href} className="group grid grid-cols-[82px_44px_1fr] items-baseline gap-3 py-3.5 transition-colors">
                {body}
              </Link>
            ) : (
              <div className="grid grid-cols-[82px_44px_1fr] items-baseline gap-3 py-3.5">{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Before the first registration the archive has nothing to report, but the chain does: the
 * latest $ZOIRYN burns and the newest agents in the shared ERC-8004 registry. Both are read
 * live; nothing here is a placeholder.
 */
async function Meanwhile({ chain }: { chain: ChainKey }) {
  const { isLive, network, explorer } = net(chain);
  const now = nowSeconds();
  const [burns, field] = await Promise.all([
    tokenBurns(chain).catch(() => null),
    fieldReadable(chain) ? fieldPage(chain, 1).catch(() => null) : Promise.resolve(null),
  ]);
  const recentBurns = (burns ?? []).slice(0, 3);
  // the home page shows only entries that read as a named agent with a description; test
  // mints and names that are code or links stay on /field, where everything is listed as written
  const presentable = (a: FieldAgent) => {
    const name = a.file?.name?.trim() ?? "";
    return (
      name.length >= 3 &&
      name.length <= 60 &&
      Boolean(a.file?.description?.trim()) &&
      !/[$`<>{}]|https?:|\b(curl|wget|eval|script)\b|^(shipped |test|agent\s*#?\d)/i.test(name)
    );
  };
  // one per collection: "Moon Mews #12" and "#11" are the same story told twice
  const stem = (a: FieldAgent) => (a.file?.name ?? "").replace(/\s*#?\d+$/, "").toLowerCase();
  const newcomers = (field?.agents ?? []).filter(presentable).filter((a, i, all) => all.findIndex((b) => stem(b) === stem(a)) === i).slice(0, 3);
  const row = "grid grid-cols-[82px_44px_1fr] items-baseline gap-3 py-3.5";
  return (
    <div>
      <div className="rounded-[4px] border border-dashed border-rule px-6 py-5">
        <p className="text-[15px] text-ink-soft">
          {isLive ? "No agent is on file yet. The first registration will appear here." : `Activity will appear here once the registry is live on ${network.name}.`}
        </p>
        {isLive && (
          <Link href="/file" className="link-ink mt-2 inline-block text-[15px]">
            File the first agent <span aria-hidden>→</span>
          </Link>
        )}
      </div>
      {(recentBurns.length > 0 || newcomers.length > 0) && (
        <>
          <p className="mt-8 font-sc text-[11px] text-ink-faint">Meanwhile on {network.name}</p>
          <ol className="mt-3 divide-y divide-rule border-y border-rule">
            {recentBurns.map((b) => (
              <li key={b.tx}>
                <a href={explorer("tx", b.tx)} target="_blank" rel="noreferrer" className={`group ${row}`}>
                  <span className="font-mono text-[11px] text-ink-faint">{ago(b.at, now)}</span>
                  <span className="font-mono text-[11px] text-amber">burn</span>
                  <span className="text-[15px] leading-snug text-ink-soft group-hover:text-ink">
                    {amount(b.amount)} $ZOIRYN burned, sent to 0x…dEaD <span className="font-mono text-[12px] text-ink-faint">↗</span>
                  </span>
                </a>
              </li>
            ))}
            {newcomers.map((a) => (
              <li key={a.id}>
                <Link href={`/field/${a.id}`} className={`group ${row}`}>
                  <span className="font-mono text-[11px] text-ink-faint">#{a.id.toLocaleString("en-US")}</span>
                  <span className="font-mono text-[11px] text-ink-faint">8004</span>
                  <span className="text-[15px] leading-snug text-ink-soft group-hover:text-ink">
                    {a.file?.name} entered the ERC-8004 registry
                    {a.zoiryn ? `, on file as ${catalogNo(a.zoiryn)}` : ". Not on file at ZOIRYN yet"}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
          {newcomers.length > 0 && (
            <Link href="/field" className="link-ink mt-3 inline-block text-[14px]">
              Every agent in the field <span aria-hidden>→</span>
            </Link>
          )}
        </>
      )}
    </div>
  );
}

export function FieldNotesFallback() {
  return <div className="h-64 animate-pulse rounded-[4px] border border-rule" />;
}
