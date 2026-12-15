import Link from "next/link";
import { connection } from "next/server";
import { shipLog } from "@/lib/builds";
import { nowSeconds } from "@/lib/format";

function ago(at: number, now: number) {
  const s = Math.max(0, now - at);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** One line on the home page: the team's own heartbeat, read from the public repository. */
export async function LastShip() {
  await connection();
  const log = await shipLog();
  const last = log?.find((s) => s.kind === "commit");
  if (!last) return null;
  return (
    <Link href="/log" className="group mt-8 block max-w-sm rounded-[4px] border border-rule px-4 py-3 transition-colors hover:border-amber/60">
      <span className="flex items-center gap-2 font-sc text-[10.5px] text-ink-faint">
        <span className="h-1.5 w-1.5 rounded-full bg-amber" aria-hidden />
        Builder log · last ship {ago(last.at, nowSeconds())}
      </span>
      <span className="mt-1.5 block truncate text-[14.5px] text-ink-soft group-hover:text-ink">{last.title}</span>
    </Link>
  );
}
