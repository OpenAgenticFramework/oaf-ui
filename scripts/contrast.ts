// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `pnpm check:contrast`: every token pair of src/ds/contrast.ts (the allowed pairings, src/ds/TOKENS.md), in both
 * themes (ADR 0007 point 7), standard and with increased contrast (`prefers-contrast: more`), and every status
 * colour's hue distance from the accent. With increased contrast it also checks the steps between fills
 * (STEP_PAIRS, SUBTLE_STEP_PAIRS) and the tinted edges (MORE_NON_TEXT_PAIRS). An installation checks its brand override by naming its stylesheet after the command
 * (`pnpm check:contrast brand.css`): it is read after tokens.css, so its `--oaf-brand-*` values win, in both
 * variants.
 */
import { readFileSync } from "node:fs";
import { checkContrast, checkDistinctness, CONTRASTS, parseTokens } from "../src/ds/contrast.ts";

const css = ["src/ds/tokens.css", ...process.argv.slice(2)].map((file) => readFileSync(file, "utf8")).join("\n");
let failures = 0;
for (const contrast of CONTRASTS) {
  const tokens = parseTokens(css, contrast);
  const results = checkContrast(tokens, contrast);
  const failed = results.filter((r) => !r.ok);
  for (const r of failed) console.error(`FAIL ${contrast} ${r.theme} ${r.kind} ${r.fg} on ${r.bg}: ${r.ratio.toFixed(2)} < ${r.min}`);
  const kinds = contrast === "more" ? "text ≥ 4.5, non-text ≥ 3, fill steps ≥ 1.15, quiet fill ≥ 1.05" : "text ≥ 4.5, non-text ≥ 3";
  console.log(`check:contrast ${contrast} — ${results.length - failed.length} of ${results.length} pairs pass (${kinds}, both themes)`);
  const hues = checkDistinctness(tokens, contrast);
  const close = hues.filter((h) => !h.ok);
  for (const h of close) console.error(`FAIL ${contrast} ${h.theme} ${h.token} is ${h.degrees.toFixed(1)}° from the accent (< ${h.min}°)`);
  console.log(
    `check:contrast ${contrast} — ${hues.length - close.length} of ${hues.length} status colours stay ≥ ${hues[0]?.min}° in hue from the accent (both themes)`,
  );
  failures += failed.length + close.length;
}
process.exit(failures ? 1 : 0);
