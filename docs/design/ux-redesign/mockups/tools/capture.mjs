// Screenshots + checks for every screen and state linked from index.html.
// Usage: node tools/capture.mjs [--only=<substring>] [--keep]   (keeps shots/*-flow-strip.png and the webm: tools/record-flow.mjs)
//   Serves the mockups with `python3 -m http.server` on 127.0.0.1 (free port; stopped at the end), opens each
//   link with ?chrome=0&freeze=1 at 1440x900 dark (the default theme since v1.5), 1440x900 light (?theme=light) and
//   390x844 dark, writes shots/<name>[-light|-mobile].png (old PNGs removed first unless --only/--keep); --wide adds
//   1920x1080 dark shots (shots/<name>-1920.png, no checks). v1.11: also 1440x700 (-h700) and 1280x800 (-h800) dark,
//   with axe and a fit check (canvas pages): the visible composer, panel head (tabs), identity chip and approval actions sit inside the
//   viewport height. Runs axe (WCAG 2.2 AA tags),
//   a horizontal-overflow check (animations disabled: reducedMotion + screenshot animations off), an external-request check and a JS-error check on each load.
//   Results: qa/capture.json and a Markdown table in qa/capture.md.
// Needs (this host): Playwright + axe from oaf-ui/node_modules, Chromium under ../walk/browsers, fonts via
// ../walk/fonts.conf (no system fonts here). Paths can be overridden with OAF_UI_MODULES / PW_BROWSERS / FONTCONFIG_FILE.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { ROOT } from "./tokens-lib.mjs";

const WALK = join(ROOT, "../walk");
process.env.PLAYWRIGHT_BROWSERS_PATH ??= process.env.PW_BROWSERS ?? join(WALK, "browsers");
const FONTCONFIG = process.env.FONTCONFIG_FILE ?? join(WALK, "fonts.conf");
const require = createRequire(join(process.env.OAF_UI_MODULES ?? join(ROOT, "../../oaf-ui"), "package.json"));
const { chromium } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default ?? require("@axe-core/playwright");

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")).map(([k, v]) => [k, v ?? true]));
const SHOTS = join(ROOT, "shots");
const VARIANTS = [
  { suffix: "", w: 1440, h: 900, theme: null, mobile: false },
  { suffix: "-light", w: 1440, h: 900, theme: "light", mobile: false },
  { suffix: "-mobile", w: 390, h: 844, theme: null, mobile: true },
  { suffix: "-h700", w: 1440, h: 700, theme: null, mobile: false, fit: true },
  { suffix: "-h800", w: 1280, h: 800, theme: null, mobile: false, fit: true },
];
const WIDE = { suffix: "-1920", w: 1920, h: 1080, theme: null, mobile: false, shotOnly: true };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// ---- targets: every screens/ link in index.html (theme variants collapse: light is a variant here)
const index = readFileSync(join(ROOT, "index.html"), "utf8");
const seen = new Map();
for (const m of index.matchAll(/href="(screens\/[\w-]+\.html)(\?[^"#]*)?"/g)) {
  const file = m[1];
  const params = new URLSearchParams((m[2] ?? "").replaceAll("&amp;", "&"));
  params.delete("theme");
  const parts = [file.replace(/^screens\/|\.html$/g, "")];
  for (const k of ["state", "role", "level", "demo", "shell", "nav", "dialog", "drawer", "variant"]) if (params.get(k)) parts.push(params.get(k));
  const name = parts.join("-");
  if (!seen.has(name)) seen.set(name, { name, file, params: params.toString() });
}
let targets = [...seen.values()];
if (typeof args.only === "string") targets = targets.filter((t) => t.name.includes(args.only));

// ---- server
const port = await new Promise((res) => {
  const s = createServer().listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => res(p));
  });
});
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", ROOT], { stdio: "ignore" });
const BASE = `http://127.0.0.1:${port}`;
for (let i = 0; i < 50; i++) {
  try {
    await fetch(BASE + "/index.html");
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 100));
  }
}

