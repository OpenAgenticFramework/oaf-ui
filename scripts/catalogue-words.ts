// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `pnpm check:catalogue-words` (amendment A4; design 4): no UI string says "tenant" — the word is
 * "workspace" / "espacio de trabajo". Keys may name API codes (`errors.tenant.not_found`); values may not.
 */
import { readdirSync, readFileSync } from "node:fs";

const FORBIDDEN = /\b(tenants?|inquilinos?|arrendatarios?)\b/i;

function walk(node: unknown, path: string[], out: string[]): void {
  if (typeof node === "string") {
    if (FORBIDDEN.test(node)) out.push(`${path.join(".")}: ${node}`);
  } else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) walk(v, [...path, k], out);
  }
}

let failures = 0;
for (const lang of ["en", "es"]) {
  const found: string[] = [];
  walk(JSON.parse(readFileSync(`src/i18n/${lang}.json`, "utf8")), [], found);
  for (const f of found) console.error(`FAIL ${lang} ${f}`);
  failures += found.length;
}
// The catalogues that load with their screen (src/i18n/lazy.ts) hold both languages in one file.
for (const name of readdirSync("src/i18n/lazy").filter((f) => f.endsWith(".json"))) {
  const found: string[] = [];
  walk(JSON.parse(readFileSync(`src/i18n/lazy/${name}`, "utf8")), [name], found);
  for (const f of found) console.error(`FAIL ${f}`);
  failures += found.length;
}
console.log(`check:catalogue-words — ${failures} forbidden word(s) in the en and es catalogues`);
process.exit(failures ? 1 : 0);
