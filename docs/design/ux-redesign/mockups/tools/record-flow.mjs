// Records the diagram flow demo (v1.9; v1.10 tool; v1.11: Runs is a tab of the right panel, opened with Alt+Shift+R): shots/agent-diagram-run-trace-flow.webm (1440 x 900, ~13 s: Runs ->
// the 8:00 AM run draws its path in step order -> pointing at web_search, the agent and Replies to the sender) and
// shots/agent-diagram-run-trace-flow-strip.png (three frames of the run drawing itself, pinned with the Web Animations
// API at 0.12 / 0.33 / 0.9 s, with captions). capture.mjs keeps both.
// Usage: node tools/record-flow.mjs   (starts and stops its own server on 127.0.0.1:8804; scratch files in the OS temp
// folder, removed at the end)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { ROOT } from "./tokens-lib.mjs";
const S = mkdtempSync(join(tmpdir(), "oaf-flow-"));
process.env.PLAYWRIGHT_BROWSERS_PATH ??= join(ROOT, "../walk/browsers");
const require = createRequire(join(ROOT, "../../oaf-ui/package.json"));
const { chromium } = require("@playwright/test");
const port = 8804;
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", ROOT], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ env: { ...process.env, FONTCONFIG_FILE: join(ROOT, "../walk/fonts.conf") } });
const url = `http://127.0.0.1:${port}/screens/agent-diagram.html?chrome=0&freeze=1`;
const openRun = async (page) => {
  // v1.11: the panel is closed on entry; Alt+Shift+R opens it on the Runs tab (the ribbon + the tab do the same)
  await page.locator("body").press("Alt+Shift+KeyR");
  await page.waitForTimeout(700);
  await page.locator('#d1-v-runs [data-set-state="run-trace"]').first().click();
};
try {
  // 1. the video: Runs -> the 8:00 AM run draws its path -> pointing at web_search, the agent, an output
  const vdir = join(S, "video"); rmSync(vdir, { recursive: true, force: true }); mkdirSync(vdir);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: vdir, size: { width: 1440, height: 900 } } });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.mouse.move(700, 880);
  await page.waitForTimeout(1500);
  await openRun(page);
  await page.waitForTimeout(2500);
  for (const id of ["#d1-n-search", "#d1-n-agent", "#d1-n-dest"]) {
    const b = await page.locator(id).boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 20 });
    await page.waitForTimeout(2200);
  }
  await page.mouse.move(700, 880, { steps: 15 });
  await page.waitForTimeout(1000);
  await ctx.close();
  copyFileSync(join(vdir, readdirSync(vdir)[0]), join(ROOT, "shots/agent-diagram-run-trace-flow.webm"));
  // 2. the strip: three frames of the run drawing itself, pinned with the Web Animations API
  const frames = [];
  for (const t of [120, 330, 900]) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await p.goto(url);
    await p.mouse.move(700, 880);
    await p.waitForTimeout(400);
    await openRun(p);
    await p.evaluate((ms) => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = ms; } }, t);
    await p.waitForTimeout(100);
    const r = await p.evaluate(() => { const d = [...document.querySelectorAll(".oaf-diagram")].find((x) => x.getClientRects().length).getBoundingClientRect(); return { x: d.left, y: d.top, w: d.width, h: d.height }; });
    const pad = 16, top = 22; // room above the column titles for the agent -> output route
    const clip = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - top), width: r.w + 2 * pad, height: r.h + top + pad };
    const f = join(S, `frame-${t}.png`);
    await p.screenshot({ path: f, clip });
    frames.push({ f, w: clip.width, h: clip.height });
    await p.close();
  }
  const caps = ["0.12 s · Schedule → agent draws in", "0.33 s · agent → Trusted sources, step order", "0.9 s · path drawn; email.send edge red, still; the output lines leave the agent, over the capabilities (v1.10), not reached"];
  const html = `<!doctype html><html><body style="margin:0;background:#141414;font:14px/1.4 sans-serif;color:#d4d4d4"><div style="display:flex;gap:16px;padding:16px">${frames.map((x, i) => `<figure style="margin:0"><img src="file://${x.f}" style="display:block;width:${x.w}px;height:${x.h}px;border:1px solid #333"><figcaption style="margin-top:8px">${caps[i]}</figcaption></figure>`).join("")}</div></body></html>`;
  writeFileSync(join(S, "strip.html"), html);
  const sp = await browser.newPage({ viewport: { width: Math.ceil(frames.reduce((n, x) => n + x.w + 18, 16)), height: 400 } }); // wide enough for every frame (no clipped last frame)
  await sp.goto("file://" + join(S, "strip.html"));
  await sp.waitForTimeout(300);
  await sp.screenshot({ path: join(ROOT, "shots/agent-diagram-run-trace-flow-strip.png"), fullPage: true });
  console.log("ok", frames.map((x) => `${x.w}x${x.h}`).join(" "));
} finally { await browser.close(); server.kill(); rmSync(S, { recursive: true, force: true }); }
