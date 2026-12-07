// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { formatUsd, fromUnits, parseAmount, reaches, sumDecimals, toUnits } from "./money";

test("sums decimal strings exactly, where floats drift", () => {
  expect(0.1 + 0.2).not.toBe(0.3);
  expect(sumDecimals(["0.1", "0.2"])).toBe("0.3");
  expect(sumDecimals(["4.1250000000", "2.3337500000", "0.0000450000"])).toBe("6.458795");
  expect(sumDecimals([])).toBe("0");
  expect(() => sumDecimals(["1e3"])).toThrow();
});

test("a total that equals the limit has reached it, a hair under has not", () => {
  expect(reaches("5.0000000000", "5.000000")).toBe(true);
  expect(reaches("4.9999999999", "5")).toBe(false);
  expect(reaches("5.0000000001", "5")).toBe(true);
  // Not a decimal: never reported as passed.
  expect(reaches("NaN", "5")).toBe(false);
});

test("units round-trip and keep the sign", () => {
  expect(fromUnits(toUnits("-12.50")!)).toBe("-12.5");
  expect(fromUnits(toUnits("0.0001")!)).toBe("0.0001");
});

test("an amount is typed with a point or a comma, and only a positive amount is one", () => {
  expect(parseAmount(" 50 ")).toBe("50");
  expect(parseAmount("12.50")).toBe("12.5");
  expect(parseAmount("12,5")).toBe("12.5");
  for (const bad of ["", "0", "0.00", "-5", "1,000.50", "abc", "1.1234567", "5e2"]) expect(parseAmount(bad), bad).toBeNull();
});

test("money is formatted in the reader's language, with more places under a dollar", () => {
  expect(formatUsd("1234.5", "en")).toBe("$1,234.50");
  expect(formatUsd("1234.5", "es")).toMatch(/^1234,50\sUS\$$/);
  expect(formatUsd("0.0042", "en")).toBe("$0.0042");
  expect(formatUsd("0", "en")).toBe("$0.00");
});

test("a non-zero amount under a cent never reads as zero", () => {
  expect(formatUsd("0.000045", "en")).toBe("$0.000045");
  expect(formatUsd("0.0000450000", "es")).toMatch(/^0,000045\sUS\$$/);
  expect(formatUsd("0.000001", "en")).toBe("$0.000001");
  // Below the finest place shown: said to be under it, not rounded to nothing.
  expect(formatUsd("0.0000001", "en")).toBe("< $0.000001");
  expect(formatUsd("0.0000000001", "en")).not.toMatch(/^\$0\.0+$/);
  expect(formatUsd("0.0123", "en")).toBe("$0.0123");
});
