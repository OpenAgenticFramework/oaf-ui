import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// Interaction checks for the agent page (v1.9: SVG edges with arrowheads, run paths, the selected node in every view; v1.8: ONE right container for Use, Edit | Try draft, Runs, Versions, a run and a
// node's details; compact diagram; node → its field; Publish modal; nav drawer; mobile sheet). Starts and stops its own server.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
process.env.PLAYWRIGHT_BROWSERS_PATH = `${ROOT}/../walk/browsers`;
const require = createRequire(`${ROOT}/../../oaf-ui/package.json`);
const { chromium } = require("@playwright/test");
const port = 8791;
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", ROOT], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ env: { ...process.env, FONTCONFIG_FILE: `${ROOT}/../walk/fonts.conf` } });
const out = [];
const ok = (c, m) => out.push(`${c ? "PASS" : "FAIL"} ${m}`);
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const base = `http://127.0.0.1:${port}/screens/`;
  const active = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent.trim().slice(0, 30));
  const box = (sel) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), w: Math.round(r.width) }; });
  // 1. agent-use (v1.5): the conversation is the chat drawer over the canvas, right edge; the diagram stays in view
  await page.goto(base + "agent-use.html?state=done&chrome=0&freeze=1");
  await page.evaluate(() => localStorage.clear());
  const drawer = page.locator("#r1-dock");
  const dr0 = await box("#r1-dock");
  ok(dr0.r === 1440 && dr0.w === 440, `drawer flush to the right edge, narrow 440 (${JSON.stringify(dr0)})`);
  const g0 = await page.locator(".oaf-diagram__stages").evaluate((e) => { const k = [...e.children].map((c) => c.getBoundingClientRect()); return { l: Math.round(k[0].left), r: Math.round(k[k.length - 1].right) }; });
  ok(g0.r < dr0.l, `diagram ends before the drawer (${g0.r} < ${dr0.l})`);
  ok(Math.abs(g0.l - 0 - (dr0.l - g0.r)) < 80, `diagram centred in what the drawer leaves (left ${g0.l}, right gap ${dr0.l - g0.r})`);
  const usar = page.locator('.oaf-canvas__views a[data-drawer-view="r1-v-use"]');
  ok((await usar.getAttribute("aria-expanded")) === "true" && (await usar.getAttribute("aria-controls")) === "r1-dock", "Use in the bar controls the drawer (aria-expanded=true)");
  await page.locator('#r1-dock [data-drawer-close]:visible').click();
  ok((await drawer.getAttribute("data-closed")) !== null && (await page.locator(".oaf-dock__handle").isVisible()), "× closes; the handle shows");
  ok((await active()) === "Conversation" && (await usar.getAttribute("aria-expanded")) === "false", "focus to the handle, Use aria-expanded=false: " + (await active()));
  await page.waitForTimeout(300);
  const stageW = await page.locator(".oaf-canvas__stage").evaluate((e) => e.clientWidth - parseFloat(getComputedStyle(e).paddingRight));
  ok(stageW > 1300, `closed: the stage takes the width (${Math.round(stageW)})`);
  await page.keyboard.press("Enter");
  ok((await drawer.getAttribute("data-closed")) === null && (await active()) === "conv-title", "the handle opens it, focus to its title: " + (await active()));
  await page.locator("#r1-dock .oaf-run-card__actions a").first().focus();
  await page.keyboard.press("Escape");
  ok((await drawer.getAttribute("data-closed")) !== null && (await active()) === "Conversation", "Esc (on a button) closes, focus back to the opener: " + (await active()));
  await usar.click();
  ok((await drawer.getAttribute("data-closed")) === null && (await usar.getAttribute("aria-expanded")) === "true", "Use reopens it");
  await page.locator('#r1-dock [data-drawer-size]:visible').click();
  await page.waitForTimeout(300);
  const dr1 = await box("#r1-dock");
  const g1 = await page.locator(".oaf-diagram__stages").evaluate((e) => Math.round(e.lastElementChild.getBoundingClientRect().right));
  ok(dr1.w === 640 && (await page.locator('#r1-dock [data-drawer-size]:visible').getAttribute("aria-pressed")) === "true", `wide toggle: 640 px, aria-pressed=true (${dr1.w})`);
  ok(g1 <= dr1.l, `wide: the diagram still ends before the drawer (${g1} <= ${dr1.l})`);
  await page.locator("#r1-dock .oaf-composer__input").first().focus();
  await page.keyboard.press("Escape");
  ok((await drawer.getAttribute("data-closed")) === null, "Esc inside the composer does not close it");
  await page.evaluate(() => localStorage.clear());
  // 2. compact nodes (v1.5): width from content between min and max; one width per column; centred
  for (const w of [1440, 1920]) {
    await page.setViewportSize({ width: w, height: w === 1920 ? 1080 : 900 });
    await page.goto(base + "agent-diagram.html?chrome=0");
    const cols = await page.evaluate(() => [...document.querySelectorAll(".oaf-diagram:not([hidden] *) .oaf-diagram__stage")].filter((s) => s.getClientRects().length).map((s) => ({ x: Math.round(s.getBoundingClientRect().left), widths: [...new Set([...s.querySelectorAll(":scope > .oaf-diagram__nodes > .oaf-diagram__slot:not(.oaf-diagram__slot--ghost)")].filter((n) => n.getClientRects().length).map((n) => Math.round(n.getBoundingClientRect().width)))] })));
    const st = await page.evaluate(() => { const s = document.querySelector(".oaf-canvas__stage").getBoundingClientRect(); const g = document.querySelector(".oaf-diagram__stages"); const a = g.firstElementChild.getBoundingClientRect(), b = g.lastElementChild.getBoundingClientRect(); return { left: a.left - s.left, right: s.right - b.right }; });
    ok(cols.length === 4 && cols.every((c, i) => !i || c.x > cols[i - 1].x), `${w}: 4 columns left to right at x=${cols.map((c) => c.x).join("/")}`);
    ok(cols.every((c) => c.widths.length === 1 && c.widths[0] >= 160 && c.widths[0] <= 304), `${w}: one width per column, 160–304 px (${cols.map((c) => c.widths.join("|")).join(" · ")})`);
    ok(Math.abs(st.left - st.right) < 24, `${w}: centred (left ${Math.round(st.left)}, right ${Math.round(st.right)})`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // 4. v1.8 agent-diagram: a node opens the ONE right container on the Edit tab, focused on its field (no second panel);
  //    Esc returns focus to the node; the ribbon (none before anything was shown) reopens the last view
  await page.goto(base + "agent-diagram.html?chrome=0");
  const d1 = () => page.evaluate(() => { const d = document.getElementById("d1-panel"); const v = [...d.querySelectorAll(":scope > .oaf-dock__view")].find((x) => !x.hidden); return { open: !d.hasAttribute("data-closed") && getComputedStyle(d).visibility !== "hidden", view: v?.id, edit: !document.getElementById("c4-edit").hidden }; });
  const ribbon = page.locator('.oaf-dock__handle[aria-controls="d1-panel"]');
  ok(!(await d1()).open && !(await ribbon.isVisible()) && (await page.locator(".oaf-canvas__views [aria-current]").count()) === 0, "entry: nothing open, no ribbon yet, no view marked current");
  await page.locator("#d1-n-email").focus();
  await page.keyboard.press("Enter");
  let st = await d1();
  ok(st.open && st.view === "d1-v-draft" && st.edit && (await active()) === "c4-t-email", "node Enter: container on Edit, focus on email.send's field: " + (await active()));
  ok((await page.locator("[data-node-target]").evaluate((e) => e.contains(document.getElementById("c4-t-email")) && e.textContent.includes("team@acme.com"))), "the node's fields are marked as one block (tool + its safeguard)");
  ok((await page.locator(".oaf-dock").count()) === 1, "one container on the page (no side dock)");
  await page.keyboard.press("Escape");
  ok(!(await d1()).open && (await active()) === "d1-n-email", "Esc (from the field) closes, focus back to the node: " + (await active()));
  ok((await ribbon.isVisible()) && (await ribbon.textContent()).trim() === "Edit", "the ribbon appears, named after the last view: " + (await ribbon.textContent()).trim());
  await page.locator("#d1-f-model").click();
  ok((await active()) === "c4-model" && (await page.evaluate(() => location.hash)) === "#c4-model", "facet click: focus on the Model field");
  await page.locator("#d1-panel [data-drawer-close]:visible").click();
  ok((await active()) === "d1-f-model", "× returns focus to the node too: " + (await active()));
  await page.locator("#d1-n-format").click();
  ok((await page.locator("#c4-adv").evaluate((e) => e.open)) && (await active()) === "c4-limit", "a node whose field is in a closed disclosure opens it: " + (await active()));
  await page.locator('.oaf-canvas__views [data-drawer-view="d1-v-runs"]').first().click();
  st = await d1();
  ok(st.open && st.view === "d1-v-runs" && (await active()) === "d1-runs-title" && (await page.locator('.oaf-canvas__views [data-drawer-view="d1-v-runs"]').first().getAttribute("aria-current")) === "page", "bar Runs: same container, Runs view, aria-current on Runs: " + (await active()));
  await page.keyboard.press("Escape");
  ok(!(await d1()).open && (await active()) === "Runs" && (await ribbon.textContent()).trim() === "Runs", "Esc in Runs: closes; focus + label on the ribbon (Runs)");
  await page.keyboard.press("Enter");
  ok((await d1()).view === "d1-v-runs" && (await active()) === "d1-runs-title", "ribbon reopens the last view (Runs)");
  await page.locator('#d1-v-runs a[data-set-state="run-trace"]').click();
  ok((await page.evaluate(() => document.documentElement.dataset.state)) === "run-trace" && (await d1()).view === "d1-v-run" && (await active()) === "d1-run-title", "a run from Runs draws on the diagram; its steps are the run view: " + (await active()));
  await page.locator("#d1-v-run .oaf-dock__back").click();
  ok((await page.evaluate(() => document.documentElement.dataset.state)) === "default" && (await d1()).view === "d1-v-runs" && (await d1()).open, "back: the Runs list again, the trace cleared");
  ok((await page.locator('#d1-v-runs a[href="run.html"]').count()) === 1, "a run can still open as the full run page");
  // old ?state= URLs map to the container
  for (const [u, view, extra] of [["agent-diagram.html?state=node-selected", "d1-v-draft", "c4-t-email"], ["agent-diagram.html?state=run-trace", "d1-v-run"], ["agent-diagram.html?state=viewer-node", "d1v-d-email"]]) {
    await page.goto(base + u + "&chrome=0");
    await page.waitForTimeout(200);
    const r = await d1();
    const mark = extra ? await page.evaluate((id) => !!document.getElementById(id).closest("[data-node-target]"), extra) : true;
    ok(r.open && r.view === view && mark, `${u}: container open on ${view}${extra ? ", " + extra + " marked" : ""}`);
  }
  // viewers: a node opens its read-only details, never the form
  await page.goto(base + "agent-diagram.html?state=viewer&chrome=0");
  await page.locator("#d1v-n-search").click();
  ok((await d1()).view === "d1v-d-search" && (await active()) === "d1v-d-search-title" && (await page.locator("#d1v-d-search input, #d1v-d-search textarea").count()) === 0, "viewer: node → read-only details, focus on its title");
  await page.keyboard.press("Escape");
  ok((await active()) === "d1v-n-search" && (await ribbon.textContent()).trim() === "web_search", "viewer: Esc → node; ribbon “web_search”");
  // Use: a node opens its details beside the conversation (back to the conversation; Esc → the node)
  await page.goto(base + "agent-use.html?state=needs-you&chrome=0&freeze=1");
  await page.locator("#r1-n-email").click();
  const r1v = () => page.evaluate(() => [...document.querySelectorAll("#r1-dock > .oaf-dock__view")].find((x) => !x.hidden)?.id);
  ok((await r1v()) === "r1-d-email" && (await page.locator("#r1-d-email").getByText("Needs you").isVisible()), "Use: node → its details, with what it is doing in this run (Needs you)");
  ok((await page.locator('.oaf-canvas__views [data-drawer-view="r1-v-use"]').getAttribute("aria-current")) === "page", "Use stays the current bar view while a node's details show");
  await page.locator("#r1-d-email .oaf-dock__back").click();
  ok((await r1v()) === "r1-v-use" && (await active()) === "conv-title", "back to the conversation (kept, mounted)");
  await page.locator("#r1-n-search").click();
  await page.keyboard.press("Escape");
  ok((await active()) === "r1-n-search" && (await page.locator(".oaf-dock__handle").textContent()).trim() === "web_search", "Use: Esc → node; the ribbon names the details it showed");
  await page.locator(".oaf-canvas__views [data-drawer-view=\"r1-v-use\"]").click();
  ok((await r1v()) === "r1-v-use" && (await page.locator("#r1-dock").getAttribute("data-closed")) === null, "Use in the bar reopens the conversation");
  // anatomy states map to views of the container
  for (const [st2, view] of [["default", "r3-v-notes"], ["runs", "r3-v-runs"], ["versions", "r3-v-versions"]]) {
    await page.goto(base + `agent-anatomy.html?state=${st2}&chrome=0`);
    const v = await page.evaluate(() => { const d = document.getElementById("r3-panel"); return !d.hasAttribute("data-closed") && [...d.children].find((x) => x.matches(".oaf-dock__view") && !x.hidden)?.id; });
    ok(v === view, `agent-anatomy ?state=${st2}: container on ${view}`);
  }
  await page.goto(base + "agent-anatomy.html?state=menu&chrome=0");
  ok((await page.locator("#r3-panel").getAttribute("data-closed")) !== null, "agent-anatomy ?state=menu: container closed (the menu overlaps nothing)");
  // 5. agent-edit: Publish modal
  await page.goto(base + "agent-edit.html?chrome=0");
  const pub = page.locator('.oaf-canvas__end a[data-dialog-open="c4-publish"]');
  await pub.focus(); await page.keyboard.press("Enter");
  ok(await page.locator("#c4-publish").isVisible(), "Publish opens the sheet in place");
  ok((await page.locator(".oaf-main").evaluate((e) => e.closest(".oaf-app").inert)), "background inert");
  ok((await pub.getAttribute("aria-expanded")) === "true", "opener aria-expanded=true");
  for (let i = 0; i < 8; i++) await page.keyboard.press("Tab");
  ok(await page.evaluate(() => document.getElementById("c4-publish").contains(document.activeElement)), "Tab stays in the sheet");
  await page.keyboard.press("Escape");
  ok((await page.evaluate(() => document.activeElement?.dataset.dialogOpen)) === "c4-publish", "focus is back on Publish at once (the sheet's exit does not block)");
  await page.waitForTimeout(250); // v1.7: the sheet animates out (duration-exit) before it is hidden
  ok(!(await page.locator("#c4-publish").isVisible()) && (await page.evaluate(() => document.activeElement?.dataset.dialogOpen)) === "c4-publish", "Esc closes, focus back to Publish");
  // 6. immersive drawer from the floating button
  await page.locator("[data-nav-toggle]").click();
  ok((await page.locator(".oaf-sidebar").isVisible()) && (await active()) === "Close navigation", "drawer opens over the canvas, focus to close");
  await page.keyboard.press("Escape");
  ok((await active()) === "Open navigation", "Esc closes drawer, focus back");
  // 7. edit: node link jumps to field
  await page.locator("#c4-f-model").click();
  ok((await page.evaluate(() => location.hash)) === "#c4-model", "node link targets its field");
  // 7b. Publish sheet names version 4 (v3 agent)
  ok((await page.locator("#c4-publish").textContent()).includes("Publish version 4"), "Publish sheet: version 4");
  // 7c. v1.7: ONE right container (drawer) with tabs Edit | Try draft; each tab keeps its state; the ribbon reopens it
  // on the last tab and is labelled after it; × / Esc close the whole container and focus returns to the ribbon
  const panes = () => page.evaluate(() => { const d = document.getElementById("c4-panel"); const open = !d.hidden && !d.hasAttribute("data-closed") && getComputedStyle(d).visibility !== "hidden"; return [open, !document.getElementById("c4-edit").hidden, !document.getElementById("c4-try").hidden]; });
  const ltr = () => page.evaluate(() => { const k = [...document.querySelectorAll(".oaf-diagram__stage")].filter((s) => s.getClientRects().length).map((s) => s.getBoundingClientRect()); return k.length === 4 && k.every((r, i) => !i || (r.left > k[i - 1].right && Math.abs(r.top - k[0].top) < 2)); });
  ok((await page.locator(".oaf-dock").count()) === 1 && (await page.locator(".oaf-dock--drawer").count()) === 1, "agent-edit: a single right container (one .oaf-dock, the drawer)");
  for (const w of [1280, 1440, 1680, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(base + "agent-edit.html?chrome=0");
    ok(JSON.stringify(await panes()) === "[true,true,false]" && (await ltr()), `${w}: container open on Edit, diagram left to right`);
    await page.goto(base + "agent-edit.html?state=try&chrome=0");
    ok(JSON.stringify(await panes()) === "[true,false,true]" && (await ltr()), `${w} try: container open on Try draft, diagram left to right`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "agent-edit.html?chrome=0");
  ok((await page.locator('#c4-panel [role="tablist"] [role="tab"]').allTextContents()).map((t) => t.trim()).join("|") === "Edit|Try draft", "tabs Edit | Try draft at the container's top");
  await page.locator("#c4-edit .oaf-input").first().fill("Daily news (test)");
  await page.locator("#c4-tab-try").click();
  ok(JSON.stringify(await panes()) === "[true,false,true]" && (await active()) === "c4-tab-try" && (await page.locator("#c4-tab-try").getAttribute("aria-selected")) === "true", "click Try draft: its panel, aria-selected, focus on the tab: " + (await active()));
  await page.locator("#c4-try .oaf-composer__input").first().fill("and science?");
  await page.locator("#c4-tab-try").focus();
  await page.keyboard.press("ArrowLeft");
  ok(JSON.stringify(await panes()) === "[true,true,false]" && (await active()) === "c4-tab-edit", "ArrowLeft: Edit, focus moves with it: " + (await active()));
  await page.keyboard.press("End");
  ok((await active()) === "c4-tab-try" && JSON.stringify(await panes()) === "[true,false,true]", "End: Try draft");
  await page.keyboard.press("Home");
  ok((await active()) === "c4-tab-edit" && (await page.locator("#c4-tab-try").getAttribute("tabindex")) === "-1", "Home: Edit; roving tabindex");
  ok((await page.locator("#c4-edit .oaf-input").first().inputValue()) === "Daily news (test)" && (await page.locator("#c4-try .oaf-composer__input").first().inputValue()) === "and science?", "each tab kept its state (form field, draft message)");
  ok((await page.locator(".oaf-canvas__end").getByText("Try draft").count()) === 0, "no 'Try draft' button in the bar");
  await page.locator("#c4-tab-try").click();
  await page.locator("#c4-panel [data-drawer-close]:visible").click();
  const handle = page.locator('.oaf-dock__handle[aria-controls="c4-panel"]');
  ok((await panes())[0] === false && (await handle.isVisible()) && (await active()) === "Try draft", "× closes the whole container (not a tab switch); focus on the ribbon: " + (await active()));
  ok((await handle.textContent()).trim() === "Try draft" && (await handle.locator("[data-handle-icon]").getAttribute("data-icon")) === "conversation", "ribbon label + icon follow the last tab (Try draft)");
  await page.keyboard.press("Enter");
  ok(JSON.stringify(await panes()) === "[true,false,true]" && (await active()) === "c4-tab-try", "ribbon reopens on the last tab, focus on it: " + (await active()));
  ok((await page.locator("#c4-try .oaf-composer__input").first().inputValue()) === "and science?", "reopened: Try draft kept its message");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Escape");
  ok((await panes())[0] === false && (await active()) === "Edit" && (await handle.textContent()).trim() === "Edit", "Esc on the tabs closes the container; focus on the ribbon, now labelled Edit: " + (await active()));
  await page.keyboard.press("Enter");
  ok(JSON.stringify(await panes()) === "[true,true,false]" && (await active()) === "c4-tab-edit", "ribbon reopens on Edit");
  await page.locator("#c4-tab-try").click();
  await page.locator(".oaf-canvas__views a[data-drawer-tab]").click();
  ok(JSON.stringify(await panes()) === "[true,true,false]", "Edit in the bar switches the container to Edit");
  await page.locator("#c4-panel [data-drawer-close]:visible").click();
  await page.locator("#c4-tab-try").evaluate((t) => t.click()); // select Try draft while closed (state kept)
  await page.locator("#c4-f-model").click();
  ok(JSON.stringify(await panes()) === "[true,true,false]", "a node link opens the container on Edit (its field)");
  // 7d. builder: the assistant uses the same chat drawer
  await page.goto(base + "builder.html?chrome=0&freeze=1");
  const asis = page.locator('.oaf-canvas__end [data-drawer-open="c5-assistant"]');
  await asis.click();
  ok((await page.locator("#c5-assistant").getAttribute("data-closed")) !== null && (await asis.getAttribute("aria-expanded")) === "false", "builder: Assistant in the bar closes the drawer");
  await asis.click();
  ok((await page.locator("#c5-assistant").getAttribute("data-closed")) === null && (await active()) === "c5-a-title", "builder: reopens, focus to Assistant title: " + (await active()));
  await page.locator(".oaf-last-step").click();
  ok(await page.locator("#c5-steps").isVisible(), "builder: last step still opens the step history");
  await page.keyboard.press("Escape");
  ok((await page.locator("#c5-assistant .oaf-approval-dock").isVisible()), "builder: approval dock at the drawer's foot");
  // 8. mobile agent-use: sheet + no overflow; collapse shows views
  const m = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await m.goto(base + "agent-use.html?state=needs-you&chrome=0&freeze=1");
  const r = await m.evaluate(() => {
    const d = document.getElementById("r1-dock").getBoundingClientRect();
    const conv = document.querySelector("#r1-dock .oaf-dock__body").getBoundingClientRect();
    return { top: Math.round(d.top), convH: Math.round(conv.height), views: getComputedStyle(document.querySelector(".oaf-canvas__views")).display };
  });
  ok(r.convH / 844 >= 0.4, `mobile needs-you: conversation ${r.convH}px = ${Math.round((r.convH / 844) * 100)}% (sheet top ${r.top}, views ${r.views})`);
  await m.locator("#r1-dock [data-drawer-close]:visible").click();
  ok((await m.locator(".oaf-canvas__views").isVisible()) && (await m.locator(".oaf-dock__handle").isVisible()), "closing the sheet brings the views back and leaves the handle bar");
  await m.locator(".oaf-dock__handle").click();
  ok((await m.locator("#r1-dock").isVisible()), "the handle bar reopens the sheet");
  // 8b. v1.8 mobile: the same container is the bottom sheet; a node (outline row) opens it on its field; Esc → the row
  await m.goto(base + "agent-diagram.html?chrome=0");
  const row = m.locator('.oaf-diagram-view__outline a[href="#c4-t-email"]').first();
  await row.click();
  const sh = await m.evaluate(() => { const d = document.getElementById("d1-panel").getBoundingClientRect(); return { top: Math.round(d.top), bottom: Math.round(d.bottom), w: Math.round(d.width), active: document.activeElement.id }; });
  ok(sh.w >= 390 && sh.bottom >= 840 && sh.active === "c4-t-email", `mobile: node → bottom sheet on its field (${JSON.stringify(sh)})`);
  await m.keyboard.press("Escape");
  ok(await row.evaluate((e) => e === document.activeElement), "mobile: Esc → focus back on the outline row");
  ok((await m.locator(".oaf-dock__handle").isVisible()) && (await m.locator(".oaf-dock__handle").textContent()).trim() === "Edit", "mobile: the handle bar names the last view (Edit)");
  await m.locator('.oaf-canvas__views [data-drawer-view="d1-v-versions"]').first().click();
  ok(await m.locator("#d1-v-versions").isVisible(), "mobile: Versions opens in the same sheet");
  // 9. v1.5: the diagram is centred in the visible canvas (canvas minus the open panel or drawer), +-3 px, drawer open or closed
  for (const w of [1440, 1920, 2560]) {
    await page.setViewportSize({ width: w, height: 900 });
    for (const u of ["agent-edit.html", "agent-edit.html?state=try", "agent-edit.html?state=try&drawer=closed", "agent-use.html?state=done", "agent-use.html?state=working&drawer=closed", "agent-use.html?state=done&drawer=wide", "builder.html", "builder.html?drawer=closed", "agent-diagram.html", "agent-anatomy.html"]) {
      await page.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0&freeze=1");
      await page.waitForTimeout(350);
      const m = await page.evaluate(() => {
        const st = [...document.querySelectorAll(".oaf-diagram__stages")].find((e) => e.offsetParent !== null);
        const k = [...st.children].map((c) => c.getBoundingClientRect());
        const l = Math.min(...k.map((x) => x.left)), r = Math.max(...k.map((x) => x.right));
        let right = innerWidth;
        for (const d of document.querySelectorAll(".oaf-dock")) { const b = d.getBoundingClientRect(); if (getComputedStyle(d).visibility !== "hidden" && !d.hidden && b.left > 300 && b.top < 200) right = Math.min(right, b.left); }
        return { dl: l, dr: right - r };
      });
      ok(Math.abs(m.dl - m.dr) <= 3, `${w} ${u}: diagram centred in the visible canvas (left ${Math.round(m.dl)}, right ${Math.round(m.dr)})`);
    }
  }
  // 10. v1.7 team decisions: viewers never see account addresses; the trace names the version that ran; external tools
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const u of ["agent-diagram.html?state=viewer", "agent-diagram.html?state=viewer-node", "agent-use.html?state=done&role=viewer", "agent-anatomy.html?role=viewer", "agent-diagram.html?state=viewer&level=technical"]) {
    await page.goto(base + u + "&chrome=0");
    const t = await page.evaluate(() => document.body.innerText);
    ok(!t.includes("team@acme.com") && t.includes("Email · Acme account"), `${u}: no account address, "Email · Acme account" instead`);
  }
  await page.goto(base + "agent-diagram.html?chrome=0");
  ok((await page.evaluate(() => document.body.innerText)).includes("team@acme.com"), "editors still see the account address");
  await page.goto(base + "agent-diagram.html?state=run-trace&chrome=0");
  ok(await page.getByText("Ran on v2 — current is v3").isVisible() && (await page.locator('#d1-v-run a[href*="state=versions"]').isVisible()), "run-trace: “Ran on v2 — current is v3” + link to that version");
  await page.goto(base + "agent-diagram.html?state=node-selected&chrome=0");
  await page.waitForTimeout(200);
  ok(await page.locator("#c4-edit").getByText("side_effect: external").isVisible(), "node settings (the Edit form): one line on external effects (Needs approval)");
  ok((await page.evaluate(() => document.body.innerText)).match(/Requires approval/) === null, "no “Requires approval” left");
  // 11. v1.9: edges (SVG paths, an arrowhead into every node, left to right), the selected node in every view, more air
  const edgeInfo = () => page.evaluate(() => {
    const dg = [...document.querySelectorAll(".oaf-diagram")].find((d) => d.getClientRects().length);
    const svg = dg?.querySelector(":scope > .oaf-diagram__edges");
    if (!svg) return { svg: false };
    const box = dg.getBoundingClientRect();
    const node = (k) => dg.querySelector(`.oaf-diagram__slot[data-node="${k}"] > .oaf-diagram__node`).getBoundingClientRect();
    const gs = [...svg.querySelectorAll(".oaf-diagram__edge")];
    const bad = [];
    for (const g of gs) {
      const [line, flow, head] = g.children;
      if (!line?.getAttribute("d") || !flow?.getAttribute("d") || !head?.getAttribute("d")) { bad.push(g.dataset.key + ": missing path"); continue; }
      const hb = head.getBBox(), to = node(g.dataset.to), from = node(g.dataset.from);
      const tip = hb.x + hb.width + box.left;
      if (Math.abs(tip - to.left) > 1.5 || hb.width < 4) bad.push(`${g.dataset.key}: head tip ${Math.round(tip)} vs node ${Math.round(to.left)}`);
      if (!(from.right < to.left)) bad.push(`${g.dataset.key}: not left to right`);
      const lb = line.getBBox();
      if (to.left - (lb.x + lb.width + box.left) < 4) bad.push(`${g.dataset.key}: no room for the head`);
    }
    // every connected node (not a ghost) of stages 2-4 has an incoming edge with its arrowhead
    const slots = [...dg.querySelectorAll(".oaf-diagram__stage + .oaf-diagram__stage .oaf-diagram__slot:not(.oaf-diagram__slot--ghost)")].filter((s) => s.getClientRects().length && s.querySelector(":scope > .oaf-diagram__node"));
    const firstOf = (s) => !s.closest(".oaf-diagram__stage").previousElementSibling.querySelector(".oaf-diagram__slot:not(.oaf-diagram__slot--ghost) > .oaf-diagram__node");
    const orphans = slots.filter((s) => !firstOf(s) && !gs.some((g) => g.dataset.to === s.dataset.node)).map((s) => s.dataset.node);
    // v1.10 topology: capabilities connect only to the agent; the output edges start at the agent
    const stageOf = (k) => { const sl = dg.querySelector(`.oaf-diagram__slot[data-node="${k}"]`); return [...dg.querySelectorAll(":scope > .oaf-diagram__stages > .oaf-diagram__stage")].indexOf(sl.closest(".oaf-diagram__stage")); };
    const capOut = gs.filter((g) => stageOf(g.dataset.from) === 2 && stageOf(g.dataset.to) === 3).map((g) => g.dataset.key);
    const vis = (e) => e.getClientRects().length;
    const agentKey = [...dg.querySelectorAll(":scope > .oaf-diagram__stages > .oaf-diagram__stage:nth-child(2) .oaf-diagram__slot[data-node]")].find((s) => vis(s) && s.querySelector(":scope > .oaf-diagram__node"))?.dataset.node;
    const outs = [...dg.querySelectorAll(":scope > .oaf-diagram__stages > .oaf-diagram__stage:nth-child(4) .oaf-diagram__slot:not(.oaf-diagram__slot--ghost)")].filter((s) => vis(s) && s.querySelector(":scope > .oaf-diagram__node")).map((s) => s.dataset.node);
    const missingOut = outs.filter((o) => !gs.some((g) => g.dataset.key === `${agentKey}>${o}`));
    // no edge crosses a box: nodes, "Add" slots and stage titles (sampled every 2 px; 1.5 px inset so a tip on a border is fine)
    const boxes = [...dg.querySelectorAll(".oaf-diagram__node, .oaf-diagram__ghost, .oaf-diagram__stage-title")].filter(vis).map((e) => { const r = e.getBoundingClientRect(); return { r, name: e.closest(".oaf-diagram__slot")?.dataset.node ?? e.textContent.trim().slice(0, 14) }; });
    const pts = (g) => { const l = g.firstElementChild, n = l.getTotalLength(), o = []; for (let t = 0; t <= n; t += 2) { const p = l.getPointAtLength(t); o.push([p.x + box.left, p.y + box.top]); } return o; };
    const crossing = [];
    const P = new Map(gs.map((g) => [g.dataset.key, pts(g)]));
    for (const g of gs) for (const b of boxes) {
      const r = b.r;
      if (P.get(g.dataset.key).some(([x, y]) => x > r.left + 1.5 && x < r.right - 1.5 && y > r.top + 1.5 && y < r.bottom - 1.5)) crossing.push(`${g.dataset.key} × ${b.name}`);
    }
    // the agent -> output trunk keeps clear of the agent -> capability lines (no shared stroke)
    const overlap = [];
    for (const g of gs.filter((x) => x.dataset.from === agentKey && outs.includes(x.dataset.to))) for (const c of gs.filter((x) => x.dataset.from === agentKey && stageOf(x.dataset.to) === 2)) {
      const cp = P.get(c.dataset.key);
      const near = P.get(g.dataset.key).filter(([x, y], i) => i > 0 && cp.some(([u, v]) => Math.hypot(u - x, v - y) < 2));
      if (near.length) overlap.push(`${g.dataset.key} ~ ${c.dataset.key} (${near.length})`);
    }
    const st = document.querySelector(".oaf-canvas__stage");
    // straight (v1.10 follow-up): the output line never rises above where it leaves the agent; around: it passes over the column title
    const capTitle = dg.querySelector(":scope > .oaf-diagram__stages > .oaf-diagram__stage:nth-child(3) .oaf-diagram__stage-title").getBoundingClientRect();
    const outG = gs.find((g) => g.dataset.from === agentKey && outs.includes(g.dataset.to));
    const minY = outG ? Math.min(...P.get(outG.dataset.key).map(([, y]) => y)) : null;
    const startY = outG ? P.get(outG.dataset.key)[0][1] : null;
    const route = outG == null ? null : minY < capTitle.top ? "around" : minY >= startY - 0.5 ? "straight" : "other";
    return { svg: true, capOut, missingOut, outs, agentKey, crossing, overlap, route, hidden: svg.getAttribute("aria-hidden"), flag: dg.hasAttribute("data-edges"), n: gs.length, bad, orphans, edge: Object.fromEntries(gs.map((g) => [g.dataset.key, g.dataset.edge ?? ""])), over: st ? st.scrollWidth - st.clientWidth : 0 };
  });
  for (const [w, u] of [[1440, "agent-diagram.html"], [1440, "agent-diagram.html?state=draft-changes"], [1440, "agent-diagram.html?state=empty"], [1440, "agent-edit.html"], [1440, "agent-use.html?state=done"], [1440, "agent-use.html?state=done&drawer=wide"], [1920, "agent-use.html?state=done&drawer=wide"], [1920, "agent-diagram.html"], [1920, "agent-diagram.html?state=run-trace"], [1024, "agent-edit.html"], [1024, "agent-use.html?state=done&drawer=wide"], [1024, "agent-diagram.html?state=node-selected"], [960, "agent-diagram.html?state=run-trace"], [960, "agent-edit.html"], [960, "agent-use.html?state=done&drawer=wide"], [1279, "agent-use.html?state=working"], [1440, "builder.html?state=diagram-testing"], [1440, "builder.html?state=published"], [1440, "agent-anatomy.html"]]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0&freeze=1");
    await page.waitForTimeout(300);
    const e = await edgeInfo();
    ok(e.svg && e.flag && e.hidden === "true" && e.n > 0 && !e.bad.length && !e.orphans.length && e.over <= 0, `${w} ${u}: ${e.n} SVG edges (aria-hidden), an arrowhead on every node border with a straight run before it, every node reached, no horizontal scroll ${JSON.stringify({ bad: e.bad?.slice(0, 3), orphans: e.orphans, over: e.over })}`);
    ok(!e.capOut.length && e.outs.length && !e.missingOut.length && !e.crossing.length && !e.overlap.length, `${w} ${u}: v1.10 no capability → output edge, ${e.agentKey} → ${e.outs.join(" + ")} drawn, no edge crosses a node / “Add” slot / column title, the output trunk never on a capability line ${JSON.stringify({ capOut: e.capOut.slice(0, 3), missing: e.missingOut, cross: e.crossing.slice(0, 4), overlap: e.overlap.slice(0, 3) })}`);
  }
  // v1.10 follow-up: straight when no capability box (or the capability bus) is in the way, around the column only when needed
  for (const [w, u, want] of [[1440, "builder.html?state=diagram-review", "straight"], [1440, "builder.html?state=published", "straight"], [1440, "builder.html?state=diagram-testing", "straight"], [960, "builder.html?state=diagram-review", "straight"], [1440, "agent-diagram.html?state=empty", "straight"], [1440, "agent-diagram.html", "around"], [1920, "agent-diagram.html", "around"], [960, "agent-edit.html", "around"], [1024, "agent-use.html?state=done&drawer=wide", "around"]]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0&freeze=1");
    await page.waitForTimeout(300);
    const e = await edgeInfo();
    ok(e.route === want && !e.crossing.length && !e.overlap.length, `${w} ${u}: agent → output goes ${e.route} (want ${want}), crossing nothing ${JSON.stringify({ cross: e.crossing.slice(0, 3), overlap: e.overlap.slice(0, 2) })}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "agent-diagram.html?state=run-trace&chrome=0&freeze=1");
  await page.waitForTimeout(300);
  let e = await edgeInfo();
  ok(e.edge["sched>agent"] === "run" && e.edge["agent>know"] === "run" && e.edge["agent>search"] === "run" && e.edge["agent>email"] === "failed" && e.edge["conv>agent"] === "dim" && e.edge["agent>format"] === "dim", `run-trace: the path taken in the accent, the edge into email.send failed, the rest dim (${["sched>agent", "agent>email", "conv>agent"].map((k) => k + "=" + e.edge[k]).join(" ")})`);
  await page.goto(base + "agent-use.html?state=working&chrome=0&freeze=1");
  await page.waitForTimeout(300);
  e = await edgeInfo();
  ok(e.edge["conv>agent"] === "run" && e.edge["agent>search"] === "live" && e.edge["agent>format"] === "dim", `Use, working: the edge the run is on is live, earlier ones taken (${JSON.stringify({ c: e.edge["conv>agent"], s: e.edge["agent>search"] })})`);
  await page.goto(base + "builder.html?state=diagram-testing&chrome=0&freeze=1");
  await page.waitForTimeout(300);
  e = await edgeInfo();
  ok(e.edge["conv>agent"] === "run" && e.edge["agent>search"] === "live", "builder test run: its path on the edges");
  // v1.10: a run's last step goes agent -> output (Use done / writing)
  for (const [u, kind] of [["agent-use.html?state=done", "run"], ["agent-use.html?state=t-write", "live"]]) {
    await page.goto(base + u + "&chrome=0&freeze=1");
    await page.waitForTimeout(300);
    e = await edgeInfo();
    ok(e.edge["agent>format"] === kind && e.edge["agent>dest"] === kind && !Object.keys(e.edge).some((k) => k.endsWith(">format") && k !== "agent>format"), `${u}: the answer goes agent → output (${kind}): ${JSON.stringify({ f: e.edge["agent>format"], d: e.edge["agent>dest"] })}`);
  }
  // v1.10: hovering a capability lights only agent <-> it; hovering an output only agent -> it
  await page.goto(base + "agent-diagram.html?chrome=0&freeze=1");
  await page.waitForTimeout(250);
  for (const [id, key] of [["#d1-n-files", "agent>files"], ["#d1-n-dest", "agent>dest"]]) {
    await page.hover(id);
    await page.waitForTimeout(80);
    const act = await page.evaluate(() => [...document.querySelectorAll('.oaf-diagram__edge[data-edge="active"]')].filter((g) => g.getClientRects().length).map((g) => g.dataset.key));
    ok(act.length === 1 && act[0] === key, `hover ${id}: only ${key} lights (${act.join(" ")})`);
  }
  await page.mouse.move(5, 890);
  await page.goto(base + "agent-diagram.html?state=draft-changes&chrome=0&freeze=1");
  await page.waitForTimeout(300);
  ok(await page.locator('.oaf-diagram__edge[data-key="agent>files"]').first().evaluate((g) => g.hasAttribute("data-gone") && getComputedStyle(g.firstElementChild).strokeDasharray !== "none"), "draft-changes: the edges of the removed files.list are dashed");
  // selected node (feedback 1): Edit too, aria-current on the node link and its outline twin, cleared on close / other node / other view
  const accent = await page.evaluate(() => { const d = document.createElement("div"); d.style.color = "var(--oaf-color-accent)"; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
  const selInfo = () => page.evaluate(() => ({
    cur: [...document.querySelectorAll('.oaf-diagram [aria-current="true"], .oaf-diagram-outline [aria-current="true"]')].map((a) => a.id || a.getAttribute("href")),
    border: (() => { const a = [...document.querySelectorAll('.oaf-diagram [aria-current="true"]')].find((x) => x.getClientRects().length); return a ? getComputedStyle(a.closest(".oaf-diagram__node") ?? a).borderColor : null; })(),
    active: [...document.querySelectorAll('.oaf-diagram__edge[data-edge="active"]')].filter((g) => g.getClientRects().length).map((g) => g.dataset.key),
  }));
  for (const [u, n1, n2, field] of [["agent-diagram.html", "d1-n-search", "d1-n-email", "c4-t-search"], ["agent-edit.html", "c4-n-search", "c4-n-email", "c4-t-search"]]) {
    await page.goto(base + u + "?chrome=0&freeze=1");
    await page.waitForTimeout(250);
    await page.locator("#" + n1).click();
    await page.mouse.move(5, 890);
    await page.waitForTimeout(250);
    let s = await selInfo();
    ok(s.cur.includes(n1) && s.cur.includes("#" + field) && s.border === accent && (await active()) === field && s.active.length && s.active.every((k) => k.split(">").includes("search")), `${u}: clicked node stays selected while its field shows in Edit (aria-current on node + outline twin, accent border, its edges active: ${s.active.join(" ")})`);
    const looks = await page.evaluate(() => [...document.querySelectorAll(".oaf-diagram__node, .oaf-diagram__facet")].filter((e) => e.getClientRects().length && getComputedStyle(e).boxShadow !== "none" && getComputedStyle(e).backgroundColor === getComputedStyle(document.querySelector('.oaf-diagram [aria-current="true"]').closest(".oaf-diagram__node")).backgroundColor).length);
    ok(looks === 1, `${u}: one selection at a time (the state's own selected facet steps back): ${looks}`);
    await page.locator("#" + n2).click();
    await page.waitForTimeout(200);
    s = await selInfo();
    ok(!s.cur.includes(n1) && s.cur.includes(n2), `${u}: another node moves the selection (${s.cur.join(" ")})`);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    s = await selInfo();
    ok(!s.cur.length && (await active()) === n2, `${u}: Esc closes the container, the selection clears, focus on the node`);
    await page.locator("#" + n1).click();
    await page.locator(".oaf-dock--drawer:not([data-closed]) [data-drawer-close]:visible").first().click();
    await page.waitForTimeout(200);
    ok(!(await selInfo()).cur.length, `${u}: × clears the selection`);
    await page.locator("#" + n1).click();
    await page.locator('.oaf-canvas__views [data-drawer-view$="-v-runs"]:visible').first().click();
    await page.waitForTimeout(200);
    ok(!(await selInfo()).cur.length, `${u}: another view (Runs) clears the selection`);
  }
  await page.goto(base + "agent-use.html?state=done&chrome=0&freeze=1");
  await page.waitForTimeout(250);
  await page.locator("#r1-n-search").click();
  await page.waitForTimeout(200);
  let su = await selInfo();
  ok(su.cur.includes("r1-n-search"), "Use: the node whose details show is selected");
  await page.locator('#r1-dock .oaf-dock__back:visible').first().click();
  await page.waitForTimeout(200);
  ok(!(await selInfo()).cur.length, "Use: back to the conversation clears it");
  await page.goto(base + "agent-diagram.html?state=node-selected&chrome=0&freeze=1");
  await page.waitForTimeout(300);
  su = await selInfo();
  ok(su.cur.includes("d1-n-email") && !su.active.length, `node-selected state: email.send marked (aria-current), its edges static until someone interacts (v1.10; active: ${su.active.join(" ") || "none"})`);
  await page.locator("#d1-n-email").click();
  await page.mouse.move(5, 890);
  await page.waitForTimeout(200);
  su = await selInfo();
  ok(su.cur.includes("d1-n-email") && su.active.length === 1 && su.active[0] === "agent>email", `node-selected, after a click on email.send: its edge is active (${su.active.join(" ")})`);
  await page.goto(base + "agent-edit.html?chrome=0&freeze=1");
  await page.waitForTimeout(300);
  ok(!(await selInfo()).active.length && (await page.locator('.oaf-diagram [data-status="selected"]:visible').count()) === 1, "agent-edit default: Instructions keeps its selected look, no edge highlighted or moving on load (v1.10)");
  // stacked (< 960 px): no SVG layer, the CSS connectors
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto(base + "agent-diagram.html?chrome=0&freeze=1");
  await page.waitForTimeout(250);
  ok(!(await page.locator(".oaf-diagram__edges").count()) || !(await page.locator(".oaf-diagram[data-edges]").count()), "stacked below 960 px: no edge layer, the stacked arrows stay");
  await page.setViewportSize({ width: 1440, height: 900 });
  // more air: gaps from the tokens
  await page.goto(base + "agent-diagram.html?chrome=0&freeze=1");
  await page.waitForTimeout(250);
  const gaps = await page.evaluate(() => { const st = [...document.querySelectorAll(".oaf-diagram__stages")].find((e) => e.getClientRects().length); const n = st.querySelector(".oaf-diagram__nodes"); return { col: getComputedStyle(st).columnGap, row: getComputedStyle(n).rowGap }; });
  ok(gaps.col === "64px" && gaps.row === "20px", `more air: 64 px between columns, 20 px between nodes (${JSON.stringify(gaps)})`);
  ok(!errs.length, "no page errors " + errs.join("; "));
} finally {
  await browser.close();
  server.kill();
}
console.log(out.join("\n"));
