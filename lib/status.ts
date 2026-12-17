import "server-only";
import { cacheLife } from "next/cache";
import { createPublicClient, http, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { archiveAbi, net, type ChainKey } from "./chain";

/** Live health of one network as the site sees it: chain head, which RPC answered, contracts and the clerk. */
export type NetworkStatus = {
  key: ChainKey;
  name: string;
  chainId: number;
  head: { block: number; at: number } | null;
  rpc: "primary" | "public fallback" | "public" | "down";
  /** live is null when the chain could not be read */
  contracts: { name: string; address: Address; live: boolean | null }[];
  agents: number | null;
  clerk: { address: Address } | null;
  checkedAt: number;
};

const timeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);

export async function networkStatus(key: ChainKey): Promise<NetworkStatus> {
  "use cache: remote";
  cacheLife({ stale: 30, revalidate: 60, expire: 600 });
  const { client, chain, contracts, network, serverRpc } = net(key);
  const checkedAt = Math.floor(Date.now() / 1000);
  const publicUrl = chain.rpcUrls.default.http[0];

  // which RPC is answering: the keyed one first, the public one behind it
  const keyed = serverRpc();
  const probe = (url: string) => timeout(createPublicClient({ chain, transport: http(url, { retryCount: 0 }) }).getBlockNumber(), 5000);
  // every read below is independent, so they go out together
  const rpcP: Promise<NetworkStatus["rpc"]> =
    keyed && keyed !== publicUrl
      ? probe(keyed).then(() => "primary" as const, () => probe(publicUrl).then(() => "public fallback" as const, () => "down" as const))
      : probe(publicUrl).then(() => "public" as const, () => "down" as const);

  const headP = timeout(client.getBlock(), 8000).then(
    (b) => ({ block: Number(b.number), at: Number(b.timestamp) }),
    () => null,
  );

  const named: [string, Address | undefined][] = [
    ["ZoirynArchive", contracts.archive],
    ["ZoirynBond", contracts.bond],
    ["ZoirynLedger", contracts.ledger],
    ["ZoirynWorks", contracts.works],
    ["ZoirynArena", contracts.arena],
    ["ZoirynCourt", contracts.court],
    ["$ZOIRYN", contracts.token],
  ];
  const list = named.filter((r): r is [string, Address] => Boolean(r[1]));
  const codesP = Promise.all(list.map(([, a]) => timeout(client.getCode({ address: a }), 8000).catch(() => undefined)));

  const agentsP = contracts.archive
    ? timeout(client.readContract({ address: contracts.archive, abi: archiveAbi, functionName: "count" }), 8000).then(Number, () => null)
    : Promise.resolve(null);
  const [rpc, head, codes, agents] = await Promise.all([rpcP, headP, codesP, agentsP]);

  let clerk: NetworkStatus["clerk"] = null;
  const pk = process.env.CLERK_PRIVATE_KEY;
  if (pk && /^0x[0-9a-fA-F]{64}$/.test(pk)) {
    clerk = { address: privateKeyToAccount(pk as `0x${string}`).address };
  }

  return {
    key,
    name: network.name,
    chainId: chain.id,
    head,
    rpc,
    contracts: list.map(([name, address], i) => ({ name, address, live: codes[i] === undefined ? null : codes[i] !== "0x" })),
    agents,
    clerk,
    checkedAt,
  };
}
