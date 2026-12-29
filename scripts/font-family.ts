// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `pnpm check:font-family`: outside `src/ds/tokens.css` and `src/ds/fonts/fonts.css`, a stylesheet under `src/` may
 * set `font-family` only to `var(--oaf-font-family-*)` or `inherit`. The rule is in `font-family-policy.ts`, under
 * test.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findings } from "./font-family-policy.ts";

function stylesheets(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name).replace(/\\/g, "/");
    if (e.isDirectory()) return stylesheets(path);
    return e.name.endsWith(".css") ? [path] : [];
  });
}

const files = stylesheets("src").sort();
// A count of zero from an empty list is a statement about the list, not about the stylesheets.
if (files.length === 0) {
  console.error("FAIL no stylesheet found under src/: run this from the repository root");
  process.exit(2);
}
const found = files.flatMap((f) => findings(f, readFileSync(f, "utf8")));
for (const f of found) {
  console.error(`FAIL ${f.file}:${f.line} ${f.property}: ${f.value} (use var(--oaf-font-family-*) or inherit)`);
}
console.log(`check:font-family: ${found.length} raw font famil${found.length === 1 ? "y" : "ies"} in ${files.length} stylesheets`);
process.exit(found.length ? 1 : 0);
