import { NextResponse } from "next/server";
import { createWalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { archiveAbi, net } from "@/lib/chain";
import { DEFAULT_CHAIN } from "@/lib/chain-keys";
import { authorised } from "@/lib/clerk-wallet";
import { fieldPage, fieldReadable } from "@/lib/field";
import { probeEndpoint } from "@/lib/probe";

/** How many of the newest field agents Custos looks at each round. */
const ROUND = 8;

const firstLine = (m: string) => m.split(/\r?\n/)[0];

/**
 * Custos, ZRN-0001: ZOIRYN's own agent, run from Vercel Cron once a day.
 *
 * Each round it walks the newest agents in the ERC-8004 field, checks whether each declared
 * web address answers, and only when the round has run does it sign its proof of life.
 * A round that cannot read the field sends no heartbeat, so a silent Custos means a broken
 * Custos, exactly as the registry intends.
 */
export async function GET(req: Request) {
  if (!authorised(req)) return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  const pk = process.env.CUSTOS_PRIVATE_KEY;
  if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) return NextResponse.json({ error: "custos not configured" }, { status: 500 });

  const key = DEFAULT_CHAIN;
  const { chain, client, contracts, serverTransport } = net(key);
  if (!contracts.archive || !fieldReadable(key)) return NextResponse.json({ error: "registry not live" }, { status: 500 });
  const account = privateKeyToAccount(pk as `0x${string}`);

  try {
    // the round: the newest agents, each declared web address checked once
    const { agents } = await fieldPage(key, 1);
    if (!agents) throw new Error("field unreadable");
    const checked: { id: number; endpoint: string; result: string; code?: number }[] = [];
    for (const a of agents.slice(0, ROUND)) {
      for (const s of a.file?.services ?? []) {
        if (!/^https:\/\//i.test(s.endpoint)) continue;
        const p = await probeEndpoint(s.endpoint);
        checked.push({ id: a.id, endpoint: s.endpoint, result: p.state, code: p.code });
      }
    }

    // proof of life, signed only after the round ran
    const id = await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "idOfAgent", args: [account.address] });
    if (id === 0n) throw new Error(`${account.address} is not on file`);
    const wallet = createWalletClient({ account, chain, transport: serverTransport() });
    const tx = await wallet.writeContract({ address: contracts.archive, abi: archiveAbi, functionName: "heartbeat", args: [id] });

    return NextResponse.json({
      agent: `ZRN-${String(id).padStart(4, "0")}`,
      round: { agents: Math.min(ROUND, agents.length), endpoints: checked.length, answering: checked.filter((c) => c.result === "answers").length, checked },
      heartbeat: tx,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? firstLine(e.message) : "failed" }, { status: 500 });
  }
}