// keeps what tools/record-flow.mjs makes (the flow strip and its webm): capture does not re-make them
const KEEP = /-flow-strip\.png$/;
if (!args.only && !args.keep) for (const f of readdirSync(SHOTS)) if (f.endsWith(".png") && !KEEP.test(f)) rmSync(join(SHOTS, f));
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ env: { ...process.env, FONTCONFIG_FILE: FONTCONFIG } });
const results = [];
try {
  for (const t of targets) {
    for (const v of args.wide ? [...VARIANTS, WIDE] : VARIANTS) {
      // v1.7: animations off while capturing (reduced motion = instant states; axe never measures a half-faded element)
      const ctx = await browser.newContext({ viewport: { width: v.w, height: v.h }, isMobile: v.mobile, hasTouch: v.mobile, deviceScaleFactor: 1, reducedMotion: "reduce" });
      const page = await ctx.newPage();
      const external = [];
      const errors = [];
      page.on("request", (r) => {
        const u = new URL(r.url());
        if (!["127.0.0.1", ""].includes(u.hostname) && u.protocol !== "data:") external.push(r.url());
      });
      page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
      const q = new URLSearchParams(t.params);
      q.set("chrome", "0");
      q.set("freeze", "1");
      if (v.theme) q.set("theme", v.theme);
      const url = `${BASE}/${t.file}?${q}`;
      await page.goto(url, { waitUntil: "load" });
      await page.waitForTimeout(q.get("demo") || q.get("play") ? 13000 : 450);
      await page.screenshot({ path: join(SHOTS, `${t.name}${v.suffix}.png`), animations: "disabled" });
      if (v.shotOnly) {
        await ctx.close();
        process.stdout.write(".");
        continue;
      }
      const dom = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        iw: innerWidth,
        h1: document.querySelectorAll("h1").length,
        // v1.11: what must stay reachable without scrolling the page (each visible one inside the viewport height)
        //      (one-viewport canvas pages only: the agent pages and the builder; a scrolling page reaches them by scrolling)
        cut: [...document.querySelectorAll(".oaf-canvas :is(.oaf-composer, .oaf-dock__head, .oaf-canvas__chip, .oaf-approval-dock__actions, .oaf-dock__handle)")]
          .filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" && !e.closest("[hidden], [data-closed], .oaf-motion-ghost, .oaf-sheet"))
          .filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.top < -1 || r.bottom > innerHeight + 1); })
          .map((e) => `${e.className.split(" ")[0]} ${Math.round(e.getBoundingClientRect().top)}–${Math.round(e.getBoundingClientRect().bottom)}`),
        wide: [...document.querySelectorAll("body *")]
          .filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth + 1 && !e.closest("[hidden], .oaf-sr-only, .oaf-tabs, .oaf-markdown table, pre"))
          .slice(0, 3)
          .map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join(".")} → ${Math.round(e.getBoundingClientRect().right)}`),
      }));
      const axe = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      results.push({
        name: t.name,
        variant: v.suffix.slice(1) || "dark",
        url: url.replace(BASE, ""),
        axe: axe.violations.map((x) => ({ id: x.id, impact: x.impact, n: x.nodes.length, targets: x.nodes.slice(0, 3).map((n) => n.target.join(" ")) })),
        overflow: dom.sw > dom.iw ? dom.sw : 0,
        wide: dom.wide,
        h1: dom.h1,
        cut: v.fit ? dom.cut : [],
        external,
        errors,
      });
      await ctx.close();
      process.stdout.write(".");
    }
  }
} finally {
  await browser.close();
  server.kill();
}

// ---- report
const by = new Map();
for (const r of results) {
  if (!by.has(r.name)) by.set(r.name, {});
  by.get(r.name)[r.variant] = r;
}
const axeCell = (r) => (r ? (r.axe.length ? r.axe.map((a) => `${a.id}×${a.n}`).join(", ") : "0") : "—");
const rows = [...by.entries()].map(([name, x]) => {
  const all = Object.values(x);
  const ext = all.reduce((n, r) => n + r.external.length, 0);
  const err = all.reduce((n, r) => n + r.errors.length, 0);
  const m = x.mobile;
  const fit = (r) => (r ? (r.cut.length ? `**${r.cut.length} cut**` : axeCell(r)) : "—");
  return `| ${name} | ${axeCell(x.dark)} | ${axeCell(x.light)} | ${axeCell(m)} | ${m ? (m.overflow ? `**FAIL ${m.overflow}**` : "ok") : "—"} | ${fit(x.h700)} | ${fit(x.h800)} | ${all.map((r) => r.h1).join("/")} | ${ext} | ${err} |`;
});
const checked = results.filter((r) => r.axe);
const fails = checked.filter((r) => r.axe.length || (r.variant === "mobile" && r.overflow) || r.cut.length || r.external.length || r.errors.length || r.h1 !== 1);
const md =
  `Generated by \`node tools/capture.mjs\` · ${targets.length} pages/states × ${VARIANTS.length} variants = ${results.length} loads · axe tags ${TAGS.join(", ")} · ?chrome=0&freeze=1\n\n` +
  "| Screen / state | axe dark 1440 | axe light 1440 | axe mobile 390 (dark) | Overflow 390 | 1440×700 (axe · fit) | 1280×800 (axe · fit) | h1 (D/L/M/700/800) | Ext. req. | JS errors |\n|---|---|---|---|---|---|---|---|---|---|\n" +
  rows.join("\n") +
  `\n\n${fails.length ? `${fails.length} load(s) with findings.` : "No findings: axe clean, no overflow at 390 px, composer / panel head / chip / approval actions inside 700 and 800 px tall viewports, no external requests, no JS errors, one h1 everywhere."}\n`;
mkdirSync(join(ROOT, "qa"), { recursive: true });
writeFileSync(join(ROOT, "qa/capture.json"), JSON.stringify(results, null, 2));
writeFileSync(join(ROOT, "qa/capture.md"), md);
console.log("\n" + md);
for (const f of fails) console.log(f.name, f.variant, JSON.stringify({ axe: f.axe, overflow: f.overflow, wide: f.wide, cut: f.cut, ext: f.external, err: f.errors, h1: f.h1 }));
