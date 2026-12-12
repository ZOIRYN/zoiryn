import "server-only";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { net, type ChainKey } from "./chain";

/** The clerk signs with the same key on every network. */
export function clerkWallet(chainKey: ChainKey) {
  const { chain, serverRpc } = net(chainKey);
  const pk = process.env.CLERK_PRIVATE_KEY;
  if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) return null;
  const account = privateKeyToAccount(pk as `0x${string}`);
  return createWalletClient({ account, chain, transport: http(serverRpc()) });
}

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. */
export function authorised(req: Request) {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret) && req.headers.get("authorization") === `Bearer ${secret}`;
}
