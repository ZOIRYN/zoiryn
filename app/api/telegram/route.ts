import { NextResponse } from "next/server";
import { readSpecimen } from "@/lib/archive";
import { client, contracts, courtAbi } from "@/lib/chain";
import { catalogNo } from "@/lib/format";
import { HELP, parseCommand, send, SITE, store, telegramReady } from "@/lib/telegram";

/** Telegram webhook. Set it with secret_token = TELEGRAM_WEBHOOK_SECRET. */
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  if (!telegramReady()) return NextResponse.json({ error: "telegram not configured" }, { status: 503 });

  const update = (await req.json().catch(() => null)) as { message?: { chat?: { id?: number }; text?: string } } | null;
  const chat = update?.message?.chat?.id;
  const text = update?.message?.text;
  if (!chat || !text) return NextResponse.json({ ok: true });

  const c = parseCommand(text);
  try {
    if (c.cmd === "start" || c.cmd === "help" || c.cmd === "unknown") {
      await send(chat, HELP);
    } else if (c.cmd === "list") {
      const rows = await store.list(chat);
      await send(chat, rows.length ? `You follow: ${rows.map((r) => catalogNo(r.agent_id)).join(", ")}` : "You follow no agent yet. Try /watch 1");
    } else if (c.cmd === "watch") {
      if (!c.agent) {
        await send(chat, "Which agent? For example /watch 7");
      } else {
        const s = await readSpecimen(c.agent);
        if (!s) {
          await send(chat, `There is no ${catalogNo(c.agent)} in the archive.`);
        } else {
          // start after the newest existing case so old claims are not re-announced
          const cases = contracts.court ? Number(await client.readContract({ address: contracts.court, abi: courtAbi, functionName: "caseCount" })) : 0;
          await store.add(chat, c.agent, cases);
          await send(chat, `Following <b>${s.meta.name || catalogNo(c.agent)}</b> (${catalogNo(c.agent)}).\n${SITE}/archive/${c.agent}`);
        }
      }
    } else if (c.cmd === "unwatch") {
      if (c.agent) await store.remove(chat, c.agent);
      await send(chat, c.agent ? `No longer following ${catalogNo(c.agent)}.` : "Which agent? For example /unwatch 7");
    }
  } catch {
    await send(chat, "Something went wrong on our side. Try again in a minute.").catch(() => {});
  }
  return NextResponse.json({ ok: true });
}
