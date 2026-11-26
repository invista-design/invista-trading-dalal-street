import DecimalBase from "decimal.js";

// Exact decimal arithmetic. ROUND_HALF_UP in decimal.js rounds a final 5 away from zero,
// which is how Excel ROUND behaves.
export const Decimal = DecimalBase.clone({ precision: 60, rounding: DecimalBase.ROUND_HALF_UP });
export type Dec = InstanceType<typeof Decimal>;

export const D = (v: string | number | Dec): Dec => new Decimal(v as never);
export const ZERO = D(0);
export const ONE = D(1);

/** Excel ROUND(x, 2) */
export const r2 = (v: Dec): Dec => v.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/** Excel ROUNDDOWN(x, 0) for non-negative values */
export const floor0 = (v: Dec): Dec => v.toDecimalPlaces(0, Decimal.ROUND_DOWN);

export const money = (v: Dec): string => r2(v).toFixed(2);

export function hasAtMost2Decimals(v: Dec): boolean {
  return v.mul(100).isInteger();
}

export function isWholePositive(v: Dec): boolean {
  return v.isInteger() && v.gt(0);
}
