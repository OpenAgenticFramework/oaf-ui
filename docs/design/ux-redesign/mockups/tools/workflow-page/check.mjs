// Interaction checks for the workflow screens (v1.15, proposal §4.8, decisions 20–24): the ONE right panel with tabs
// Run · Edit · Runs · Versions (tablist ARIA, roving tabindex, Alt+Shift shortcuts), its head as the page header (one
// h1, badges, Publish only with a draft, the lock line), the ribbon and its flags (Unpublished, Paused, Needs you), the
// canvas (SVG edges from data-graph, a run's path in step order, the failed edge), a step → its settings in Edit (the
// node stays selected, Esc returns to it), the Add step menu (search first, grouped; "+" after a step offers no
// triggers), no modal for runs, tests or mappings (decision 20), the approval in the Run tab, the builder's tabs, and
// the phone (peek, list first, no overflow). Starts and stops its own server. Paths: tools/env.mjs.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { chromium, LAUNCH_ENV } = await import("../env.mjs");
const port = await new Promise((res) => { const s = createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", ROOT], { stdio: "ignore" });
for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${port}/index.html`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const browser = await chromium.launch({ env: LAUNCH_ENV });
const out = [];
const ok = (c, m) => out.push(`${c ? "PASS" : "FAIL"} ${m}`);
const base = `http://127.0.0.1:${port}/screens/`;
const go = async (page, u) => { await page.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0&freeze=1"); await page.waitForTimeout(300); };
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const P = (id) => page.evaluate((id) => {
    const d = document.getElementById(id);
    const t = d.querySelector('[role="tab"][aria-selected="true"]');
    const p = t && document.getElementById(t.getAttribute("aria-controls"));
    const v = p && [...p.querySelectorAll(":scope > .oaf-dock__view")].find((x) => !x.hidden);
    return { open: !d.hasAttribute("data-closed"), tab: t?.dataset.label, view: v?.id, tabs: [...d.querySelectorAll('[role="tab"]')].map((x) => x.dataset.label).join("|") };
  }, id);
  const head = () => page.evaluate(() => {
    const id = document.querySelector(".oaf-dock__identity");
    const v = (e) => e && e.getClientRects().length > 0;
    return {
      h1: document.querySelectorAll("h1").length, inHead: !!id.querySelector("h1"),
      badges: [...id.querySelectorAll(".oaf-dock__status .oaf-badge")].filter(v).map((b) => b.textContent.trim()),
      save: [...id.querySelectorAll(".oaf-dock__save .oaf-inline-status")].filter(v).map((b) => b.textContent.trim()).join(""),
      pub: [...id.querySelectorAll(".oaf-dock__publish .oaf-btn")].filter(v).map((b) => b.textContent.trim()).join(""),
      primaries: [...document.querySelectorAll(".oaf-btn--primary")].filter((b) => v(b) && !b.closest(".oaf-menu, [hidden]")).length,
    };
  });
  const edges = () => page.evaluate(() => {
    const dg = [...document.querySelectorAll(".oaf-diagram")].find((d) => d.getClientRects().length);
    const svg = dg?.querySelector(":scope > .oaf-diagram__edges");
    const st = document.querySelector(".oaf-canvas__stage");
    return { n: svg ? svg.children.length : 0, hidden: svg?.getAttribute("aria-hidden"), edge: svg ? Object.fromEntries([...svg.children].map((g) => [g.dataset.key, g.dataset.edge ?? ""])) : {}, over: st.scrollWidth - st.clientWidth };
  });

  // 1. the page: open on Run, the four tabs, the head is the page header
  for (const [u, tab, badges, save, pub] of [
    ["workflow.html", "Run", ["Published v3"], "", ""],
    ["workflow.html?state=draft-empty", "Edit", ["Draft"], "Saved · 3 s ago", ""],
    ["workflow.html?state=draft", "Run", ["Draft"], "Saved · 3 s ago", "Publish"],
    ["workflow.html?state=locked", "Edit", ["Published v3", "Unpublished changes"], "Luis Romero is editing", "Take over"],
    ["workflow.html?state=paused", "Run", ["Published v3", "Paused triggers"], "", ""],
    ["workflow-run.html?state=draft", "Run", ["Published v3", "Unpublished changes"], "Saved · 5 s ago", "Publish"],
    ["workflow-edit.html", "Edit", ["Published v3", "Unpublished changes"], "Saved · 5 s ago", "Publish"],
    ["workflow-runs.html", "Runs", ["Published v3"], "", ""],
    ["workflow-versions.html", "Versions", ["Published v3"], "", ""],
  ]) {
    await go(page, u);
    const s = await P(u.startsWith("workflow-") ? `w${{ "workflow-run": 2, "workflow-edit": 3, "workflow-runs": 4, "workflow-versions": 5 }[u.split(".")[0]]}-panel` : "w1-panel");
    const h = await head();
    ok(s.open && s.tab === tab && s.tabs === "Run|Edit|Runs|Versions", `${u}: open on ${tab}; tabs ${s.tabs}`);
    ok(h.h1 === 1 && h.inHead && JSON.stringify(h.badges) === JSON.stringify(badges) && h.save === save && h.pub === pub && h.primaries <= 1, `${u}: head ${JSON.stringify(h.badges)} · “${h.save}” · “${h.pub}” (one h1 in the head, ≤ 1 primary: ${h.primaries})`);
  }
  // 2. tablist ARIA, roving tabindex, shortcuts (Run = Alt+Shift+U)
  await go(page, "workflow.html");
  ok(await page.locator("#w1-panel [role=tab]").evaluateAll((ts) => ts.every((t) => document.getElementById(t.getAttribute("aria-controls"))?.getAttribute("aria-labelledby") === t.id && /^Alt\+Shift\+[A-Z]$/.test(t.getAttribute("aria-keyshortcuts") ?? ""))) && (await page.locator("#w1-panel [role=tab][tabindex='0']").count()) === 1, "tablist ARIA: each tab controls its tabpanel, has Alt+Shift+letter; one tab in the Tab order");
  ok((await page.locator("#w1-tab-run").getAttribute("aria-keyshortcuts")) === "Alt+Shift+U", "Run is Alt+Shift+U (R is Runs)");
  await page.locator("#w1-tab-run").focus();
  await page.keyboard.press("ArrowRight");
  ok((await P("w1-panel")).tab === "Edit", "arrow keys move between tabs");
  await page.locator("body").click({ position: { x: 600, y: 150 } });
  await page.keyboard.press("Alt+Shift+KeyV");
  ok((await P("w1-panel")).tab === "Versions", "Alt+Shift+V opens Versions");
  await page.keyboard.press("Alt+Shift+KeyU");
  ok((await P("w1-panel")).tab === "Run", "Alt+Shift+U opens Run");
  // 3. closing: the ribbon, named after the last tab, with its flags
  for (const [u, id, text] of [["workflow.html?state=paused", "w1-panel", "Paused"], ["workflow.html?state=needs-you", "w1-panel", "Needs you"], ["workflow.html?state=locked", "w1-panel", "Unpublished"], ["workflow.html", "w1-panel", ""]]) {
    await go(page, u + (u.includes("?") ? "&" : "?") + "drawer=closed");
    const f = await page.locator(`.oaf-dock__handle[aria-controls="${id}"]`).evaluate((h) => ({ shown: h.getClientRects().length > 0, label: h.querySelector("[data-handle-label]").textContent.trim(), flags: [...h.querySelectorAll(".oaf-dock__flag")].filter((x) => x.getClientRects().length).map((x) => x.querySelector(".oaf-dock__flag-text").textContent.trim()) }));
    const h1 = await page.getByRole("heading", { level: 1, name: "Weekly newsletter" }).count();
    ok(f.shown && (text ? f.flags.length === 1 && f.flags[0] === text : !f.flags.length) && h1 === 1, `${u} closed: ribbon “${f.label}”, flag ${text || "none"} (${JSON.stringify(f.flags)}); the h1 stays for AT`);
  }
  // 4. the canvas: edges from data-graph, beside the open panel without horizontal scroll; a run's path
  for (const [u, n] of [["workflow.html", 5], ["workflow.html?state=draft", 4], ["workflow-edit.html", 5], ["workflow-builder.html?state=building", 2]]) {
    await go(page, u);
    const e = await edges();
    ok(e.n === n && e.hidden === "true" && e.over <= 0, `${u}: ${e.n} SVG edges (want ${n}, aria-hidden), no horizontal scroll (${e.over})`);
  }
  for (const [u, want] of [
    ["workflow-run.html?state=working", { "form>news": "live", "sched>news": "dim" }],
    ["workflow-run.html?state=needs-you", { "form>news": "run", "news>check": "run", "check>send": "live", "check>notify": "dim" }],
    ["workflow-run.html?state=done", { "check>send": "run", "check>notify": "dim" }],
    ["workflow-run.html?state=failed", { "form>news": "failed", "news>check": "dim" }],
    ["workflow-runs.html?state=run", { "check>send": "run", "sched>news": "dim" }],
  ]) {
    await go(page, u);
    const e = await edges();
    ok(Object.entries(want).every(([k, v]) => e.edge[k] === v), `${u}: the run's path on the edges ${JSON.stringify(Object.fromEntries(Object.keys(want).map((k) => [k, e.edge[k]])))}`);
  }
  // 5. a step opens its settings in Edit; the node stays selected; Esc returns to it
  await go(page, "workflow.html");
  await page.locator("#w1-n-check").click();
  await page.waitForTimeout(300);
  let s = await P("w1-panel");
  ok(s.tab === "Edit" && s.view === "w1-v-step-check" && (await page.locator("#w1-n-check").getAttribute("aria-current")) === "true", `a step opens its settings in Edit, the node selected (${s.tab}, ${s.view})`);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  ok((await page.evaluate(() => document.activeElement?.id)) === "w1-n-check", "Esc returns focus to the step");
  await go(page, "workflow-edit.html");
  await page.locator('#w3-n-send ~ a.w-map, a.w-map').first().click();
  await page.waitForTimeout(300);
  ok((await P("w3-panel")).view === "w3-v-edge", "“Gets 3 fields…” opens the edge's mapping in Edit (not a modal)");
  for (const [u, view] of [["workflow-edit.html?state=edge", "w3-v-edge"], ["workflow-edit.html?state=tests", "w3-v-tests"], ["workflow-edit.html?state=triggers", "w3-v-triggers"], ["workflow-edit.html?state=settings", "w3-v-settings"], ["workflow-edit.html?state=memory", "w3-v-memory"], ["workflow-runs.html?state=run", "w4-v-runv"]]) {
    await go(page, u);
    const pid = u.startsWith("workflow-runs") ? "w4-panel" : "w3-panel";
    ok((await P(pid)).view === view, `${u}: the panel shows ${view}`);
  }
  // 6. decision 20: no modal on the workflow screens; the new test is inline; settings have no Save button
  for (const u of ["workflow.html", "workflow-run.html", "workflow-edit.html?state=tests", "workflow-edit.html?state=settings", "workflow-runs.html", "workflow-versions.html", "workflow-builder.html"]) {
    await go(page, u);
    const n = await page.locator('[role="dialog"], .oaf-sheet, .oaf-dialog').count();
    ok(n === 0, `${u}: no modal (decision 20)`);
  }
  await go(page, "workflow-edit.html?state=tests");
  ok(await page.locator("#w3-v-tests form.w-addtest").isVisible(), "tests: the new test's form is inline beside the canvas");
  await go(page, "workflow-edit.html?state=settings");
  ok((await page.locator("#w3-v-settings").getByRole("button", { name: /save/i }).count()) === 0 && (await page.locator("#w3-set-wait").getAttribute("aria-invalid")) === "true", "settings: autosaved (no Save button); a field with a problem is marked and not saved");
  // 7. the Add step menu: the search first, the groups; the "+" after a step has no triggers
  await go(page, "workflow-edit.html");
  await page.locator('[aria-controls="w3-add"]').click();
  await page.waitForTimeout(250);
  ok((await page.evaluate(() => document.activeElement?.id)) === "w3-add-q" && (await page.locator("#w3-add [role=group]").count()) === 5, "Add step: opens on its search field, 5 groups of kinds");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  ok((await page.locator("#w3-add").isHidden()) && (await page.evaluate(() => document.activeElement?.getAttribute("aria-controls"))) === "w3-add", "Esc closes it, focus back on Add step");
  await page.locator('[aria-controls="w3-after-send"]').click();
  await page.waitForTimeout(250);
  ok((await page.locator("#w3-after-send").isVisible()) && (await page.locator('#w3-after-send [role=group][aria-label="Triggers"]').count()) === 0, "“+” after a step: the same menu, without triggers");
  await page.locator("#w3-after-send [role=menuitem]").first().click();
  await page.waitForTimeout(400);
  ok(await page.locator("#w3-after-send").isHidden(), "choosing a kind closes the menu");
  await go(page, "workflow.html?state=draft-empty");
  ok((await page.locator(".w-empty .oaf-btn--primary").first().isVisible()) && (await page.locator(".oaf-dock__publish .oaf-btn:visible").count()) === 0, "empty draft: “Add a trigger” is the one action; no Publish yet");
  // 8. approvals where the run is (decision 24): the dock above the Run form
  await go(page, "workflow-run.html?state=needs-you");
  ok((await page.locator("#w2-run-published .oaf-approval-dock").isVisible()) && (await page.locator("#w2-ap-approve").isVisible()), "needs-you: Approve and Reject in the Run tab, above the form");
  await go(page, "workflow-run.html?state=draft");
  ok((await page.locator('#w2-run-draft form[data-target="draft"]').isVisible()) && (await page.locator("#w2-run-draft .oaf-composer__context").first().textContent()).trim() === "To: Draft", "draft target: the Draft form, “To: Draft”");
  // 9. the builder: Assistant · Edit · Steps · History; the approval in the dock
  await go(page, "workflow-builder.html");
  s = await P("w6-panel");
  ok(s.open && s.tab === "Assistant" && s.tabs === "Assistant|Edit|Steps|History" && (await page.locator("#w6-ap-approve").isVisible()), `builder: ${s.tabs}, open on Assistant, the publish approval in the dock`);
  await go(page, "workflow-builder.html?state=steps");
  ok((await P("w6-panel")).tab === "Steps", "builder ?state=steps: the Steps tab (never a modal)");
  // 10. phone: the list first, the sheet as its peek, no overflow
  const m = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  for (const u of ["workflow.html", "workflow.html?state=needs-you", "workflow-run.html?state=needs-you&drawer=open", "workflow-edit.html", "workflow-builder.html"]) {
    await m.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0&freeze=1");
    await m.waitForTimeout(300);
    const r = await m.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, outline: !!document.querySelector(".oaf-diagram-outline")?.getClientRects().length, peek: document.querySelector(".oaf-dock--drawer").hasAttribute("data-closed") }));
    ok(r.over <= 0 && r.outline, `390 ${u}: no horizontal overflow, the steps as a list (${r.peek ? "peek" : "sheet open"})`);
  }
  await m.goto(base + "workflow.html?state=needs-you&chrome=0&freeze=1");
  await m.waitForTimeout(300);
  ok((await m.locator("#w1-panel").getAttribute("data-closed")) !== null && (await m.locator("#w1-panel .oaf-dock__peek-flag").first().isVisible()), "390: entering starts as the peek, and the peek says “Needs you”");
  ok(!errs.length, "no page errors " + errs.join("; "));
} finally {
  await browser.close();
  server.kill();
}
console.log(out.join("\n"));
const failed = out.filter((l) => l.startsWith("FAIL")).length;
console.log(`\n${out.length - failed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
