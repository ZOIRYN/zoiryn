import { NextResponse } from "next/server";
import { createWalletClient, parseEther, zeroHash, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { archiveAbi, net } from "@/lib/chain";
import { DEFAULT_CHAIN } from "@/lib/chain-keys";
import { authorised } from "@/lib/clerk-wallet";
import { SITE_URL } from "@/lib/check";
import { ERC8004, reputationAbi, validationAbi } from "@/lib/erc8004";
import { fieldAgent, fieldPage, fieldReadable, type FieldAgent } from "@/lib/field";
import { probeEndpoint, type Probe } from "@/lib/probe";

/** How many of the newest field agents Custos looks at each round. */
const ROUND = 8;
/** At most this many reports of each kind per round, so the gas stays small. */
const FEEDBACK_PER_ROUND = 4;
const ANSWERS_PER_ROUND = 4;
/** Kept back for proof of life: reports stop before the balance falls under this. */
const RESERVE = parseEther("0.0015");

const firstLine = (m: string) => m.split(/\r?\n/)[0];
const gone = (p: Probe) => p.state === "error" && (p.code === 404 || p.code === 410);

type Checked = { id: number; endpoint: string; result: Probe["state"]; code?: number; gone: boolean };
type Report = { kind: "feedback" | "validation"; agentId: number; value: number; tx?: Hex; skipped?: string };

async function checkAgent(a: FieldAgent): Promise<Checked[]> {
  const out: Checked[] = [];
  for (const s of a.file?.services ?? []) {
    if (!/^https:\/\//i.test(s.endpoint)) continue;
    const p = await probeEndpoint(s.endpoint);
    out.push({ id: a.id, endpoint: s.endpoint, result: p.state, code: p.code, gone: gone(p) });
  }
  return out;
}

/**
 * Custos, ZRN-0001: ZOIRYN's own agent, run from Vercel Cron once a day.
 *
 * Each round it walks the newest agents in the ERC-8004 field, checks whether each declared
 * web address answers, and only when the round has run does it sign its proof of life.
 * A round that cannot read the field sends no heartbeat, so a silent Custos means a broken
 * Custos, exactly as the registry intends.
 *
 * After the heartbeat it reports to the shared ERC-8004 registries:
 * - reputation: one "reachable" entry per agent it has not rated before, 1 when a declared
 *   address answered, 0 only when every declared address is gone (404 or 410). A timeout or a
 *   server error proves nothing either way, so it is not reported.
 * - validation: it answers requests addressed to it with the share of the agent's declared
 *   web addresses that answered, 0 to 100, tag "liveness".
 * Reports stop while the balance is at the reserve, so they never cost a heartbeat.
 */
export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const pk = process.env.CUSTOS_PRIVATE_KEY;
  if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) return NextResponse.json({ error: "custos not configured" }, { status: 500 });

  const key = DEFAULT_CHAIN;
  const { chain, client, contracts, serverTransport } = net(key);
  if (!contracts.archive || !fieldReadable(key)) return NextResponse.json({ error: "registry not live" }, { status: 500 });
  const account = privateKeyToAccount(pk as `0x${string}`);
  const wallet = createWalletClient({ account, chain, transport: serverTransport() });

  let checked: Checked[] = [];
  let agents: FieldAgent[] = [];
  let id: bigint;
  let heartbeat: Hex;
  try {
    // the round: the newest agents, each declared web address checked once
    const page = await fieldPage(key, 1);
    if (!page.agents) throw new Error("field unreadable");
    agents = page.agents.slice(0, ROUND);
    for (const a of agents) checked = checked.concat(await checkAgent(a));

    // proof of life, signed only after the round ran
    id = await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "idOfAgent", args: [account.address] });
    if (id === 0n) throw new Error(`${account.address} is not on file`);
    heartbeat = await wallet.writeContract({ address: contracts.archive, abi: archiveAbi, functionName: "heartbeat", args: [id] });
    await client.waitForTransactionReceipt({ hash: heartbeat });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? firstLine(e.message) : "failed" }, { status: 500 });
  }

  // reports to the shared registries; a failure here never touches the proof of life above
  const reports: Report[] = [];
  const affordable = async () => (await client.getBalance({ address: account.address })) > RESERVE;
  const why = (e: unknown) => (e instanceof Error ? firstLine(e.message).slice(0, 120) : "failed");

  const reputation = ERC8004.reputation[key];
  if (reputation) {
    let sent = 0;
    for (const a of agents) {
      if (sent >= FEEDBACK_PER_ROUND) break;
      const mine = checked.filter((c) => c.id === a.id);
      if (!mine.length) continue;
      const answered = mine.find((c) => c.result === "answers");
      const value = answered ? 1 : mine.every((c) => c.gone) ? 0 : null;
      if (value === null) continue;
      try {
        const rated = await client.readContract({ address: reputation, abi: reputationAbi, functionName: "getLastIndex", args: [BigInt(a.id), account.address] });
        if (rated > 0n) continue; // one entry per agent, ever
        if (!(await affordable())) {
          reports.push({ kind: "feedback", agentId: a.id, value, skipped: "balance at reserve" });
          break;
        }
        const args = [BigInt(a.id), BigInt(value), 0, "reachable", "zoiryn", (answered ?? mine[0]).endpoint, `${SITE_URL}/field/${a.id}`, zeroHash] as const;
        await client.simulateContract({ address: reputation, abi: reputationAbi, functionName: "giveFeedback", args, account });
        const hash = await wallet.writeContract({ address: reputation, abi: reputationAbi, functionName: "giveFeedback", args });
        await client.waitForTransactionReceipt({ hash });
        reports.push({ kind: "feedback", agentId: a.id, value, tx: hash });
        sent++;
      } catch (e) {
        reports.push({ kind: "feedback", agentId: a.id, value, skipped: why(e) });
      }
    }
  }

  const validation = ERC8004.validation[key];
  if (validation) {
    try {
      const hashes = await client.readContract({ address: validation, abi: validationAbi, functionName: "getValidatorRequests", args: [account.address] });
      let sent = 0;
      for (const h of [...hashes].reverse()) {
        if (sent >= ANSWERS_PER_ROUND) break;
        const [, agentId, , , tag] = await client.readContract({ address: validation, abi: validationAbi, functionName: "getValidationStatus", args: [h] });
        if (tag) continue; // answered already
        const n = Number(agentId);
        const a = await fieldAgent(key, n);
        const mine = a ? await checkAgent(a) : [];
        if (!mine.length) {
          reports.push({ kind: "validation", agentId: n, value: 0, skipped: "no web address to check" });
          continue;
        }
        if (!(await affordable())) {
          reports.push({ kind: "validation", agentId: n, value: 0, skipped: "balance at reserve" });
          break;
        }
        const value = Math.round((100 * mine.filter((c) => c.result === "answers").length) / mine.length);
        const args = [h, value, `${SITE_URL}/field/${n}`, zeroHash, "liveness"] as const;
        await client.simulateContract({ address: validation, abi: validationAbi, functionName: "validationResponse", args, account });
        const hash = await wallet.writeContract({ address: validation, abi: validationAbi, functionName: "validationResponse", args });
        await client.waitForTransactionReceipt({ hash });
        reports.push({ kind: "validation", agentId: n, value, tx: hash });
        sent++;
      }
    } catch (e) {
      reports.push({ kind: "validation", agentId: 0, value: 0, skipped: why(e) });
    }
  }

  return NextResponse.json({
    agent: `ZRN-${String(id).padStart(4, "0")}`,
    round: { agents: agents.length, endpoints: checked.length, answering: checked.filter((c) => c.result === "answers").length, checked },
    heartbeat,
    reports,
  });
}
