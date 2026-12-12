import { encodeAbiParameters, keccak256, type Hex } from "viem";
import { net, type ChainKey } from "./chain";

/** Uniswap v4 PoolManager on each network (each verified against live pools). */
export const poolManager = (key: ChainKey) => (process.env.V4_POOL_MANAGER || net(key).network.poolManager) as Hex;

export const extsloadAbi = [
  { type: "function", name: "extsload", stateMutability: "view", inputs: [{ name: "slot", type: "bytes32" }], outputs: [{ type: "bytes32" }] },
] as const;

/** Storage slot of a pool's Slot0 (sqrtPriceX96 in the low 160 bits). */
export const poolSlot = (poolId: Hex) => keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [poolId, 6n]));

export const sqrtPriceOf = (word: Hex) => BigInt(word) & ((1n << 160n) - 1n);

/**
 * Pool price as an integer scaled by 10^decimals.
 * token0 in token1 = (sqrtP / 2^96)^2 * 10^(dec0 - dec1); invert gives token1 in token0.
 */
export function scaledPrice(sqrtPriceX96: bigint, q: { dec0: number; dec1: number; invert?: boolean }, decimals: number): bigint {
  const SCALE = 10n ** BigInt(decimals);
  let num = sqrtPriceX96 * sqrtPriceX96;
  let den = 1n << 192n;
  const shift = q.dec0 - q.dec1;
  if (shift > 0) num *= 10n ** BigInt(shift);
  else if (shift < 0) den *= 10n ** BigInt(-shift);
  return q.invert ? (den * SCALE) / num : (num * SCALE) / den;
}
