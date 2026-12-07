// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Money and decimal amounts as the API sends them: **strings**, never floats.
 *
 * `estimated_spend` and a spend limit's `amount` are `Decimal`s serialised as text (M04 stores
 * `numeric(20,10)` and `numeric(20,6)`). Adding them as JavaScript numbers drifts in the last place
 * (0.1 + 0.2), and a soft limit is a comparison at exactly that place: a total that reaches the
 * amount must read as having reached it, as M4 decides it. So sums and comparisons are done on
 * scaled integers, and a number only appears at the very end, for display.
 */

/** Ten places: M4's `estimated_cost` scale, the finest amount the API sends. */
const SCALE = 10;
const UNIT = 10n ** BigInt(SCALE);
const DECIMAL = /^(-)?(\d+)(?:\.(\d+))?$/;

/** A decimal string as an integer count of 10^-10, or `null` when the text is not a decimal. */
export function toUnits(text: string): bigint | null {
  const m = DECIMAL.exec(text.trim());
  if (!m) return null;
  const fraction = (m[3] ?? "").slice(0, SCALE).padEnd(SCALE, "0");
  const units = BigInt(m[2]) * UNIT + BigInt(fraction);
  return m[1] ? -units : units;
}

/** Units back to a plain decimal string, trailing zeros dropped ("12.5", "0", "0.0001"). */
export function fromUnits(units: bigint): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const whole = abs / UNIT;
  const fraction = (abs % UNIT).toString().padStart(SCALE, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

/** The exact sum of decimal strings. A string that is not a decimal is a defect upstream: it throws. */
export function sumDecimals(values: string[]): string {
  let total = 0n;
  for (const v of values) {
    const units = toUnits(v);
    if (units === null) throw new Error(`not a decimal: ${v}`);
    total += units;
  }
  return fromUnits(total);
}

/** Whether `total` has reached `limit` (M4: the total *reaches* the amount, so equal counts). */
export function reaches(total: string, limit: string): boolean {
  const a = toUnits(total);
  const b = toUnits(limit);
  if (a === null || b === null) return false;
  return a >= b;
}

/**
 * An amount a person typed, as the decimal string to send, or `null` when it is not a positive
 * amount at all. A comma is read as the decimal separator too, because that is how half the
 * people using the Spanish catalogue write one; thousands separators are not accepted, since
 * "1,000" would otherwise be read as one dollar.
 */
export function parseAmount(typed: string): string | null {
  const text = typed.trim().replace(",", ".");
  if (!/^\d{1,14}(?:\.\d{1,6})?$/.test(text)) return null;
  const units = toUnits(text);
  if (units === null || units <= 0n) return null;
  return fromUnits(units);
}

/** The finest amount shown: below it a non-zero amount reads "< $0.000001", never as zero. */
const FINEST = 0.000001;

/**
 * Formats a USD amount in the reader's language: two places from a dollar up, up to four from a
 * cent, and up to six below a cent, so a month of small calls never reads as "$0.00" when it is
 * $0.000045. A non-zero amount too small even for six places says it is under the finest one.
 */
export function formatUsd(amount: string, language: string): string {
  const value = Number(amount);
  const abs = Math.abs(value);
  const places = abs >= 1 || abs === 0 ? 2 : abs >= 0.01 ? 4 : 6;
  const format = (v: number) =>
    new Intl.NumberFormat(language, { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: places }).format(v);
  if (abs > 0 && abs < FINEST) return `< ${format(value < 0 ? -FINEST : FINEST)}`;
  return format(value);
}
