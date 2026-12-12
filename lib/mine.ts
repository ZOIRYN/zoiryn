"use client";

import type { Address } from "viem";
import { archiveAbi, type ChainKey, net } from "./chain";
import { catalogNo } from "./format";

export type MyAgent = { id: number; name: string; agent: Address; confirmed: boolean };

/** Living agents kept by `account`, read straight from the archive. */
export async function myAgents(key: ChainKey, account: Address): Promise<MyAgent[]> {
  const { client, contracts } = net(key);
  if (!contracts.archive) return [];
  const n = Number(await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "count" }));
  const out: MyAgent[] = [];
  for (let id = 1; id <= n; id++) {
    const s = await client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "specimen", args: [BigInt(id)] });
    if (s.deceased) continue;
    if (s.keeper.toLowerCase() !== account.toLowerCase() && s.agent.toLowerCase() !== account.toLowerCase()) continue;
    let name = catalogNo(id);
    try {
      if (s.uri.startsWith("data:application/json,")) name = JSON.parse(decodeURIComponent(s.uri.slice(22))).name || name;
    } catch {}
    out.push({ id, name, agent: s.agent, confirmed: s.confirmed });
  }
  return out;
}
