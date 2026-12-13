// v1.7 motion checks (v1.9: + diagram edges: flow on hover/focus/selection, run paths drawn in order, static under reduce;
// v1.10: on load no edge moves in any state but a live run's, a state's selected mark leaves the edges still): every surface that opens animates in AND out (exit faster than enter), layout changes glide
// with a transform, nothing blocks input, and under prefers-reduced-motion nothing moves.
// Usage: node tools/check-motion.mjs   (starts and stops its own server on 127.0.0.1:8792)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { ROOT } from "./tokens-lib.mjs";

process.env.PLAYWRIGHT_BROWSERS_PATH ??= join(ROOT, "../walk/browsers");
const require = createRequire(join(ROOT, "../../oaf-ui/package.json"));
const { chromium } = require("@playwright/test");
const port = 8792;
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", ROOT], { stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ env: { ...process.env, FONTCONFIG_FILE: join(ROOT, "../walk/fonts.conf") } });
const base = `http://127.0.0.1:${port}/screens/`;
const out = [];
const ok = (c, m) => out.push(`${c ? "PASS" : "FAIL"} ${m}`);
const s = (v) => parseFloat(v) * (String(v).endsWith("ms") ? 1 : 1000); // "0.2s" -> 200

// computed animation / transition of an element (or a pseudo-element)
const anim = (page, sel, pseudo = null) =>
  page.locator(sel).first().evaluate((e, p) => {
    const c = getComputedStyle(e, p);
    return { name: c.animationName, dur: c.animationDuration, tprop: c.transitionProperty, tdur: c.transitionDuration, leaving: e.hasAttribute("data-leaving"), hidden: e.hidden };
  }, pseudo);
const tdurOf = (a, prop) => { const ps = a.tprop.split(",").map((x) => x.trim()); const ds = a.tdur.split(",").map((x) => x.trim()); const i = ps.indexOf(prop); return i < 0 ? -1 : s(ds[i % ds.length]); };
const running = (page, sel, pseudo) => page.evaluate(([q, p]) => document.getAnimations().filter((a) => a.effect?.target?.matches?.(q) && (p == null || a.effect.pseudoElement === p) && a.playState === "running").map((a) => a.id || a.animationName || a.transitionProperty || "anim"), [sel, pseudo ?? null]);

