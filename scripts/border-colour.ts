// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `pnpm check:border-colour`: no stylesheet under `src/` draws a border, outline, ring or side stripe in a colour
 * (TOKENS.md "No coloured borders"). The rule is in `border-colour-policy.ts`, under test.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findings, tokenDefinitions } from "./border-colour-policy.ts";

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
const defs = tokenDefinitions(readFileSync("src/ds/tokens.css", "utf8"));
const found = files.flatMap((f) => findings(f, readFileSync(f, "utf8"), defs));
for (const f of found) {
  console.error(`FAIL ${f.file}:${f.line} ${f.selector} { ${f.property}: ${f.value} } (a neutral line or none; the state is an icon and a word)`);
}
console.log(`check:border-colour: ${found.length} coloured line${found.length === 1 ? "" : "s"} in ${files.length} stylesheets`);
process.exit(found.length ? 1 : 0);
