// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `pnpm check:csp` (oaf-ui#188): the built bundle in `dist/` against the Content-Security-Policy in
 * `security-headers.conf`. Every HTML page, stylesheet and script of the build is read; an inline
 * script or event handler, another origin's script or stylesheet, a `url()` the policy does not allow,
 * or code that needs `eval` fails here rather than in a browser console. See `csp-policy.ts`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { checkCss, checkHtml, checkJs, parsePolicy, policyText, type Finding } from "./csp-policy.ts";

const DIST = "dist";

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
}

const policy = parsePolicy(policyText(readFileSync("security-headers.conf", "utf8")));
let all: string[];
try {
  all = files(DIST).filter((f) => !f.includes(`${DIST}/.vite/`));
} catch {
  console.error("FAIL dist/ not found — run pnpm build first");
  process.exit(1);
}

const findings: Finding[] = [];
const counts = { html: 0, css: 0, js: 0 };
for (const file of all) {
  const name = relative(DIST, file);
  if (file.endsWith(".html")) {
    counts.html++;
    findings.push(...checkHtml(policy, name, readFileSync(file, "utf8")));
  } else if (file.endsWith(".css")) {
    counts.css++;
    findings.push(...checkCss(policy, name, readFileSync(file, "utf8")));
  } else if (file.endsWith(".js")) {
    counts.js++;
    findings.push(...checkJs(policy, name, readFileSync(file, "utf8")));
  }
}

if (counts.html === 0 || counts.js === 0) {
  // A check that read nothing would pass: say so instead.
  console.error(`FAIL dist/ holds ${counts.html} HTML and ${counts.js} JS files — nothing to check`);
  process.exit(1);
}
for (const f of findings) console.error(`FAIL ${f.file}: ${f.problem}`);
console.log(`${findings.length ? "FAIL" : "ok"}   ${counts.html} HTML, ${counts.css} CSS, ${counts.js} JS files against the CSP; ${findings.length} problem(s)`);
process.exit(findings.length ? 1 : 0);
