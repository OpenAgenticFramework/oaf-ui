// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** `pnpm check:contrast`: every token pair of src/ds/contrast.ts (the allowed pairings, src/ds/TOKENS.md), in both themes (ADR 0007 point 7). */
import { readFileSync } from "node:fs";
import { checkContrast, parseTokens } from "../src/ds/contrast.ts";

const results = checkContrast(parseTokens(readFileSync("src/ds/tokens.css", "utf8")));
const failed = results.filter((r) => !r.ok);
for (const r of failed) console.error(`FAIL ${r.theme} ${r.kind} ${r.fg} on ${r.bg}: ${r.ratio.toFixed(2)} < ${r.min}`);
console.log(`check:contrast — ${results.length - failed.length} of ${results.length} pairs pass (text ≥ 4.5, non-text ≥ 3, both themes)`);
process.exit(failed.length ? 1 : 0);
