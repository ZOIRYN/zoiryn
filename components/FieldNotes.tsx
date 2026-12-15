import Link from "next/link";
import { connection } from "next/server";
import { fieldNotes } from "@/lib/notes";
import { net, type ChainKey } from "@/lib/chain";
import { nowSeconds } from "@/lib/format";

function ago(at: number, now: number) {
  const s = Math.max(0, now - at);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** A naturalist's field notebook: what happened in the archive lately. */
export async function FieldNotes({ chain, limit = 10 }: { chain: ChainKey; limit?: number }) {
  const { isLive, network } = net(chain);
  await connection();
  const notes = await fieldNotes(chain, limit);
  const now = nowSeconds();
  if (!notes.length) {
    return (
      <div className="rounded-[4px] border border-dashed border-rule px-6 py-8">
        <p className="text-[15px] text-ink-soft">
          {isLive ? "No activity yet. The first registration will appear here." : `Activity will appear here once the registry is live on ${network.name}.`}
        </p>
        {isLive && (
          <Link href="/file" className="link-ink mt-3 inline-block text-[15px]">
            File the first agent <span aria-hidden>→</span>
          </Link>
        )}
      </div>
    );
  }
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

export function FieldNotesFallback() {
  return <div className="h-64 animate-pulse rounded-[4px] border border-rule" />;
}
