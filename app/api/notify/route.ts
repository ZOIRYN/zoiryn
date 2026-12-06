import { NextResponse } from "next/server";
import { readSpecimen } from "@/lib/archive";
import { client, contracts, courtAbi } from "@/lib/chain";
import { catalogNo, fileDate } from "@/lib/format";
import { authorised } from "@/lib/clerk-wallet";
import { send, SITE, store, telegramReady, type Watch } from "@/lib/telegram";

const WARN_HOURS = 48;

/**
 * Cron: tells each watching chat when its agent nears its silence limit, when a claim is
 * filed against it, and when its file is closed. Each event is announced once.
 */
export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  if (!telegramReady() || !contracts.archive) return NextResponse.json({ error: "telegram not configured" }, { status: 503 });

  const watches = await store.all();
  const head = await client.getBlock({ blockTag: "latest" });
  const now = Number(head.timestamp);
  const caseCount = contracts.court ? Number(await client.readContract({ address: contracts.court, abi: courtAbi, functionName: "caseCount" })) : 0;

  // cases by agent, newest last
  const cases: { id: number; agentId: number; amount: bigint }[] = [];
  const oldest = watches.reduce((m, w) => Math.min(m, w.last_case), caseCount);
  for (let id = oldest + 1; id <= caseCount; id++) {
    const c = await client.readContract({ address: contracts.court!, abi: courtAbi, functionName: "caseInfo", args: [BigInt(id)] });
    cases.push({ id, agentId: Number(c.agentId), amount: c.amount });
  }

  let sent = 0;
  const byAgent = new Map<number, Watch[]>();
  watches.forEach((w) => byAgent.set(w.agent_id, [...(byAgent.get(w.agent_id) || []), w]));

  for (const [agentId, ws] of byAgent) {
    const s = await readSpecimen(agentId);
    if (!s) continue;
    const name = `${s.meta.name || catalogNo(agentId)} (${catalogNo(agentId)})`;
    const link = `${SITE}/archive/${agentId}`;
    const deadline = s.lastSeen + s.willDays * 86400;

    for (const w of ws) {
      const patch: Partial<Watch> = {};
      if (s.deceased && !w.closed_notified) {
        await send(w.chat_id, `The file of <b>${name}</b> is closed: it stayed silent past its will. The heir can now take its bond.\n${link}`);
        patch.closed_notified = true;
        sent++;
      } else if (!s.deceased && deadline - now < WARN_HOURS * 3600 && w.warned_for_seen !== s.lastSeen) {
        await send(
          w.chat_id,
          `<b>${name}</b> has been silent since ${fileDate(s.lastSeen)}. Its will opens ${fileDate(deadline)}. Send a heartbeat to keep it alive.\n${link}`,
        );
        patch.warned_for_seen = s.lastSeen;
        sent++;
      }
      const fresh = cases.filter((c) => c.agentId === agentId && c.id > w.last_case);
      for (const c of fresh) {
        await send(w.chat_id, `A claim was filed against <b>${name}</b> (case ${c.id}). Its bond is frozen until the jury rules.\n${SITE}/court`);
        sent++;
      }
      if (caseCount > w.last_case) patch.last_case = caseCount;
      if (Object.keys(patch).length) await store.update(w.chat_id, w.agent_id, patch);
    }
  }
  return NextResponse.json({ watches: watches.length, sent });
}
