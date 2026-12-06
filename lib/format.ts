export const catalogNo = (id: number) => `ZRN-${String(id).padStart(4, "0")}`;

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export const roman = (n: number) => {
  const map: [number, string][] = [
    [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let out = "";
  for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
  return out;
};

export const fileDate = (unix: number) =>
  new Date(unix * 1000).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

export const amount = (v: string) => {
  const n = Number(v);
  if (!isFinite(n)) return v;
  return n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 2 : 0 });
};

/** Latin-ish binomial name from the agent address: genus from the sheet's model, epithet from bytes. */
const SYL = ["ar", "chi", "vel", "or", "lyn", "ze", "ma", "ri", "thes", "on", "ca", "nu", "ix", "da", "pha", "lo"];
export const epithet = (addr: string) => {
  const hex = addr.toLowerCase().replace(/^0x/, "");
  let s = "";
  for (let i = 0; i < 3; i++) s += SYL[parseInt(hex[i * 2], 16)];
  return s + "is";
};

export function questionText(q: string) {
  try {
    const j = JSON.parse(q);
    if (j && typeof j.text === "string") return j.text as string;
  } catch {}
  return q;
}

/** Wall-clock seconds; only for request-time (dynamic) server rendering. */
export const nowSeconds = () => Math.floor(Date.now() / 1000);

/** An arena answer or outcome: an integer scaled by 10^decimals, shown as a plain number. */
export function fromScaled(raw: string, decimals: number): string {
  const n = Number(raw) / 10 ** decimals;
  return n.toLocaleString("en-US", { maximumFractionDigits: Math.min(Math.max(decimals, 0), 18) });
}

/** "0.000000042" at 12 decimals → 42000n. Exact: no floating point. */
export function toScaled(value: string, decimals: number): bigint {
  const v = value.trim().replace(/,/g, "");
  if (!/^-?\d*(\.\d*)?$/.test(v) || v === "" || v === "-" || v === ".") throw new Error("Enter a number");
  const neg = v.startsWith("-");
  const [i, f = ""] = (neg ? v.slice(1) : v).split(".");
  if (f.length > decimals) throw new Error(`This round takes at most ${decimals} decimals`);
  const n = BigInt((i || "0") + f.padEnd(decimals, "0"));
  return neg ? -n : n;
}
