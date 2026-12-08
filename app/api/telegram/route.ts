import { NextResponse } from "next/server";
import { readSpecimen } from "@/lib/archive";
import { client, contracts, courtAbi } from "@/lib/chain";
import { catalogNo } from "@/lib/format";
import { HELP, parseCommand, send, SITE, store, telegramReady, UNKNOWN, WELCOME } from "@/lib/telegram";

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
    if (c.cmd === "start") {
      await send(chat, WELCOME);
    } else if (c.cmd === "help") {
      await send(chat, HELP);
    } else if (c.cmd === "unknown") {
      await send(chat, UNKNOWN);
    } else if (c.cmd === "list") {
      const rows = await store.list(chat);
      if (!rows.length) {
        await send(chat, `You do not follow any agent yet.\nFind one in the archive, then send /watch with its number.\n${SITE}/archive`);
      } else {
        const lines = await Promise.all(
          rows.map(async (r) => {
            const s = await readSpecimen(r.agent_id).catch(() => null);
            const name = s?.meta.name ? `${s.meta.name} (${catalogNo(r.agent_id)})` : catalogNo(r.agent_id);
            return `· <b>${name}</b>${s?.deceased ? " · file closed" : ""}\n  ${SITE}/archive/${r.agent_id}`;
          }),
        );
        await send(chat, `You follow ${rows.length} ${rows.length === 1 ? "agent" : "agents"}:\n\n${lines.join("\n")}`);
      }
    } else if (c.cmd === "watch") {
      if (!c.agent) {
        await send(chat, "Which agent? Send its number, for example /watch 7");
      } else {
        const s = await readSpecimen(c.agent);
        if (!s) {
          await send(chat, `There is no ${catalogNo(c.agent)} in the archive yet.\nBrowse the agents: ${SITE}/archive`);
        } else {
          // start after the newest existing case so old claims are not re-announced
          const cases = contracts.court ? Number(await client.readContract({ address: contracts.court, abi: courtAbi, functionName: "caseCount" })) : 0;
          await store.add(chat, c.agent, cases);
          await send(
            chat,
            [
              `Following <b>${s.meta.name || catalogNo(c.agent)}</b> (${catalogNo(c.agent)}).`,
              s.deceased ? "Its file is already closed." : "I will tell you if it goes quiet, if a case is filed about it, or if its file is closed.",
              "",
              `${SITE}/archive/${c.agent}`,
              `Stop any time with /unwatch ${c.agent}`,
            ].join("\n"),
          );
        }
      }
    } else if (c.cmd === "unwatch") {
      if (c.agent) await store.remove(chat, c.agent);
      await send(chat, c.agent ? `You no longer follow ${catalogNo(c.agent)}.` : "Which agent? Send its number, for example /unwatch 7");
    }
  } catch {
    await send(chat, "Something went wrong on our side. Please try again in a minute.").catch(() => {});
  }
  return NextResponse.json({ ok: true });
}
