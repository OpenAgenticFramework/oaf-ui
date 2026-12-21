// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `pnpm check:contrast`: every token pair of src/ds/contrast.ts (the allowed pairings, src/ds/TOKENS.md), in both
 * themes (ADR 0007 point 7), and every status colour's hue distance from the accent. An installation checks its
 * brand override by naming its stylesheet after the command (`pnpm check:contrast brand.css`): it is read after
 * tokens.css, so its `--oaf-brand-*` values win.
 */
import { readFileSync } from "node:fs";
import { checkContrast, checkDistinctness, parseTokens } from "../src/ds/contrast.ts";

const css = ["src/ds/tokens.css", ...process.argv.slice(2)].map((file) => readFileSync(file, "utf8")).join("\n");
const tokens = parseTokens(css);
const results = checkContrast(tokens);
const failed = results.filter((r) => !r.ok);
for (const r of failed) console.error(`FAIL ${r.theme} ${r.kind} ${r.fg} on ${r.bg}: ${r.ratio.toFixed(2)} < ${r.min}`);
console.log(`check:contrast — ${results.length - failed.length} of ${results.length} pairs pass (text ≥ 4.5, non-text ≥ 3, both themes)`);
const hues = checkDistinctness(tokens);
const close = hues.filter((h) => !h.ok);
for (const h of close) console.error(`FAIL ${h.theme} ${h.token} is ${h.degrees.toFixed(1)}° from the accent (< ${h.min}°)`);
console.log(`check:contrast — ${hues.length - close.length} of ${hues.length} status colours stay ≥ ${hues[0]?.min}° in hue from the accent (both themes)`);
process.exit(failed.length || close.length ? 1 : 0);
