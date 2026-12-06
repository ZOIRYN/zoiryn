import "server-only";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { elysium } from "./chain";

export function clerkWallet() {
  const key = process.env.CLERK_PRIVATE_KEY;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) return null;
  const account = privateKeyToAccount(key as `0x${string}`);
  return createWalletClient({ account, chain: elysium, transport: http(process.env.ELYSIUM_RPC_URL || undefined) });
}

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. */
export function authorised(req: Request) {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret) && req.headers.get("authorization") === `Bearer ${secret}`;
}
