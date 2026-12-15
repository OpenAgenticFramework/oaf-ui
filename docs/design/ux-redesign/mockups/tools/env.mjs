// Where the browser tools (capture, check-motion, agent-page/check, record-flow) find Playwright, axe, Chromium and
// fonts (v1.12: the mockups live in oaf-ui/docs/design/ux-redesign/mockups). Environment first, then a clear error:
//   OAF_UI_MODULES    a folder with node_modules/@playwright/test and @axe-core/playwright (the oaf-ui checkout or its
//                     node_modules folder). Default: the nearest node_modules above this folder that has them (oaf-ui).
//   PW_BROWSERS       Playwright's browsers folder (or PLAYWRIGHT_BROWSERS_PATH). Required: no default.
//   FONTCONFIG_FILE   a fontconfig file with the fonts the shots use (hosts without system fonts). Required; set it to
//                     "system" to use the host's own fonts.
// No host path is written here: each machine sets its own (see CONTRIBUTING-SCREENS.md §8).
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { ROOT } from "./tokens-lib.mjs";

function fail(msg) {
  console.error(`\n[mockup tools] ${msg}\n`);
  process.exit(2);
}

function modulesDir() {
  const has = (d) => existsSync(join(d, "node_modules/@playwright/test/package.json"));
  const env = process.env.OAF_UI_MODULES;
  if (env) {
    const d = basename(env) === "node_modules" ? dirname(env) : env;
    if (!has(d)) fail(`OAF_UI_MODULES=${env} has no node_modules/@playwright/test. Point it at the oaf-ui checkout (or its node_modules) after \`npx pnpm@9.15.9 install\`.`);
    return d;
  }
  for (let d = ROOT; ; d = dirname(d)) {
    if (has(d)) return d;
    if (dirname(d) === d) break;
  }
  fail("Playwright not found: no node_modules/@playwright/test above the mockups folder. Install oaf-ui's dependencies (`npx pnpm@9.15.9 install` in oaf-ui) or set OAF_UI_MODULES=<folder with node_modules>.");
}

const browsers = process.env.PW_BROWSERS ?? process.env.PLAYWRIGHT_BROWSERS_PATH;
if (!browsers) fail("Set PW_BROWSERS (or PLAYWRIGHT_BROWSERS_PATH) to the folder holding Playwright's Chromium, e.g. PW_BROWSERS=<dir> node tools/capture.mjs. Install one with `npx playwright install chromium` in oaf-ui.");
if (!existsSync(browsers)) fail(`PW_BROWSERS=${browsers} does not exist.`);
process.env.PLAYWRIGHT_BROWSERS_PATH = browsers;
const fonts = process.env.FONTCONFIG_FILE;
if (!fonts) fail('Set FONTCONFIG_FILE to the fontconfig file for the shots (or FONTCONFIG_FILE=system to use the host fonts).');
if (fonts !== "system" && !existsSync(fonts)) fail(`FONTCONFIG_FILE=${fonts} does not exist.`);

const require = createRequire(join(modulesDir(), "package.json"));
export const { chromium } = require("@playwright/test");
export const axeBuilder = () => {
  const m = require("@axe-core/playwright");
  return m.default ?? m;
};
// the environment for chromium.launch({ env })
export const LAUNCH_ENV = (() => {
  const e = { ...process.env };
  if (fonts === "system") delete e.FONTCONFIG_FILE;
  return e;
})();
