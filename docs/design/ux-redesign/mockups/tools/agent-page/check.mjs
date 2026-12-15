import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// Interaction checks for the agent page (v1.11: ONE right panel with tabs Chat · Edit · Runs · Versions (tablist ARIA,
// roving tabindex, shortcuts, each tab keeps its state), permissions (use-only viewers: Chat and Runs), the ribbon named
// after the last tab, the Chat target selector; v1.12: the panel OPEN on entry, its head = the page header (h1, status,
// save state, Publish, ⋯ above the tabs; two rows at every width), no chip, ?variant= harmless, ribbon flags, the h1
// kept for AT when closed, the diagram beside the open panel at 960–1920, the mobile peek; v1.9: SVG edges with
// arrowheads, run paths, the selected node; compact diagram; node → its field; Publish modal; nav drawer; mobile
// sheet; v1.13: the badges on the head's first row beside ⋯, the name clamped to two lines with its full words in its
// title and accessible name, Publish on the draft row, the Menu ribbon on the left edge, and each ribbon level with the
// × of what it opens (and with each other) within 1 px; agent-use enters as the peek on a phone). Starts and stops its
// own server. Paths: tools/env.mjs.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { chromium, LAUNCH_ENV } = await import("../env.mjs");
const port = 8791;
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", ROOT], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ env: LAUNCH_ENV });
const out = [];
const ok = (c, m) => out.push(`${c ? "PASS" : "FAIL"} ${m}`);
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const base = `http://127.0.0.1:${port}/screens/`;
  // the ribbon (and the peek's expand button) answer with their label, not their flags
  const active = () => page.evaluate(() => document.activeElement?.id || document.activeElement?.getAttribute("aria-label") || document.activeElement?.querySelector?.("[data-handle-label]")?.textContent.trim() || document.activeElement?.textContent.trim().slice(0, 30));
  const label = async (loc) => (await loc.locator("[data-handle-label]").first().textContent()).trim();
  const box = (sel) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), w: Math.round(r.width) }; });
  // v1.11 the panel: one tablist (Chat · Edit · Runs · Versions); state = { open, tab, view }
  const settle = () => page.waitForFunction(() => !document.querySelector(".oaf-motion-ghost")); // tab crossfade copies gone
  const P = (id) => page.evaluate((id) => {
    const d = document.getElementById(id);
    const t = d.querySelector('[role="tab"][aria-selected="true"]');
    const p = t && document.getElementById(t.getAttribute("aria-controls"));
    const v = p && [...p.querySelectorAll(":scope > .oaf-dock__view")].find((x) => !x.hidden);
    return { open: !d.hasAttribute("data-closed") && getComputedStyle(d).visibility !== "hidden", tab: t?.dataset.label, view: v?.id, tabs: [...d.querySelectorAll('[role="tab"]')].filter((x) => !x.hidden).map((x) => x.dataset.label).join("|") };
  }, id);
  // 1. agent-use: the conversation is the Chat tab of the panel over the canvas, right edge; the diagram stays in view
  await page.goto(base + "agent-use.html?state=done&chrome=0&freeze=1");
  await page.evaluate(() => localStorage.clear());
  const drawer = page.locator("#r1-dock");
  const dr0 = await box("#r1-dock");
  ok(dr0.r === 1440 && dr0.w === 440, `panel flush to the right edge, narrow 440 (${JSON.stringify(dr0)})`);
  const stages = ".oaf-diagram__stages:visible";
  const g0 = await page.locator(stages).first().evaluate((e) => { const k = [...e.children].map((c) => c.getBoundingClientRect()); return { l: Math.round(k[0].left), r: Math.round(k[k.length - 1].right) }; });
  ok(g0.r < dr0.l, `diagram ends before the panel (${g0.r} < ${dr0.l})`);
  ok(Math.abs(g0.l - 0 - (dr0.l - g0.r)) < 80, `diagram centred in what the panel leaves (left ${g0.l}, right gap ${dr0.l - g0.r})`);
  let s1 = await P("r1-dock");
  ok(s1.open && s1.tab === "Chat" && s1.tabs === "Chat|Edit|Runs|Versions", `agent-use: open on Chat; tabs ${s1.tabs}`);
  ok((await page.locator(".oaf-canvas__bar, .oaf-canvas__views, .oaf-canvas__chip, [data-variants], meta[name=oaf-variants]").count()) === 0 && (await page.locator("h1").count()) === 1 && (await page.locator("#r1-dock .oaf-dock__identity h1").count()) === 1, "v1.12: no floating bar, no chip, no variants: the panel head holds the one h1");
  const tablist = page.locator("#r1-dock [role=tablist]");
  ok((await tablist.getAttribute("aria-label")) && (await page.locator("#r1-dock [role=tab]").evaluateAll((ts) => ts.every((t) => t.getAttribute("aria-controls") && document.getElementById(t.getAttribute("aria-controls"))?.getAttribute("role") === "tabpanel" && document.getElementById(t.getAttribute("aria-controls")).getAttribute("aria-labelledby") === t.id && /^Alt\+Shift\+[A-Z]$/.test(t.getAttribute("aria-keyshortcuts") ?? "")))), "tablist ARIA: every tab controls a tabpanel labelled by it, with aria-keyshortcuts");
  ok((await page.locator("#r1-dock [role=tab][tabindex='0']").count()) === 1, "roving tabindex: one tab in the Tab order");
  await page.locator('#r1-dock [data-drawer-close]:visible').click();
  const r1h = page.locator('.oaf-dock__handle[aria-controls="r1-dock"]');
  ok((await drawer.getAttribute("data-closed")) !== null && (await r1h.isVisible()) && (await label(r1h)) === "Chat", "× closes; the ribbon shows, named Chat");
  ok((await active()) === "Chat" && (await r1h.getAttribute("aria-expanded")) === "false", "focus to the ribbon, aria-expanded=false: " + (await active()));
  await page.waitForTimeout(300);
  const stg = await page.locator(".oaf-canvas__stage").evaluate((e) => { const c = getComputedStyle(e); return { w: e.clientWidth - parseFloat(c.paddingRight), l: parseFloat(c.paddingLeft), r: parseFloat(c.paddingRight) }; });
  ok(stg.w > 1180 && stg.l === stg.r && stg.r === 128, `closed: the stage takes the width, keeping the ribbon's room (--oaf-canvas-ribbon-room, 128) at both ends (${JSON.stringify(stg)})`);
  await page.keyboard.press("Enter");
  ok((await drawer.getAttribute("data-closed")) === null && (await active()) === "r1-tab-chat", "the ribbon opens it, focus to the selected tab: " + (await active()));
  await page.locator("#r1-dock .oaf-run-card__actions a").first().focus();
  await page.keyboard.press("Escape");
  ok((await drawer.getAttribute("data-closed")) !== null && (await active()) === "Chat", "Esc (on a button) closes, focus to the ribbon: " + (await active()));
  await r1h.click();
  ok((await drawer.getAttribute("data-closed")) === null && (await r1h.getAttribute("aria-expanded")) === "true", "the ribbon reopens it");
  await page.locator('#r1-dock [data-drawer-size]:visible').click();
  await page.waitForTimeout(300);
  const dr1 = await box("#r1-dock");
  const g1 = await page.locator(stages).first().evaluate((e) => Math.round(e.lastElementChild.getBoundingClientRect().right));
  ok(dr1.w === 640 && (await page.locator('#r1-dock [data-drawer-size]:visible').getAttribute("aria-pressed")) === "true", `wide toggle: 640 px, aria-pressed=true (${dr1.w})`);
  ok(g1 <= dr1.l, `wide: the diagram still ends before the panel (${g1} <= ${dr1.l})`);
  await page.locator("#r1-dock .oaf-composer__input:visible").first().focus();
  await page.keyboard.press("Escape");
  ok((await drawer.getAttribute("data-closed")) === null, "Esc inside the composer does not close it");
  await page.evaluate(() => localStorage.clear());
  // 1b. v1.11 tabs: arrows skip nothing for editors; Esc from any tab closes; shortcuts open each tab; each tab keeps its state
  await page.goto(base + "agent-use.html?state=done&chrome=0&freeze=1");
  await page.locator("#r1-tab-chat").focus();
  const seq = [];
  for (let i = 0; i < 4; i++) { await page.keyboard.press("ArrowRight"); seq.push((await P("r1-dock")).tab); }
  ok(seq.join(">") === "Edit>Runs>Versions>Chat" && (await active()) === "r1-tab-chat", `ArrowRight cycles the tabs and wraps (${seq.join(" > ")})`);
  await page.keyboard.press("End");
  ok((await P("r1-dock")).tab === "Versions", "End: the last tab");
  await page.keyboard.press("Home");
  ok((await P("r1-dock")).tab === "Chat" && (await page.locator("#r1-tab-versions").getAttribute("tabindex")) === "-1", "Home: the first tab; roving tabindex");
  for (const t of ["edit", "runs", "versions"]) {
    await page.locator(`#r1-tab-${t}`).click();
    await page.keyboard.press("Escape");
    ok((await P("r1-dock")).open === false && (await label(r1h)) === t[0].toUpperCase() + t.slice(1) && (await active()) === t[0].toUpperCase() + t.slice(1), `Esc from ${t}: closes the whole panel; the ribbon is named after it and focused`);
    await page.keyboard.press("Enter");
    ok((await P("r1-dock")).tab.toLowerCase() === t && (await active()) === `r1-tab-${t}`, `the ribbon reopens ${t}`);
  }
  await page.locator("#r1-tab-edit").click();
  await page.locator("#c4-name").fill("Daily news (kept)");
  await page.locator("#r1-tab-chat").click();
  await page.locator("#r1-msg-pub, #r1-dock .oaf-composer__input:visible").first().fill("and science?");
  await page.locator("#r1-tab-edit").click();
  await page.locator("#r1-tab-chat").click();
  ok((await page.locator("#c4-name").inputValue()) === "Daily news (kept)" && (await page.locator("#r1-dock .oaf-composer__input:visible").first().inputValue()) === "and science?", "each tab keeps its state (form field, chat message)");
  // shortcuts (not inside a text field)
  await page.locator('#r1-dock [data-drawer-close]:visible').click();
  await page.locator("body").press("Alt+Shift+KeyR");
  ok((await P("r1-dock")).open && (await P("r1-dock")).tab === "Runs" && (await active()) === "r1-tab-runs", "Alt+Shift+R opens the panel on Runs (focus on the tab)");
  await page.keyboard.press("Alt+Shift+KeyV");
  ok((await P("r1-dock")).tab === "Versions", "Alt+Shift+V: Versions while open");
  await page.keyboard.press("Alt+Shift+KeyE");
  ok((await P("r1-dock")).tab === "Edit", "Alt+Shift+E: Edit");
  await page.locator("#c4-name").focus();
  await page.keyboard.press("Alt+Shift+KeyC");
  ok((await P("r1-dock")).tab === "Edit", "inside a text field the shortcut types (no tab switch)");
  await page.locator("#r1-tab-edit").focus();
  await page.keyboard.press("Alt+Shift+KeyC");
  ok((await P("r1-dock")).tab === "Chat", "Alt+Shift+C: Chat");
  // Chat target (editors): Published v3 | Draft, remembered; the draft composer says so and has its own border
  const target = () => page.evaluate(() => { const c = document.querySelector("#r1-dock [data-remember] input:checked"); const f = [...document.querySelectorAll("#r1-dock .oaf-composer")].find((x) => x.getClientRects().length); return { v: c?.value, ctx: f?.querySelector(".oaf-composer__context")?.textContent, border: f && getComputedStyle(f).borderTopColor, draft: f?.dataset.target }; });
  let tg = await target();
  ok(tg.v === "published" && tg.ctx === "To: Published v3", `Chat target: Published v3 by default, composer “${tg.ctx}”`);
  await settle();
  await page.locator('#r1-p-chat label:has(input[value="draft"])').click();
  tg = await target();
  const warn = await page.evaluate(() => { const d = document.createElement("div"); d.style.color = "var(--oaf-composer-border-draft)"; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
  ok(tg.v === "draft" && tg.ctx === "To: Draft" && tg.draft === "draft" && tg.border === warn, `Draft: composer “${tg.ctx}”, border token --oaf-composer-border-draft (${tg.border})`);
  await page.reload();
  ok((await target()).v === "draft", "the choice is remembered (reload: still Draft)");
  await page.evaluate(() => localStorage.clear());
  // viewers (use-only): Chat and Runs only (Edit and Versions absent), no selector; arrows skip the absent tabs
  await page.goto(base + "agent-use.html?state=done&role=viewer&chrome=0&freeze=1");
  s1 = await P("r1-dock");
  ok(s1.tabs === "Chat|Runs" && (await page.locator("#r1-tab-edit, #r1-tab-versions").evaluateAll((x) => x.every((t) => t.hidden))), `viewer: tabs ${s1.tabs} (Edit and Versions absent, not disabled)`);
  ok(!(await page.locator("#r1-dock [data-remember]").isVisible()) && (await page.locator("#r1-dock .oaf-composer:visible .oaf-composer__context").first().textContent()) === "To: Published v3", "viewer: no target selector, always Published");
  await page.locator("#r1-tab-chat").focus();
  await page.keyboard.press("ArrowRight");
  ok((await active()) === "r1-tab-runs", "viewer: ArrowRight skips the absent tabs (Chat → Runs)");
  await page.keyboard.press("ArrowRight");
  ok((await active()) === "r1-tab-chat", "viewer: and wraps back to Chat");
  await page.keyboard.press("Alt+Shift+KeyE");
  ok((await P("r1-dock")).tab === "Chat", "viewer: Alt+Shift+E does nothing (no Edit tab)");
  await page.locator("#r1-tab-runs").click();
  ok((await page.locator("#r1-v-runs").innerText()).includes("Your runs") && !(await page.locator("#r1-v-runs").innerText()).includes("Marta Gil"), "viewer: Runs lists only their own runs");
  await page.locator("#r1-tab-chat").click();
  // 2. compact nodes (v1.5): width from content between min and max; one width per column; centred
  for (const w of [1440, 1920]) {
    await page.setViewportSize({ width: w, height: w === 1920 ? 1080 : 900 });
    await page.goto(base + "agent-diagram.html?drawer=closed&chrome=0");
    const cols = await page.evaluate(() => [...document.querySelectorAll(".oaf-diagram:not([hidden] *) .oaf-diagram__stage")].filter((s) => s.getClientRects().length).map((s) => ({ x: Math.round(s.getBoundingClientRect().left), widths: [...new Set([...s.querySelectorAll(":scope > .oaf-diagram__nodes > .oaf-diagram__slot:not(.oaf-diagram__slot--ghost)")].filter((n) => n.getClientRects().length).map((n) => Math.round(n.getBoundingClientRect().width)))] })));
    const st = await page.evaluate(() => { const s = document.querySelector(".oaf-canvas__stage").getBoundingClientRect(); const g = document.querySelector(".oaf-diagram__stages"); const a = g.firstElementChild.getBoundingClientRect(), b = g.lastElementChild.getBoundingClientRect(); return { left: a.left - s.left, right: s.right - b.right }; });
    ok(cols.length === 4 && cols.every((c, i) => !i || c.x > cols[i - 1].x), `${w}: 4 columns left to right at x=${cols.map((c) => c.x).join("/")}`);
    ok(cols.every((c) => c.widths.length === 1 && c.widths[0] >= 160 && c.widths[0] <= 304), `${w}: one width per column, 160–304 px (${cols.map((c) => c.widths.join("|")).join(" · ")})`);
    ok(Math.abs(st.left - st.right) < 24, `${w}: centred (left ${Math.round(st.left)}, right ${Math.round(st.right)})`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // 4. v1.12 agent-diagram: entering an agent, the panel is OPEN on Chat (its head = the page header; no ribbon); a node
  //    switches it to Edit, focused on its field; Esc closes it and returns focus to the node; the ribbon reopens the last tab
  await page.goto(base + "agent-diagram.html?chrome=0");
  await page.evaluate(() => localStorage.clear());
  const d1 = () => P("d1-panel");
  const ribbon = page.locator('.oaf-dock__handle[aria-controls="d1-panel"]');
  ok((await d1()).open && (await d1()).tab === "Chat" && !(await ribbon.isVisible()) && (await ribbon.getAttribute("aria-expanded")) === "true", "v1.12 entry: the panel is OPEN on Chat (no ribbon while open, aria-expanded=true)");
  await page.locator("#d1-n-email").focus();
  await page.keyboard.press("Enter");
  let st = await d1();
  ok(st.open && st.tab === "Edit" && st.view === "d1-v-edit" && (await active()) === "c4-t-email", "node Enter: panel on Edit, focus on email.send's field: " + (await active()));
  ok((await page.locator("[data-node-target]").evaluate((e) => e.contains(document.getElementById("c4-t-email")) && e.textContent.includes("team@acme.com"))), "the node's fields are marked as one block (tool + its safeguard)");
  ok((await page.locator("#d1-n-email").getAttribute("aria-current")) === "true", "the node stays highlighted (aria-current) while its field shows");
  ok((await page.locator(".oaf-dock").count()) === 1, "one panel on the page (no side dock)");
  await page.keyboard.press("Escape");
  ok(!(await d1()).open && (await active()) === "d1-n-email", "Esc (from the field) closes, focus back to the node: " + (await active()));
  ok((await label(ribbon)) === "Edit", "the ribbon is named after the last tab: " + (await label(ribbon)));
  await page.locator("#d1-f-model").click();
  ok((await active()) === "c4-model" && (await page.evaluate(() => location.hash)) === "#c4-model", "facet click: focus on the Model field");
  await page.locator("#d1-panel [data-drawer-close]:visible").click();
  ok((await active()) === "d1-f-model", "× returns focus to the node too: " + (await active()));
  await page.locator("#d1-n-format").click();
  ok((await page.locator("#c4-adv").evaluate((e) => e.open)) && (await active()) === "c4-limit", "a node whose field is in a closed disclosure opens it: " + (await active()));
  await page.locator("#d1-tab-runs").click();
  st = await d1();
  ok(st.open && st.tab === "Runs" && st.view === "d1-v-runs" && (await active()) === "d1-tab-runs" && (await page.locator("#d1-tab-runs").getAttribute("aria-selected")) === "true", "Runs tab: same panel, aria-selected on Runs");
  await page.keyboard.press("Escape");
  ok(!(await d1()).open && (await active()) === "Runs" && (await label(ribbon)) === "Runs", "Esc in Runs: closes; focus + label on the ribbon (Runs)");
  await page.keyboard.press("Enter");
  ok((await d1()).tab === "Runs" && (await active()) === "d1-tab-runs", "ribbon reopens the last tab (Runs)");
  await page.locator('#d1-v-runs a[data-set-state="run-trace"]').click();
  ok((await page.evaluate(() => document.documentElement.dataset.state)) === "run-trace" && (await d1()).view === "d1-v-run" && (await active()) === "d1-run-title", "a run from Runs lights its path on the diagram; its steps are a drill-in of Runs: " + (await active()));
  ok((await page.locator('#d1-v-run a[href="run.html"]').isVisible()), "the run links to the full run page");
  await page.locator("#d1-v-run .oaf-dock__back").click();
  ok((await page.evaluate(() => document.documentElement.dataset.state)) === "default" && (await d1()).view === "d1-v-runs" && (await d1()).open, "back: the Runs list again, the path cleared");
  ok((await page.locator('#d1-v-runs a[href="run.html"]').count()) === 1, "a run can still open as the full run page");
  // state URLs map to the panel's tabs
  for (const [u, tab, view, extra] of [["agent-diagram.html?state=node-selected", "Edit", "d1-v-edit", "c4-t-email"], ["agent-diagram.html?state=run-trace", "Runs", "d1-v-run"], ["agent-diagram.html?state=viewer-node", "Chat", "d1v-d-email"]]) {
    await page.goto(base + u + "&chrome=0");
    await page.waitForTimeout(200);
    const r = await d1();
    const mark = extra ? await page.evaluate((id) => !!document.getElementById(id).closest("[data-node-target]"), extra) : true;
    ok(r.open && r.tab === tab && r.view === view && mark, `${u}: panel open on ${tab} › ${view}${extra ? ", " + extra + " marked" : ""}`);
  }
  // viewers: Chat and Runs only; a node opens its read-only details inside Chat, never the form
  await page.goto(base + "agent-diagram.html?state=viewer&chrome=0");
  ok((await d1()).tabs === "Chat|Runs" && (await d1()).open && (await d1()).tab === "Chat", "viewer: open on Chat on entry, tabs Chat|Runs");
  await page.locator("#d1v-n-search").click();
  ok((await d1()).tab === "Chat" && (await d1()).view === "d1v-d-search" && (await active()) === "d1v-d-search-title" && (await page.locator("#d1v-d-search input, #d1v-d-search textarea").count()) === 0, "viewer: node → read-only details in Chat, focus on its title");
  await page.keyboard.press("Escape");
  ok((await active()) === "d1v-n-search" && (await label(ribbon)) === "Chat", "viewer: Esc → node; ribbon “Chat”");
  // agent-use: an editor's node opens Edit on its field; a viewer's its details inside Chat (back to the chat)
  await page.goto(base + "agent-use.html?state=needs-you&chrome=0&freeze=1");
  await page.locator("#r1-n-email").click();
  ok((await P("r1-dock")).tab === "Edit" && (await active()) === "c4-t-email", "agent-use editor: node → Edit on its field");
  await page.goto(base + "agent-use.html?state=needs-you&role=viewer&chrome=0&freeze=1");
  await page.locator("#r1v-n-email").click();
  ok((await P("r1-dock")).view === "r1v-d-email" && (await page.locator("#r1v-d-email").getByText("Needs you").isVisible()), "agent-use viewer: node → its details, with what it is doing in this run (Needs you)");
  await page.locator("#r1v-d-email .oaf-dock__back").click();
  ok((await P("r1-dock")).view === "r1-v-chat", "back to the conversation (kept, mounted)");
  await page.locator("#r1v-n-search").click();
  await page.keyboard.press("Escape");
  ok((await active()) === "r1v-n-search" && (await label(page.locator(".oaf-dock__handle"))) === "Chat", "viewer: Esc → node; the ribbon names the tab (Chat)");
  // anatomy states map to tabs; default and menu: open on Chat (v1.12)
  for (const [st2, tab] of [["default", "Chat"], ["menu", "Chat"], ["runs", "Runs"], ["versions", "Versions"]]) {
    await page.goto(base + `agent-anatomy.html?state=${st2}&chrome=0`);
    const v = await P("r3-panel");
    ok(v.open && v.tab === tab, `agent-anatomy ?state=${st2}: panel open on ${tab}`);
  }
  ok(await page.goto(base + "agent-anatomy.html?state=menu&chrome=0").then(() => page.locator("#r3-menu").isVisible()), "agent-anatomy ?state=menu: the ⋯ menu open in the panel head");
  // a closed panel (× / Esc / ?drawer=closed) is really out of view and out of the tab order
  await page.goto(base + "agent-diagram.html?drawer=closed&chrome=0");
  ok(await page.locator("#d1-panel").evaluate((d) => getComputedStyle(d).visibility === "hidden" && d.getBoundingClientRect().left >= innerWidth - 1), "closed panel: off the right edge, visibility hidden (out of the Tab order)");
  // 5. agent-edit: Publish modal
  await page.goto(base + "agent-edit.html?chrome=0");
  const pub = page.locator('#c4-panel .oaf-dock__identity a[data-dialog-open="c4-publish"]:visible');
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
  // 6. immersive drawer from the Menu ribbon (v1.13; was the floating button)
  await page.locator("[data-nav-toggle]").click();
  ok((await page.locator(".oaf-sidebar").isVisible()) && (await active()) === "Close navigation", "drawer opens over the canvas, focus to close");
  await page.keyboard.press("Escape");
  ok((await active()) === "Menu", "Esc closes drawer, focus back on the Menu ribbon: " + (await active()));
  // 7. edit: node link jumps to field
  await page.locator("#c4-f-model").click();
  ok((await page.evaluate(() => location.hash)) === "#c4-model", "node link targets its field");
  // 7b. Publish sheet names version 4 (v3 agent)
  ok((await page.locator("#c4-publish").textContent()).includes("Publish version 4"), "Publish sheet: version 4");
  // 7c. v1.11: agent-edit opens on Edit; Chat replaces Try draft; entering Chat from Edit with unpublished changes
  // suggests Draft but never switches by itself
  const ltr = () => page.evaluate(() => { const k = [...document.querySelectorAll(".oaf-diagram__stage")].filter((s) => s.getClientRects().length).map((s) => s.getBoundingClientRect()); return k.length === 4 && k.every((r, i) => !i || (r.left > k[i - 1].right && Math.abs(r.top - k[0].top) < 2)); });
  ok((await page.locator(".oaf-dock").count()) === 1 && (await page.locator(".oaf-dock--drawer").count()) === 1, "agent-edit: a single right panel (one .oaf-dock)");
  for (const w of [1280, 1440, 1680, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(base + "agent-edit.html?chrome=0");
    let s = await P("c4-panel");
    ok(s.open && s.tab === "Edit" && (await ltr()), `${w}: panel open on Edit, diagram left to right`);
    await page.goto(base + "agent-edit.html?state=try&chrome=0");
    s = await P("c4-panel");
    ok(s.open && s.tab === "Chat" && (await page.locator('#c4-p-chat input[value="draft"]').isChecked()) && (await ltr()), `${w} try: Chat on Draft, diagram left to right`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + "agent-edit.html?chrome=0");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  ok((await P("c4-panel")).tabs === "Chat|Edit|Runs|Versions", "tabs Chat | Edit | Runs | Versions at the panel's top (no Edit | Try draft)");
  ok((await page.getByText("Try draft", { exact: true }).count()) === 0, "no “Try draft” left on the page");
  const sug = page.locator("#c4-p-chat [data-suggest]");
  await page.locator("#c4-tab-chat").click();
  ok((await sug.isVisible()) && (await page.locator('#c4-p-chat input[value="published"]').isChecked()), "from Edit with unpublished changes: Chat suggests Draft, Published stays selected (no switch by itself)");
  await settle();
  await sug.getByRole("button").click();
  ok((await page.locator('#c4-p-chat input[value="draft"]').isChecked()) && !(await sug.isVisible()) && (await page.locator("#c4-panel .oaf-composer:visible .oaf-composer__context").first().textContent()) === "To: Draft", "“Send to Draft” picks Draft: the composer says “To: Draft”, the hint goes");
  await settle();
  await page.locator('#c4-p-chat label:has(input[value="published"])').click();
  await page.locator("#c4-tab-runs").click();
  await page.locator("#c4-tab-chat").click();
  ok(!(await sug.isVisible()), "the suggestion only comes from Edit (not from Runs)");
  await page.evaluate(() => localStorage.clear());
  await page.goto(base + "agent-edit.html?chrome=0");
  await page.locator("#c4-panel [data-drawer-close]:visible").click();
  await page.locator("#c4-f-model").click();
  ok((await P("c4-panel")).tab === "Edit" && (await active()) === "c4-model", "a node link opens the panel on Edit (its field)");
  await page.locator("#c4-tab-chat").click();
  await page.locator("#c4-f-model").click();
  ok((await P("c4-panel")).tab === "Edit", "a node link switches from Chat to Edit");
  // 7d. builder: the same panel with Assistant · Edit · Steps · History (oaf-ui#101); open on Assistant
  await page.goto(base + "builder.html?chrome=0&freeze=1");
  const b5 = () => P("c5-assistant");
  ok((await b5()).open && (await b5()).tab === "Assistant" && (await b5()).tabs === "Assistant|Edit|Steps|History", "builder: panel open on Assistant; tabs Assistant|Edit|Steps|History");
  await page.locator("#c5-assistant [data-drawer-close]:visible").click();
  const b5h = page.locator('.oaf-dock__handle[aria-controls="c5-assistant"]');
  ok(!(await b5()).open && (await label(b5h)) === "Assistant" && (await active()) === "Assistant", "builder: × closes; ribbon “Assistant”, focused");
  await page.keyboard.press("Enter");
  ok((await b5()).open && (await active()) === "c5-tab-assistant", "builder: reopens, focus to the Assistant tab: " + (await active()));
  await page.locator("#c5d-n-search").click();
  ok((await b5()).tab === "Edit" && (await active()) === "c5-e-t-search", "builder: a node opens Edit on its field");
  await page.locator("body").press("Alt+Shift+KeyA");
  ok((await b5()).tab === "Assistant", "builder: Alt+Shift+A back to the Assistant");
  await settle();
  // oaf-ui#101 (decision 20): the last step opens the Steps tab, focused on its title; no modal; the diagram stays in view
  await page.locator("#c5-p-assistant .oaf-last-step").click();
  ok((await b5()).open && (await b5()).tab === "Steps" && (await active()) === "c5-s-title" && !(await page.locator('[role="dialog"][aria-modal="true"]:visible').count()), "builder: last step opens the Steps tab (no modal), focus on its title: " + (await active()));
  ok((await box("#c5d-n-search")).r <= (await box("#c5-assistant")).l, "builder: the diagram stays in view beside Steps");
  await page.locator("body").press("Alt+Shift+KeyH");
  ok((await b5()).tab === "History" && (await page.locator("#c5-p-history .oaf-list__row").count()) === 1, "builder: Alt+Shift+H opens History, a tab (no modal)");
  await page.locator("body").press("Alt+Shift+KeyA");
  await settle();
  ok((await page.locator("#c5-assistant .oaf-approval-dock").isVisible()), "builder: approval dock at the panel's foot");
  // 8. mobile agent-use: v1.13 (decided) it enters as the peek, which keeps “Needs you” in view; expanded, the bottom sheet
  //    with the same tabs + no overflow
  const m = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const peek = () => m.evaluate(() => {
    const d = document.querySelector(".oaf-dock--drawer:not([hidden])");
    const r = (s) => { const e = d.querySelector(s); return e && e.getClientRects().length && getComputedStyle(e).visibility !== "hidden" ? e.getBoundingClientRect() : null; };
    const name = r(".oaf-dock__name"), status = r(".oaf-dock__status"), tabs = r(".oaf-dock__tabs"), exp = r(".oaf-dock__expand");
    return { closed: d.hasAttribute("data-closed"), name: !!name && name.bottom <= innerHeight, status: !!status && status.bottom <= innerHeight, tabs: !!tabs, exp: !!exp && exp.bottom <= innerHeight, top: Math.round(d.getBoundingClientRect().top), handle: !!document.querySelector(".oaf-dock__handle")?.getClientRects().length, active: document.activeElement?.className ?? "", flags: [...d.querySelectorAll(".oaf-dock__peek-flag")].filter((f) => f.getClientRects().length).map((f) => f.textContent.trim()) };
  });
  await m.goto(base + "agent-use.html?state=needs-you&chrome=0&freeze=1");
  await m.waitForTimeout(150);
  let pk = await peek();
  ok(pk.closed && pk.name && pk.status && pk.exp && !pk.tabs && pk.top > 600 && pk.flags.join() === "Needs you", `v1.13 mobile agent-use enters as the peek (name, status, expand), “Needs you” in it ${JSON.stringify(pk)}`);
  await m.locator("#r1-dock .oaf-dock__expand").click();
  await m.waitForTimeout(400);
  ok((await m.locator("#r1-dock .oaf-dock__peek-flag:visible").count()) === 0, "expanded: the peek's “Needs you” badge goes (the approval dock says it)");
  const r = await m.evaluate(() => {
    const d = document.getElementById("r1-dock").getBoundingClientRect();
    const conv = [...document.querySelectorAll("#r1-dock .oaf-dock__body")].find((x) => x.getClientRects().length).getBoundingClientRect();
    const tabs = [...document.querySelectorAll("#r1-dock [role=tab]")].filter((t) => t.getClientRects().length).length;
    return { top: Math.round(d.top), convH: Math.round(conv.height), tabs, over: document.documentElement.scrollWidth - innerWidth };
  });
  ok(r.convH >= 200 && r.tabs === 4 && r.over <= 0, `mobile needs-you: the sheet with 4 tabs, conversation ${r.convH}px (sheet top ${r.top}), no overflow`);
  await m.locator("#r1-dock [data-drawer-close]:visible").click();
  await m.waitForTimeout(500);
  pk = await peek();
  ok(pk.closed && pk.name && pk.status && pk.exp && !pk.tabs && !pk.handle && pk.top > 600 && pk.active.includes("oaf-dock__expand"), `v1.12 mobile: × collapses the sheet to its peek (name + status + expand in view, tabs hidden, no handle bar), focus on expand ${JSON.stringify(pk)}`);
  await m.locator("#r1-dock .oaf-dock__expand").click();
  ok((await m.locator("#r1-dock [role=tab]:visible").count()) === 4 && (await m.locator("#r1-dock").getAttribute("data-closed")) === null, "the peek's expand reopens the sheet");
  // 8a. v1.12 mobile: entering an agent the sheet starts as its peek (name, status, Publish), expandable
  await m.goto(base + "agent-diagram.html?state=draft-changes&chrome=0");
  await m.waitForTimeout(150);
  pk = await peek();
  const pubIn = await m.locator('#d1-panel .oaf-dock__publish a:visible').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
  ok(pk.closed && pk.name && pk.status && pk.exp && pubIn && !pk.tabs && pk.top > 600, `mobile entry: the sheet is a peek with name, status and Publish in view ${JSON.stringify(pk)}`);
  ok((await m.locator("#d1-panel .oaf-dock__expand").getAttribute("aria-expanded")) === "false" && (await label(m.locator("#d1-panel .oaf-dock__expand"))) === "Chat", "the peek's expand: aria-expanded=false, names the tab it opens (Chat)");
  // 8b. mobile: a node (outline row) opens the sheet on its field; Esc → the row
  await m.goto(base + "agent-diagram.html?chrome=0");
  const row = m.locator('.oaf-diagram-view__outline a[href="#c4-t-email"]:visible').first();
  await row.click();
  const sh = await m.evaluate(() => { const d = document.getElementById("d1-panel").getBoundingClientRect(); return { top: Math.round(d.top), bottom: Math.round(d.bottom), w: Math.round(d.width), active: document.activeElement.id }; });
  ok(sh.w >= 390 && sh.bottom >= 840 && sh.active === "c4-t-email", `mobile: node → bottom sheet on its field (${JSON.stringify(sh)})`);
  await m.keyboard.press("Escape");
  ok(await row.evaluate((e) => e === document.activeElement), "mobile: Esc → focus back on the outline row");
  ok((await m.locator("#d1-panel .oaf-dock__expand").isVisible()) && (await label(m.locator("#d1-panel .oaf-dock__expand"))) === "Edit", "mobile: the peek's expand names the last tab (Edit)");
  await m.locator("#d1-panel .oaf-dock__expand").click();
  await m.locator("#d1-tab-versions").click();
  ok(await m.locator("#d1-v-versions").isVisible(), "mobile: Versions is a tab of the same sheet");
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
  ok(await page.locator("#d1-v-edit").getByText("side_effect: external").isVisible(), "node settings (the Edit form): one line on external effects (Needs approval)");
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
    await page.locator('.oaf-dock--drawer [role=tab][data-label="Runs"]').first().click();
    await page.waitForTimeout(200);
    ok(!(await selInfo()).cur.length, `${u}: another tab (Runs) clears the selection`);
  }
  await page.goto(base + "agent-use.html?state=done&role=viewer&chrome=0&freeze=1");
  await page.waitForTimeout(250);
  await page.locator("#r1v-n-search").click();
  await page.waitForTimeout(200);
  let su = await selInfo();
  ok(su.cur.includes("r1v-n-search"), "Chat (viewer): the node whose details show is selected");
  await page.locator('#r1-dock .oaf-dock__back:visible').first().click();
  await page.waitForTimeout(200);
  ok(!(await selInfo()).cur.length, "Chat (viewer): back to the conversation clears it");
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
  await page.goto(base + "agent-diagram.html?drawer=closed&chrome=0&freeze=1");
  await page.waitForTimeout(250);
  const gaps = await page.evaluate(() => { const st = [...document.querySelectorAll(".oaf-diagram__stages")].find((e) => e.getClientRects().length); const n = st.querySelector(".oaf-diagram__nodes"); return { col: getComputedStyle(st).columnGap, row: getComputedStyle(n).rowGap }; });
  ok(gaps.col === "64px" && gaps.row === "20px", `more air: 64 px between columns, 20 px between nodes (${JSON.stringify(gaps)})`);
  // 12. v1.12 team decision: the panel variant. Every agent page opens with the panel OPEN (Chat; Edit / Assistant when the
  //     page or URL says so); its head is the page header: the one h1 (the name), status badges, save state, Publish (the
  //     one primary, when there is something to publish), ⋯, above the tabs. No chip; old ?variant= URLs are harmless.
  const head = () => page.evaluate(() => {
    const d = [...document.querySelectorAll(".oaf-dock--drawer")].find((x) => !x.hidden);
    const id = d.querySelector(".oaf-dock__identity");
    const v = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
    const h1s = [...document.querySelectorAll("h1")];
    const name = id.querySelector("h1"), tabs = d.querySelector(".oaf-dock__tabs");
    const pub = [...id.querySelectorAll(".oaf-dock__publish .oaf-btn")].find(v);
    const prim = [...document.querySelectorAll(".oaf-btn--primary")].filter((b) => v(b) && !b.closest(".oaf-sheet, [hidden]"));
    const nr = name.getBoundingClientRect(), pr = pub?.getBoundingClientRect();
    // v1.13: the badges on row 1 (inside the first row, right of the name, left of ⋯); Publish on the draft row under it
    const row1 = id.querySelector(".oaf-dock__id-row").getBoundingClientRect();
    const bs = [...id.querySelectorAll(".oaf-dock__status .oaf-badge")].filter(v).map((b) => b.getBoundingClientRect());
    const moreR = [...id.querySelectorAll('.oaf-dock__more [aria-haspopup="menu"]')].find(v)?.getBoundingClientRect();
    const draft = id.querySelector(".oaf-dock__draft");
    return {
      open: !d.hasAttribute("data-closed"), tab: d.querySelector('[role=tab][aria-selected="true"]')?.dataset.label,
      h1: h1s.length, h1InHead: h1s.length === 1 && id.contains(h1s[0]), name: name.innerText.trim(), nameLines: Math.round(nr.height / parseFloat(getComputedStyle(name).lineHeight)),
      badgesRow1: bs.length > 0 && bs.every((b) => b.top >= row1.top - 1 && b.bottom <= row1.bottom + 1 && b.left >= nr.right && (!moreR || b.right <= moreR.left)),
      pubRow2: !pub || (draft?.contains(pub) && pr.top >= row1.bottom),
      draftRow: !!draft && v(draft),
      above: v(tabs) && id.getBoundingClientRect().bottom <= tabs.getBoundingClientRect().top + 1,
      badges: [...id.querySelectorAll(".oaf-dock__status .oaf-badge")].filter(v).map((b) => b.textContent.trim()),
      save: [...id.querySelectorAll(".oaf-dock__save .oaf-inline-status")].filter(v).map((b) => b.textContent.trim()).join(""),
      more: [...id.querySelectorAll('.oaf-dock__more [aria-haspopup="menu"]')].some(v), pub: !!pub, primaries: prim.length, primaryIsPub: !pub || prim[0] === pub,
      chip: document.querySelectorAll(".oaf-canvas__chip, [data-variants], [data-look-by-variant]").length,
    };
  });
  for (const [u, tab, wantBadges, wantSave, wantPub, wantDraftRow = !!(wantSave || wantPub)] of [
    ["agent-diagram.html", "Chat", ["Published v3"], "", false],
    ["agent-diagram.html?state=draft-changes", "Chat", ["Published v3", "Unpublished changes"], "Saved · 5 s ago", true],
    ["agent-diagram.html?state=empty", "Chat", ["Draft"], "Saved · 3 s ago", true],
    ["agent-diagram.html?state=viewer", "Chat", ["Published v3", "Use only"], "", false],
    ["agent-use.html?state=done", "Chat", ["Published v3"], "", false],
    ["agent-use.html?state=done&role=viewer", "Chat", ["Published v3", "Use only"], "", false],
    ["agent-edit.html", "Edit", ["Published v3", "Unpublished changes"], "Saved · 5 s ago", true],
    ["agent-edit.html?state=try", "Chat", ["Published v3", "Unpublished changes"], "Saved · 5 s ago", true],
    ["agent-anatomy.html", "Chat", ["Published v3"], "", false],
    ["builder.html", "Assistant", ["Draft"], "Saved · 3 s ago", false],
    ["builder.html?state=building", "Assistant", ["Draft"], "Saving…", true],
    ["builder.html?state=published", "Assistant", ["Published v1"], "Saved · 3 s ago", false],
  ]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0&freeze=1");
    await page.waitForTimeout(150);
    const h = await head();
    ok(h.open && h.tab === tab && h.h1 === 1 && h.h1InHead && h.name === "Daily news" && h.above && !h.chip, `${u}: open on ${tab} on entry; the one h1 “${h.name}” heads the panel, above the tabs; no chip`);
    ok(JSON.stringify(h.badges) === JSON.stringify(wantBadges) && h.save === wantSave && h.more && h.pub === wantPub && h.primaries <= 1 && h.primaryIsPub, `${u}: header = ${JSON.stringify(h.badges)} · “${h.save}” · ${h.pub ? "Publish · " : ""}⋯ (one primary: ${h.primaries}) ${JSON.stringify({ want: wantBadges, wantSave, wantPub })}`);
    ok(h.badgesRow1 && h.pubRow2 && h.draftRow === wantDraftRow, `v1.13 ${u}: badges on row 1 beside ⋯; ${wantDraftRow ? "save state / Publish on the draft row under it" : "no second row (one row saved)"}`);
  }
  // two clean rows at every width: name / save state with Publish and ⋯ on row 1, the badges on ONE row 2; the name never
  // truncated; the diagram still left to right beside the open panel, no horizontal scroll
  for (const [w, hgt] of [[960, 800], [1100, 800], [1279, 800], [1280, 800], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width: w, height: hgt });
    for (const u of ["agent-edit.html", "agent-diagram.html?state=draft-changes", "agent-use.html?state=needs-you", "agent-diagram.html?state=run-trace"]) {
      await page.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0&freeze=1");
      await page.waitForTimeout(200);
      const h = await head();
      const fit = await page.evaluate(() => { const st = document.querySelector(".oaf-canvas__stage"); const k = [...document.querySelectorAll(".oaf-diagram__stage")].filter((s) => s.getClientRects().length).map((s) => s.getBoundingClientRect()); const d = document.querySelector(".oaf-dock--drawer").getBoundingClientRect(); return { over: st.scrollWidth - st.clientWidth, doc: document.documentElement.scrollWidth - innerWidth, ltr: k.length === 4 && k.every((r, i) => !i || (r.left > k[i - 1].right && Math.abs(r.top - k[0].top) < 2)), clear: Math.round(d.left - Math.max(...k.map((r) => r.right))), pw: Math.round(d.width), name: getComputedStyle(document.querySelector(".oaf-dock__name")).textOverflow }; });
      ok(h.badgesRow1 && h.pubRow2 && h.nameLines === 1, `${w} ${u}: v1.13 head: badges on row 1 beside ⋯, Publish on the draft row, “Daily news” on one line, at panel ${fit.pw}px`);
      ok(fit.over <= 0 && fit.doc <= 0 && fit.ltr && fit.clear >= 0, `${w} ${u}: the diagram fits left to right beside the open panel (no horizontal scroll; ${fit.clear}px clear of it)`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // panel widths from the tokens (v1.12): narrow 440, wide 640, 960–1279 one 336 px width
  for (const [w, u, want] of [[1440, "agent-edit.html", 440], [1440, "agent-edit.html?drawer=wide", 640], [1100, "agent-edit.html", 336], [960, "agent-edit.html?drawer=wide", 336]]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0");
    ok(Math.round((await box("#c4-panel")).w) === want, `${w} ${u}: panel ${want} px`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // old ?variant= URLs: harmless (the same page: open panel, one h1 in its head, no errors)
  for (const v of ["chip", "panel", "none"]) {
    await page.goto(base + `agent-edit.html?variant=${v}&chrome=0`);
    const h = await head();
    ok(h.open && h.h1 === 1 && h.h1InHead && h.pub && !h.chip, `agent-edit.html?variant=${v}: harmless, the same page`);
  }
  // closed: the ribbon keeps the essential state as flags (icon + word, also in its name); the h1 stays for AT
  for (const [u, id, text, sr] of [["agent-diagram.html?state=draft-changes", "d1-panel", "Unpublished", "Unpublished changes"], ["agent-diagram.html?state=problem", "d1-panel", "1 problem", "1 problem"], ["agent-use.html?state=needs-you", "r1-dock", "Needs you", "Needs you"], ["agent-edit.html", "c4-panel", "Unpublished", "Unpublished changes"], ["builder.html", "c5-assistant", "Needs you", "Needs you"], ["agent-diagram.html", "d1-panel", "", ""]]) {
    await page.goto(base + u + "&drawer=closed&chrome=0".replace(/^&/, u.includes("?") ? "&" : "?"));
    const rb = page.locator(`.oaf-dock__handle[aria-controls="${id}"]`);
    const f = await rb.evaluate((h) => ({ shown: h.getClientRects().length > 0, flags: [...h.querySelectorAll(".oaf-dock__flag")].filter((x) => x.getClientRects().length).map((x) => ({ t: x.querySelector(".oaf-dock__flag-text")?.textContent.trim() ?? "", icon: !!x.querySelector(".oaf-icon") })) }));
    const lab = await label(rb);
    const name = text ? `${lab} (${sr})` : lab;
    const named = await page.getByRole("button", { name, exact: true }).count(); // the computed accessible name
    const h1 = await page.getByRole("heading", { level: 1, name: "Daily news" }).count();
    ok(f.shown && (text ? f.flags.length === 1 && f.flags[0].t.startsWith(text) && f.flags[0].icon : !f.flags.length) && named === 1 && h1 === 1, `${u} closed: ribbon flag ${text ? `“${text}” (icon + word)` : "none"}, accessible name “${name}” (${named}); the h1 still in the accessibility tree (${h1})`);
  }
  // 13. v1.13: a long name stops at two lines (ellipsis) without moving the badges or ×; its words stay in its title and
  //     accessible name. Checked in the panel at 440 / 640 / 336 and on a phone in the peek and the expanded sheet.
  const LONG = "Daily tech news for the Acme leadership team: five stories with sources every weekday, and a summary of the week on Mondays";
  const nameInfo = (pg) => pg.evaluate(() => {
    const d = [...document.querySelectorAll(".oaf-dock--drawer")].find((x) => !x.hidden);
    const n = d.querySelector(".oaf-dock__name"), r = n.getBoundingClientRect();
    const b = [...d.querySelectorAll(".oaf-dock__status .oaf-badge")].filter((x) => x.getClientRects().length).map((x) => x.getBoundingClientRect());
    const x = [...d.querySelectorAll(".oaf-dock__close, .oaf-dock__expand")].find((e) => e.getClientRects().length)?.getBoundingClientRect();
    const lh = parseFloat(getComputedStyle(n).lineHeight);
    return { w: Math.round(d.getBoundingClientRect().width), lines: Math.round(r.height / lh), clamped: n.scrollHeight > n.clientHeight + 1, title: n.title, clear: b.every((q) => q.left >= r.right && q.top < r.top + lh), xTop: Math.round(x.top - d.getBoundingClientRect().top), bTop: Math.round(b[0].top - d.getBoundingClientRect().top) };
  });
  const base0 = {};
  for (const [w, hgt, q, want] of [[1440, 900, "", 440], [1440, 900, "&drawer=wide", 640], [1100, 800, "", 336]]) {
    await page.setViewportSize({ width: w, height: hgt });
    await page.goto(base + `agent-diagram.html?chrome=0&freeze=1${q}`);
    await page.waitForTimeout(150);
    base0[want] = await nameInfo(page);
    await page.goto(base + `agent-diagram.html?state=long-name&chrome=0&freeze=1${q}`);
    await page.waitForTimeout(150);
    const n = await nameInfo(page);
    const named = await page.getByRole("heading", { level: 1, name: LONG, exact: true }).count();
    ok(n.w === want && n.lines === 2 && n.clamped && n.title === LONG && named === 1, `v1.13 long name at panel ${n.w}: two lines, clamped (ellipsis); title and the h1's accessible name keep every word (${named}) ${JSON.stringify(n)}`);
    ok(n.clear && n.xTop === base0[want].xTop && n.bTop === base0[want].bTop, `v1.13 long name at panel ${n.w}: the badges stay on row 1 right of the name, and × and the badges do not move (× ${n.xTop}/${base0[want].xTop}, badge ${n.bTop}/${base0[want].bTop})`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [q, what] of [["", "peek"], ["&drawer=open", "expanded sheet"]]) {
    await m.goto(base + `agent-diagram.html?state=long-name&chrome=0&freeze=1${q}`);
    await m.waitForTimeout(200);
    const n = await nameInfo(m);
    const open = (await m.locator("#d1-panel").getAttribute("data-closed")) === null;
    const over = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    ok(open === (what !== "peek") && n.lines === 2 && n.clamped && n.title === LONG && n.clear && over <= 0, `v1.13 mobile 390 ${what}: the long name in two clamped lines beside the badge, title = full name, no overflow ${JSON.stringify(n)}`);
  }
  // each ribbon sits where the × of the container it opens is (centre lines within 1 px), both ribbons at one height;
  // the Menu ribbon is flush to the left edge, the panel's to the right edge
  const mid = (pg, sel) => pg.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length && getComputedStyle(x).visibility !== "hidden"); if (!e) return null; const r = e.getBoundingClientRect(); return { y: r.top + r.height / 2, l: r.left, r: r.right }; }, sel);
  for (const [w, hgt] of [[1440, 900], [1100, 800], [800, 900]]) {
    await page.setViewportSize({ width: w, height: hgt });
    for (const [u, id] of [["agent-diagram.html", "d1-panel"], ["agent-use.html?state=needs-you", "r1-dock"], ["agent-edit.html", "c4-panel"], ["agent-anatomy.html", "r3-panel"], ["builder.html", "c5-assistant"]]) {
      await page.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0&freeze=1");
      await page.waitForTimeout(200);
      const x = await mid(page, `#${id} .oaf-dock__close`);
      await page.locator(`#${id} .oaf-dock__close`).click();
      await page.waitForTimeout(450);
      const rb = await mid(page, `.oaf-dock__handle[aria-controls="${id}"] [data-handle-icon]`);
      const rbBox = await page.locator(`.oaf-dock__handle[aria-controls="${id}"]`).evaluate((e) => Math.round(e.getBoundingClientRect().right));
      const mn = await mid(page, ".oaf-shell-ribbon > .oaf-icon");
      const mnL = await page.locator(".oaf-shell-ribbon").evaluate((e) => Math.round(e.getBoundingClientRect().left));
      await page.locator(".oaf-shell-ribbon").click();
      await page.waitForTimeout(450);
      const nx = await mid(page, ".oaf-sidebar__close");
      await page.keyboard.press("Escape");
      ok(x && rb && Math.abs(x.y - rb.y) <= 1 && rbBox === w, `${w} ${u}: the panel's ribbon is level with its × (${rb?.y} / ${x?.y}), on the right edge`);
      ok(mn && nx && Math.abs(mn.y - nx.y) <= 1 && mnL === 0, `${w} ${u}: the Menu ribbon is level with the nav drawer's × (${mn?.y} / ${nx?.y}), on the left edge`);
      ok(mn && rb && Math.abs(mn.y - rb.y) <= 1, `${w} ${u}: both ribbons at one height (${mn?.y} / ${rb?.y})`);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await m.goto(base + "agent-diagram.html?chrome=0&freeze=1");
  await m.waitForTimeout(150);
  const mmn = await mid(m, ".oaf-shell-ribbon > .oaf-icon");
  await m.locator(".oaf-shell-ribbon").click();
  await m.waitForTimeout(450);
  const mnx = await mid(m, ".oaf-sidebar__close");
  ok(mmn && mnx && Math.abs(mmn.y - mnx.y) <= 1, `390: the Menu ribbon is level with the nav drawer's × (${mmn?.y} / ${mnx?.y})`);
  // the Menu ribbon replaces the floating button on every immersive page: one nav toggle, named by its word
  for (const u of ["agent-diagram.html", "agent-use.html?state=done", "agent-edit.html", "agent-anatomy.html", "builder.html"]) {
    await page.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0&freeze=1");
    const t = await page.evaluate(() => { const ts = [...document.querySelectorAll("[data-nav-toggle]")]; return { n: ts.length, ribbon: ts[0]?.matches(".oaf-shell-ribbon"), text: ts[0]?.textContent.trim(), float: document.querySelectorAll(".oaf-shell-float").length, vis: !!ts[0]?.getClientRects().length }; });
    const named = await page.getByRole("button", { name: "Menu", exact: true }).count();
    ok(t.n === 1 && t.ribbon && t.text === "Menu" && !t.float && t.vis && named === 1, `${u}: the nav button is the Menu ribbon (one toggle, “Menu”, accessible name “Menu”, no floating button) ${JSON.stringify(t)}`);
  }
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto(base + "agents.html?chrome=0");
  ok((await page.locator(".oaf-shell-float [data-nav-toggle]:visible").count()) === 1 && !(await page.locator(".oaf-shell-ribbon").count()), "ordinary pages below 1024 px keep the floating menu button (the ribbon is for immersive views)");
  await page.setViewportSize({ width: 1440, height: 900 });
  ok(!errs.length, "no page errors " + errs.join("; "));
} finally {
  await browser.close();
  server.kill();
}
console.log(out.join("\n"));
