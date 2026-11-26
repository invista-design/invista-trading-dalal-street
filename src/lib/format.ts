import type { Dec } from "./engine/decimal";

const inr2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inr0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

type Num = Dec | number | string | null | undefined;

function toNumber(v: Num): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v;
  if (typeof v === "string") return Number(v);
  return v.toNumber();
}

/** ₹10,00,000.00 */
export function formatINR(v: Num, decimals: 0 | 2 = 2): string {
  const n = toNumber(v);
  if (n === null || Number.isNaN(n)) return "";
  const s = (decimals === 2 ? inr2 : inr0).format(Math.abs(n));
  return (n < 0 ? "-₹" : "₹") + s;
}

/** 10,00,000.00 without the symbol */
export function formatNum(v: Num, decimals: 0 | 2 = 2): string {
  const n = toNumber(v);
  if (n === null || Number.isNaN(n)) return "";
  return (decimals === 2 ? inr2 : inr0).format(n);
}

/** +5.93% with a sign, 2 decimals */
export function formatPct(v: Num, decimals = 2, signed = true): string {
  const n = toNumber(v);
  if (n === null || Number.isNaN(n)) return "";
  const s = (n * 100).toFixed(decimals);
  return (signed && n > 0 ? "+" : "") + s + "%";
}

export function formatTime(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
}

export function formatDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return "";
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
}
