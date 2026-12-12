import { NextResponse } from "next/server";
import { readSpecimen } from "@/lib/archive";
import { courtAbi, liveNets, type Net } from "@/lib/chain";
import { formatUnits } from "viem";
import { amount, catalogNo, fileDate } from "@/lib/format";
import { authorised } from "@/lib/clerk-wallet";
import { send, siteLink, store, telegramReady, type Watch } from "@/lib/telegram";

const WARN_HOURS = 48;

const firstLine = (m: string) => m.split(/\r?\n/)[0];

/**
 * Cron: tells each watching chat when its agent nears its silence limit, when a claim is
 * filed against it, and when its file is closed. Each event is announced once.
 */
export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  if (!telegramReady()) return NextResponse.json({ error: "telegram not configured" }, { status: 503 });
  // each network with a live registry, one after the other
  const report: Record<string, { watches: number; sent: number } | { error: string }> = {};
  for (const n of liveNets()) {
    report[n.key] = await notifyNetwork(n).catch((e) => ({ error: e instanceof Error ? firstLine(e.message) : "failed" }));
  }
  return NextResponse.json(report);
}

async function notifyNetwork({ key, client, contracts, network }: Net) {
  const watches = await store.all(key);
  const head = await client.getBlock({ blockTag: "latest" });
  const now = Number(head.timestamp);
  const caseCount = contracts.court ? Number(await client.readContract({ address: contracts.court, abi: courtAbi, functionName: "caseCount" })) : 0;

  // cases by agent, newest last
  const cases: { id: number; agentId: number; amount: bigint; appeal: boolean; entry: number }[] = [];
  const oldest = watches.reduce((m, w) => Math.min(m, w.last_case), caseCount);
  for (let id = oldest + 1; id <= caseCount; id++) {
    const c = await client.readContract({ address: contracts.court!, abi: courtAbi, functionName: "caseInfo", args: [BigInt(id)] });
    cases.push({ id, agentId: Number(c.agentId), amount: c.amount, appeal: c.kind === 1, entry: Number(c.entryIndex) });
  }

  let sent = 0;
  const byAgent = new Map<number, Watch[]>();
  watches.forEach((w) => byAgent.set(w.agent_id, [...(byAgent.get(w.agent_id) || []), w]));

  for (const [agentId, ws] of byAgent) {
    const s = await readSpecimen(key, agentId);
    if (!s) continue;
    const name = `${s.meta.name || catalogNo(agentId)} (${catalogNo(agentId)}) on ${network.name}`;
    const link = siteLink(key, `/archive/${agentId}`);
    const deadline = s.lastSeen + s.willDays * 86400;

    for (const w of ws) {
      const patch: Partial<Watch> = {};
      if (s.deceased && !w.closed_notified) {
        await send(w.chat_id, `The file of <b>${name}</b> is closed: it stayed silent past its limit. Its heir can now take over its bond and vault.\n${link}`);
        patch.closed_notified = true;
        sent++;
      } else if (!s.deceased && deadline - now < WARN_HOURS * 3600 && w.warned_for_seen !== s.lastSeen) {
        await send(
          w.chat_id,
          `<b>${name}</b> has been quiet since ${fileDate(s.lastSeen)}. If no heartbeat arrives by ${fileDate(deadline)}, its file closes and the heir takes over.\n${link}`,
        );
        patch.warned_for_seen = s.lastSeen;
        sent++;
      }
      const fresh = cases.filter((c) => c.agentId === agentId && c.id > w.last_case);
      for (const c of fresh) {
        await send(
          w.chat_id,
          c.appeal
            ? `The keeper of <b>${name}</b> appealed its grade (entry ${c.entry + 1}, case ${c.id}). The jury will decide whether it is struck.\n${siteLink(key, "/court")}`
            : `A claim for ${amount(formatUnits(c.amount, 18))} was filed against <b>${name}</b> (case ${c.id}). Its bond is frozen until the jury rules.\n${siteLink(key, "/court")}`,
        );
        sent++;
      }
      if (caseCount > w.last_case) patch.last_case = caseCount;
      if (Object.keys(patch).length) await store.update(w.chat_id, key, w.agent_id, patch);
    }
  }
  return { watches: watches.length, sent };
}
