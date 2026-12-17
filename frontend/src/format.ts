import { PRICE_DECIMALS, TOKEN_DECIMALS } from "./config";

/** Parse a human decimal string into fixed-point bigint (throws on junk). */
export function parseUnitsInput(input: string, decimals: number): bigint {
  const s = input.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) throw new Error(`Invalid amount: "${input}"`);
  const [whole, frac = ""] = s.split(".");
  if (frac.length > decimals)
    throw new Error(`Too many decimal places (max ${decimals}).`);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac.padEnd(decimals, "0") || "0");
}

export function formatUnits(v: bigint, decimals: number): string {
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  const frac = (v % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

export const formatPrice = (v: bigint) => formatUnits(v, PRICE_DECIMALS);
export const formatToken = (v: bigint) => formatUnits(v, TOKEN_DECIMALS);
export const parsePrice = (s: string) => parseUnitsInput(s, PRICE_DECIMALS);
export const parseToken = (s: string) => parseUnitsInput(s, TOKEN_DECIMALS);

export const shortAddr = (a?: string | null) =>
  a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—";
export const shortHandle = (h?: string | null) =>
  h ? `${h.slice(0, 10)}…${h.slice(-6)}` : "—";

export function errMsg(e: unknown): string {
  const m = (e as { shortMessage?: string; message?: string })?.shortMessage ??
    (e as Error)?.message ?? String(e);
  return m.length > 280 ? m.slice(0, 280) + "…" : m;
}