async function run(reduce) {
  const tag = reduce ? "[reduced]" : "[motion]";
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: reduce ? "reduce" : "no-preference" });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  const go = async (u) => { await page.goto(base + u + (u.includes("?") ? "&" : "?") + "chrome=0&freeze=1"); await page.evaluate(() => localStorage.clear()); await page.waitForTimeout(120); };

  // 1. menu (agent-use "Conversations"): scale + fade from the trigger; out faster; focus/aria at once
  await go("agent-use.html?state=done");
  const mb = page.locator('[aria-controls="conv-menu"]');
  await mb.click();
  let a = await anim(page, "#conv-menu");
  if (!reduce) ok(a.name === "oaf-pop" && s(a.dur) === 160, `${tag} menu opens: ${a.name} ${a.dur}`);
  else ok(s(a.dur) < 1, `${tag} menu opens instantly (${a.dur})`);
  await page.keyboard.press("Escape");
  a = await anim(page, "#conv-menu");
  const exp = await mb.getAttribute("aria-expanded");
  if (!reduce) ok(a.leaving && a.name === "oaf-pop-out" && s(a.dur) === 120 && exp === "false", `${tag} menu closes animated (${a.name} ${a.dur} < open), aria-expanded=false at once`);
  else ok(a.hidden && !a.leaving && exp === "false", `${tag} menu closes instantly`);
  await page.waitForTimeout(220);
  ok(await page.locator("#conv-menu").evaluate((e) => e.hidden && !e.hasAttribute("data-leaving")), `${tag} menu hidden after its exit`);

  // 2. right container (chat drawer): slide + fade, exit faster; diagram glides (FLIP transform); ribbon arrives
  const dr = "#r1-dock";
  await page.locator(`${dr} [data-drawer-close]:visible`).click();
  a = await anim(page, dr);
  const glideOnClose = await running(page, ".oaf-diagram-view__content");
  if (!reduce) {
    ok(tdurOf(a, "transform") === 140 && tdurOf(a, "opacity") === 140, `${tag} container closes: transform/opacity ${a.tdur}`);
    ok(glideOnClose.includes("oaf-glide"), `${tag} diagram glides to its new centre on close (${glideOnClose.join(",")})`);
    const h = await anim(page, ".oaf-dock__handle");
    ok(h.name === "oaf-ribbon-in", `${tag} the ribbon slides in (${h.name})`);
  } else {
    ok(tdurOf(a, "transform") < 1, `${tag} container closes instantly (${a.tdur})`);
    ok(!glideOnClose.length, `${tag} no glide`);
  }
  await page.waitForTimeout(260);
  await page.locator(".oaf-dock__handle").click();
  a = await anim(page, dr);
  const glideOnOpen = await running(page, ".oaf-diagram-view__content");
  if (!reduce) ok(tdurOf(a, "transform") === 200 && glideOnOpen.includes("oaf-glide"), `${tag} container opens over duration-enter (${tdurOf(a, "transform")} ms) and the diagram glides`);
  else ok(tdurOf(a, "transform") < 1 && !glideOnOpen.length, `${tag} container opens instantly, no glide`);
  // layout jank: the stage itself never transitions padding/width (only the content's transform moves)
  const st = await anim(page, ".oaf-canvas__stage");
  ok(!/padding|width|margin/.test(st.tprop) || s(st.tdur) < 1, `${tag} no layout transition on the stage (${st.tprop} ${st.tdur})`);

  // 3. container tabs (agent-edit): indicator slides, panels crossfade
  await go("agent-edit.html");
  await page.locator("#c4-tab-try").click();
  const ind = await running(page, "#c4-tab-try", "::before");
  const ghost = await page.locator(".oaf-motion-ghost > [role=tabpanel]").count();
  const pin = await anim(page, "#c4-try");
  if (!reduce) {
    ok(ind.length > 0, `${tag} tab indicator slides (WAAPI on ::before)`);
    ok(ghost === 1 && pin.name === "oaf-crossfade-in" && s(pin.dur) === 120, `${tag} tab content crossfades (old copy out, new in ${pin.dur})`);
  } else ok(!ind.length && !ghost, `${tag} tabs switch with no indicator slide and no crossfade copy`);
  await page.waitForTimeout(200);
  ok((await page.locator(".oaf-motion-ghost").count()) === 0, `${tag} exit copies are removed`);

  // 4. modal sheet (Publish): rises in, out faster, scrim fades both ways
  await page.locator('.oaf-canvas__end a[data-dialog-open="c4-publish"]').click();
  a = await anim(page, "#c4-publish");
  if (!reduce) ok(a.name === "oaf-rise-in" && s(a.dur) === 200, `${tag} sheet opens: ${a.name} ${a.dur}`);
  await page.keyboard.press("Escape");
  a = await anim(page, "#c4-publish");
  const sc = await page.locator("#c4-publish").evaluate((e) => { const x = e.previousElementSibling; return x?.matches(".oaf-scrim") ? getComputedStyle(x).animationName : "none"; });
  const back = await page.evaluate(() => document.activeElement?.dataset.dialogOpen);
  if (!reduce) ok(a.leaving && a.name === "oaf-rise-out" && s(a.dur) === 140 && sc === "oaf-fade-out" && back === "c4-publish", `${tag} sheet closes: ${a.name} ${a.dur}, scrim ${sc}, focus back at once`);
  else ok(a.hidden && back === "c4-publish", `${tag} sheet closes instantly, focus back`);
  await page.waitForTimeout(220);

  // 5. nav drawer overlay (immersive): slides in over enter, out over exit; scrim fades both ways
  await page.locator("[data-nav-toggle]").first().click();
  a = await anim(page, ".oaf-sidebar");
  let sa = await anim(page, ".oaf-app", "::after");
  if (!reduce) ok(tdurOf(a, "transform") === 200 && tdurOf(sa, "opacity") === 200, `${tag} nav drawer opens (${tdurOf(a, "transform")} ms), scrim fades in`);
  await page.keyboard.press("Escape");
  a = await anim(page, ".oaf-sidebar");
  sa = await anim(page, ".oaf-app", "::after");
  if (!reduce) ok(tdurOf(a, "transform") === 140 && tdurOf(sa, "opacity") === 140, `${tag} nav drawer closes faster (${tdurOf(a, "transform")} ms), scrim fades out`);
  else ok(tdurOf(a, "transform") < 1, `${tag} nav drawer instant`);

  // 6. docked nav rail <-> expanded: the page glides, labels fade
  await go("agents.html");
  await page.locator("[data-shell-toggle]").first().click();
  const mainA = await running(page, ".oaf-main");
  if (!reduce) ok(mainA.length > 0, `${tag} rail/expanded: the page glides (transform)`);
  else ok(!mainA.length, `${tag} rail/expanded: instant`);
  await page.evaluate(() => localStorage.clear());

  // 7. v1.8: a node opens the ONE right container (slides in, the diagram glides); a bar view swaps the content
  //    inside it (crossfade), the container itself does not move; Esc slides it out and focus returns to the node
  await go("agent-diagram.html");
  await page.locator("#d1-n-email").click();
  a = await anim(page, "#d1-panel");
  const gIn = await running(page, ".oaf-diagram-view__content");
  if (!reduce) ok(tdurOf(a, "transform") === 200 && gIn.includes("oaf-glide"), `${tag} node opens the container (${a.tdur}) and the diagram glides`);
  else ok(a.tprop === "none" && !gIn.length, `${tag} node opens the container instantly (transition ${a.tprop})`);
  await page.waitForTimeout(250);
  await page.locator('.oaf-canvas__views [data-drawer-view="d1-v-runs"]').first().click();
  a = await anim(page, "#d1-v-runs");
  if (!reduce) ok(a.name === "oaf-crossfade-in" && s(a.dur) <= 120, `${tag} Runs replaces Edit inside the container: ${a.name} ${a.dur}`);
  else ok(s(a.dur) < 1, `${tag} view swap instant (${a.dur})`);
  await page.keyboard.press("Escape");
  a = await anim(page, "#d1-panel");
  if (!reduce) ok(tdurOf(a, "transform") === 140, `${tag} Esc slides it out faster (${a.tdur})`);
  else ok(a.tprop === "none", `${tag} Esc closes instantly`);

  // 8. builder: step-history modal, last-step line rolling
  await go("builder.html");
  await page.locator(".oaf-last-step").click();
  a = await anim(page, "#c5-steps");
  if (!reduce) ok(a.name === "oaf-rise-in", `${tag} step history opens: ${a.name}`);
  await page.keyboard.press("Escape");
  a = await anim(page, "#c5-steps");
  if (!reduce) ok(a.name === "oaf-rise-out", `${tag} step history closes: ${a.name}`);
  if (!reduce) {
    await page.goto(base + "builder.html?chrome=0&demo=diagram");
    await page.evaluate(() => new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.matches?.(".oaf-motion-ghost") && n.querySelector(".oaf-last-step__ghost")) window.__rolled = getComputedStyle(n.firstElementChild).animationName; }).observe(document.body, { childList: true, subtree: true }));
    const roll = await page.waitForFunction(() => window.__rolled, null, { timeout: 6000 }).then((h) => h.jsonValue(), () => false);
    const nin = await page.evaluate(() => [...document.querySelectorAll(".oaf-last-step__text > :not(.oaf-sr-only):not(.oaf-motion-ghost):not([hidden])")].map((e) => getComputedStyle(e).animationName)[0]);
    ok(roll === "oaf-swap-out" && nin === "oaf-swap-in", `${tag} last-step line rolls: old step out (copy ${roll}), new step ${nin}`);
  }

  // 9. select list (agent-edit model): opens like a menu where the browser supports base-select
  await go("agent-edit.html");
  const sel = await page.locator("select.oaf-select").first().evaluate((e) => ({ sup: CSS.supports("appearance", "base-select"), app: getComputedStyle(e).appearance, t: getComputedStyle(e, "::picker(select)").transitionProperty }));
  if (!reduce) ok(!sel.sup || (sel.app === "base-select" && /opacity/.test(sel.t)), `${tag} select list animates (base-select ${sel.sup}, picker transition: ${sel.t})`);

  // 10. v1.9 diagram edges: hover / focus / selection flow, a run draws its path in order, failed never moves, idle never
  // moves, the flow pauses in a hidden tab; reduced motion: static highlighted 2 px stroke + arrowheads, nothing moves
  const edgeAnims = () => page.evaluate(() => {
    const vis = (g) => g.getClientRects().length;
    const by = {};
    for (const g of document.querySelectorAll(".oaf-diagram__edge")) {
      if (!vis(g)) continue;
      const k = g.dataset.edge || "idle";
      const an = g.getAnimations({ subtree: true }).filter((a) => a.playState === "running" || a.playState === "paused");
      (by[k] ??= { n: 0, anims: new Set(), states: new Set(), width: getComputedStyle(g.firstElementChild).strokeWidth, heads: 0 });
      by[k].n++;
      if (g.querySelector(".oaf-diagram__edge-head")?.getAttribute("d")) by[k].heads++;
      for (const a of an) { by[k].anims.add(a.animationName); by[k].states.add(a.playState); }
    }
    for (const k in by) { by[k].anims = [...by[k].anims].join(","); by[k].states = [...by[k].states].join(","); }
    return by;
  });
  await go("agent-diagram.html");
  let ea = await edgeAnims();
  ok(ea.idle && !ea.idle.anims && ea.idle.heads === ea.idle.n, `${tag} idle edges are static, each with its arrowhead (${ea.idle?.n} edges)`);
  await page.hover("#d1-n-search");
  await page.waitForTimeout(100);
  ea = await edgeAnims();
  const flowDur = await page.locator('.oaf-diagram__edge[data-edge="active"] .oaf-diagram__edge-flow').first().evaluate((e) => getComputedStyle(e).animationDuration);
  if (!reduce) ok(ea.active?.anims === "oaf-edge-flow" && s(flowDur) === 900 && ea.dim?.n > 0 && !ea.dim.anims, `${tag} hover: the node's ${ea.active?.n} edges flow (oaf-edge-flow ${flowDur}), the others dim and still`);
  else ok(ea.active?.n > 0 && !ea.active.anims && ea.active.width === "2px" && ea.active.heads === ea.active.n, `${tag} hover: the node's edges highlighted as a static 2 px stroke with arrowheads, no flow`);
  await page.mouse.move(5, 890);
  await page.waitForTimeout(80);
  ea = await edgeAnims();
  ok(!ea.active && !ea.dim, `${tag} pointer leaves: every edge back to idle`);
  await page.focus("#d1-n-agent");
  ea = await edgeAnims();
  ok(ea.active?.n >= 5 && (reduce ? !ea.active.anims : ea.active.anims === "oaf-edge-flow"), `${tag} keyboard focus on a node highlights its edges too (${ea.active?.n})`);
  await page.locator("#d1-n-search").click();
  await page.mouse.move(5, 890);
  await page.focus("#c4-t-search");
  ea = await edgeAnims();
  ok(ea.active?.n === 1 && (reduce ? !ea.active.anims : ea.active.anims === "oaf-edge-flow"), `${tag} the node the user chose (Edit open on its field) keeps its one edge (agent → it, v1.10) highlighted (${ea.active?.n})`);
  if (!reduce) {
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => true }); document.dispatchEvent(new Event("visibilitychange")); });
    ea = await edgeAnims();
    ok(ea.active?.states === "paused", `${tag} tab hidden: the flow pauses (${ea.active?.states})`);
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => false }); document.dispatchEvent(new Event("visibilitychange")); });
    ea = await edgeAnims();
    ok(ea.active?.states === "running", `${tag} tab visible again: the flow runs`);
  }
  // a run drawn from Runs: its edges draw themselves in step order; the failed one never moves
  await go("agent-diagram.html");
  await page.locator('.oaf-canvas__views [data-drawer-view="d1-v-runs"]:visible').first().click();
  await page.locator('#d1-v-runs [data-set-state="run-trace"]').first().click();
  await page.waitForTimeout(30);
  const draw = await page.evaluate(() => [...document.querySelectorAll(".oaf-diagram__edge")].filter((g) => g.getClientRects().length && (g.dataset.edge === "run" || g.dataset.edge === "failed")).map((g) => ({ k: g.dataset.key, e: g.dataset.edge, draw: g.hasAttribute("data-draw"), delay: getComputedStyle(g.firstElementChild).animationDelay, name: getComputedStyle(g.firstElementChild).animationName, n: g.getAnimations({ subtree: true }).length })));
  const order = ["sched>agent", "agent>know", "agent>search"];
  const runs = order.map((k) => draw.find((d) => d.k === k));
  const failed = draw.find((d) => d.k === "agent>email");
  if (!reduce) ok(runs.every((r) => r?.draw && r.name === "oaf-edge-draw") && runs.every((r, i) => i === 0 || s(r.delay) > s(runs[i - 1].delay)) && failed?.e === "failed" && !failed.draw && failed.n === 0, `${tag} run-trace from Runs: the path draws itself in step order (${runs.map((r) => `${r?.k} +${r?.delay}`).join(", ")}), the failed edge is red and never moves`);
  else ok(runs.every((r) => r && !r.draw && r.n === 0) && failed?.e === "failed" && failed.n === 0, `${tag} run-trace from Runs: the path appears at once, nothing draws or flows`);
  await page.waitForTimeout(1200);
  ea = await edgeAnims();
  ok(ea.run?.n === 3 && !ea.run.anims && ea.run.width === "2px" && ea.failed?.n === 1 && !ea.failed.anims, `${tag} after the replay: the path stays highlighted and still (2 px), the failed edge still`);
  // a live run (Use, ?demo): the edge the run is on flows, earlier ones are still
  await go("agent-use.html?state=working");
  ea = await edgeAnims();
  ok(ea.live?.n === 1 && (reduce ? !ea.live.anims : ea.live.anims === "oaf-edge-flow") && ea.run?.n === 2 && !ea.run.anims, `${tag} Use, working: the edge the run is on ${reduce ? "is a static highlight" : "flows"}, taken ones are still`);
  await page.goto(base + "agent-use.html?chrome=0&demo=timeline");
  await page.waitForTimeout(150);
  const seen = await page.evaluate(() => new Promise((res) => {
    const got = new Set();
    const t = setInterval(() => { for (const g of document.querySelectorAll(".oaf-diagram__edge[data-draw]")) if (g.getClientRects().length) got.add(g.dataset.key); }, 40);
    setTimeout(() => { clearInterval(t); res([...got]); }, 5000);
  }));
  if (!reduce) ok(seen.includes("conv>agent") || seen.includes("agent>know") || seen.includes("agent>search"), `${tag} Use live demo: edges draw in as the run reaches them (${seen.join(" ")})`);
  else ok(!seen.length, `${tag} Use live demo: no edge draws in`);
  // v1.10: only a person or a run animates a line. On load, in every state of every diagram screen, no edge moves except
  // the edge a run is on now ("*" in the state's flow spec); a state's own selected mark (agent-edit's Instructions,
  // node-selected's email.send) keeps its look and leaves its edges static until someone points, focuses or clicks
  const screens = ["agent-diagram.html", "agent-edit.html", "agent-use.html", "agent-anatomy.html", "builder.html", "components.html"];
  let loads = 0;
  const moving = [];
  for (const f of screens) {
    await page.goto(base + f + "?chrome=0");
    const states = await page.evaluate(() => (document.querySelector('meta[name="oaf-states"]')?.content ?? "").split(/\s+/).filter(Boolean));
    for (const st of states.length ? states : [""]) {
      await page.goto(base + f + (st ? `?state=${st}&` : "?") + "chrome=0");
      await page.mouse.move(1, 1);
      await page.waitForTimeout(150);
      loads++;
      const r = await page.evaluate(() => {
        const live = new Set();
        const bad = [];
        for (const g of document.querySelectorAll(".oaf-diagram__edge")) {
          if (!g.getClientRects().length) continue;
          const an = g.getAnimations({ subtree: true }).filter((a) => a.playState === "running");
          if (!an.length) continue;
          if (g.dataset.edge === "live" && an.every((a) => a.animationName === "oaf-edge-flow")) live.add(g.dataset.key);
          else bad.push(`${g.dataset.key}:${g.dataset.edge ?? "idle"}:${[...new Set(an.map((a) => a.animationName))].join("+")}`);
        }
        return { live: [...live], bad };
      });
      if (r.bad.length) moving.push(`${f}?state=${st} ${r.bad.slice(0, 3).join(" ")}`);
    }
  }
  ok(!moving.length, `${tag} on load (${loads} screen states): no edge moves except the one a run is on now ${moving.slice(0, 4).join(" | ")}`);
  await go("agent-edit.html");
  ea = await edgeAnims();
  ok(!ea.active && !ea.dim && (await page.locator('.oaf-diagram [data-status="selected"]:visible').count()) === 1, `${tag} agent-edit default: Instructions shows the selected look, every edge idle and still`);
  await go("agent-diagram.html?state=node-selected");
  ea = await edgeAnims();
  const markedStill = !ea.active && !Object.values(ea).some((x) => x.anims);
  await page.locator("#d1-n-email").click();
  await page.mouse.move(5, 890);
  await page.waitForTimeout(100);
  ea = await edgeAnims();
  ok(markedStill && ea.active?.n === 1 && (reduce ? !ea.active.anims : ea.active.anims === "oaf-edge-flow"), `${tag} node-selected: email.send marked by the state, edges still; once clicked its edge ${reduce ? "highlights (static)" : "flows"}`);
  // the builder's test run
  await go("builder.html?state=diagram-testing");
  ea = await edgeAnims();
  ok(ea.live?.n === 1 && (reduce ? !ea.live.anims : ea.live.anims === "oaf-edge-flow"), `${tag} builder test run: the edge it is on ${reduce ? "highlighted, static" : "flows"}`);

  ok(!errs.length, `${tag} no page errors ${errs.join("; ")}`);
  await ctx.close();
}

try {
  await run(false);
  await run(true);
} finally {
  await browser.close();
  server.kill();
}
console.log(out.join("\n"));
const fails = out.filter((l) => l.startsWith("FAIL")).length;
console.log(`\n${out.length - fails} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
