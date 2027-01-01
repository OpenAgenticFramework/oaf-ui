// Generates the workflow screens (proposal v1.15 §4.8, decisions 21–27): node tools/workflow-page/screens.mjs
//   workflow.html           W1 the workflow page: canvas + ONE right panel Run · Edit · Runs · Versions (page states)
//   workflow-run.html       W2 the Run tab: Published vN | Draft, the trigger's form, a run card streaming its steps
//   workflow-edit.html      W3 the Edit tab: a step, an edge's mapping, tests, triggers, settings, memory, Add step
//   workflow-runs.html      W4 the Runs tab (and a run drawn on the canvas)
//   workflow-versions.html  W5 the Versions tab
//   workflow-builder.html   W6 build with the assistant: Assistant · Edit · Steps · History on the same canvas
// It reuses the agent page's pieces (tools/agent-page/lib.mjs: the shell, the panel and its head, ribbons, flags), so
// the two pages stay one component. Every file is built from the same parts; a block whose states a file does not
// have is left out (W / V below), so each file only carries its own states.
import { writeFileSync } from "node:fs";
import { ROOT, ctx, vis, ic, badge, rs, step, note, statusAttrs, shell, head, foot, flag, stage, LIST_SWITCH, panel, UNPUBLISHED } from "../agent-page/lib.mjs";
import { WF, WF_DESC, COLUMNS, EDGES, STEPS, ORDER, ABOUT, STEP_KINDS, RUNS, VERSIONS, TESTS, MEMORY } from "./data.mjs";

// ---- states: keep only the states this file has
const words = (st) => (st ?? "").split(/\s+/).filter(Boolean);
const inFile = (st) => !st || words(st).some((s) => s.startsWith("-") || ctx.all.includes(s));
// V: data-states (+ hidden) limited to the file's states; a list of absent negatives means "always"
const V = (st) => {
  if (!st || st === true) return "";
  const keep = words(st).filter((s) => ctx.all.includes(s.replace(/^-/, "")));
  if (keep.length) return vis(keep.join(" "));
  return words(st).some((s) => s.startsWith("-")) ? "" : " hidden";
};
// W: the block only when the file has one of its (positive) states
const W = (st, html) => (st === true || inFile(st) ? html : "");
const dedupeHidden = (html) => html.replace(/<[a-z][^<>]*>/g, (tag) => { let n = 0; return tag.replace(/\shidden(?=[\s>])/g, (m) => (n++ ? "" : m)); });
const out = (name, html) => writeFileSync(`${ROOT}/screens/${name}`, dedupeHidden(html));
const q = (s) => `“${s}”`;

// ---- the shell: the workflow pages are under Workflows in the nav (the shell has no Workflows entry yet: added here)
const wfShell = () =>
  shell()
    .replace(' aria-current="page"><span class="oaf-icon oaf-icon--md" data-icon="agent"', '><span class="oaf-icon oaf-icon--md" data-icon="agent"')
    .replace(
      /(<a class="oaf-nav__item" href="agents.html">[\s\S]*?<\/a>)/,
      `$1\n        <a class="oaf-nav__item" href="workflow.html" aria-current="page"><span class="oaf-icon oaf-icon--md" data-icon="workflow" aria-hidden="true"></span><span class="oaf-nav__text">Workflows</span></a>`,
    );

// =====================================================================================================================
// The Add step menu (decision 22): a searchable, grouped menu from the canvas toolbar ("Add step") and from the "+" on
// a step's open output. Not a column on the page. The search field sits in the menu's head; the kinds are a menu.
function addMenu(id, { open = false, only = null, where = "", cls = "", after = false } = {}) {
  // after a step: no triggers (a trigger only starts a run)
  const groups = STEP_KINDS.filter(([g]) => (!only || only.includes(g)) && !(after && g === "Triggers"));
  return `
              <div class="oaf-menu w-addmenu${cls}" id="${id}"${open ? "" : " hidden"}>
                <div class="oaf-menu__head">
                  <label class="oaf-sr-only" for="${id}-q">Search steps</label>
                  <input class="oaf-input" type="search" id="${id}-q" placeholder="${only ? "Search triggers" : "Search 33 kinds of step"}" autocomplete="off">
                  <p class="oaf-text-caption oaf-muted">${where || "It goes after the step you selected, or at the end, and opens in Edit."}</p>
                </div>
                <div role="menu" aria-label="${only ? "Triggers" : "Kinds of step"}">${groups.map(([g, items], i) => `${i ? `
                  <hr class="oaf-menu__sep">` : ""}
                  <div role="group" aria-label="${g}">
                    <p class="oaf-menu__head oaf-text-caption oaf-muted" aria-hidden="true">${g}</p>${items.map(([icon, label, hint]) => `
                    <button class="oaf-menu__item" role="menuitem" type="button">${ic(icon)}${label}${hint ? `<span class="oaf-menu__hint">${hint}</span>` : ""}</button>`).join("")}
                  </div>`).join("")}
                </div>
              </div>`;
}
const ADD_STEP = (P, { openState = null, locked = null } = {}) => `
            <span class="oaf-menu-anchor"${V(locked ? `-${locked}` : "")}>
              <button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="${P}-add"${openState ? V(`-${openState}`) : ""}>${ic("plus")}Add step</button>${openState ? `
              <button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="true" aria-controls="${P}-add-open"${V(openState)}>${ic("plus")}Add step</button>` : ""}${addMenu(`${P}-add`, { cls: " oaf-menu--up" })}${openState ? `<div${V(openState)}>${addMenu(`${P}-add-open`, { open: true, cls: " oaf-menu--up" })}</div>` : ""}
            </span>${locked ? `
            <span${V(locked)}><button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button" aria-disabled="true" aria-describedby="${P}-add-why">${ic("plus")}Add step</button><span class="oaf-sr-only" id="${P}-add-why">Luis Romero is editing ${WF}.</span></span>` : ""}`;

// =====================================================================================================================
// The canvas: the workflow graph (the agent diagram's nodes and edges, one column per step depth) and its outline
// opt: { marks: { key: { status, meta, notes } }, show: { key: states }, plus: { key: { states, open } }, noPlus: states
//        (the "No" output open, with its "+"), flow: { states: spec }, href(key), label, mapping (states: the "3 fields"
//        link into the edge view) }
function canvas(P, opt) {
  const href = opt.href ?? ((k) => `#${P}-step-${k}-title`);
  const mk = (k) => opt.marks?.[k] ?? {};
  const meta = (k) => [...(STEPS[k].approval ? [badge(null, "hand", "Needs approval", null, true)] : []), ...(mk(k).meta ?? [])].join("");
  const notes = (k) => (mk(k).notes ?? []).join("");
  const plusBtn = (k, label, { states, open, inline = false }) => {
    const id = `${P}-after-${k}${inline ? "-no" : ""}`;
    const btn = (o, st) => `<button class="oaf-btn oaf-btn--secondary oaf-btn--icon oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="${o}" aria-controls="${id}${o ? "-open" : ""}" aria-label="Add a step after ${label}"${st}>${ic("plus")}</button>`;
    return `<span class="oaf-menu-anchor ${inline ? "w-plus-inline" : "w-plus"}"${V(states)}>${open ? `${btn(false, V(`-${open}`))}${btn(true, V(open))}` : btn(false, "")}${addMenu(id, { after: true, where: `After ${label}. It opens in Edit.` })}${open ? `<div${V(open)}>${addMenu(`${id}-open`, { open: true, after: true, where: `After ${label}. It opens in Edit.` })}</div>` : ""}</span>`;
  };
  const outs = (k) => {
    const s = STEPS[k];
    if (!s.outs) return "";
    return `
                <span class="w-outs">${s.outs.map(([lab, to]) => {
                  const line = `<span class="oaf-diagram__note w-out"><span class="w-out__label">${lab}</span><span>→ ${STEPS[to].name}</span></span>`;
                  if (lab === "No" && opt.noPlus) return `<span${V(`-${opt.noPlus}`)}>${line}</span><span class="oaf-diagram__note w-out"${V(opt.noPlus)}><span class="w-out__label">${lab}</span><span>Not connected</span>${plusBtn(k, q(`No`) + ` of ${s.name}`, { states: opt.noPlus, inline: true })}</span>`;
                  return line;
                }).join("")}
                </span>`;
  };
  const node = (k) => {
    const s = STEPS[k];
    const acc = s.account ? `<span class="oaf-diagram__account">${ic("connections")}<span><span class="oaf-sr-only">Account: </span>${s.account}</span></span>` : "";
    const map = opt.mapping && k === "send" ? `<a class="oaf-link oaf-text-caption w-map" href="#${P}-edge-title"${V(opt.mapping === true ? "" : opt.mapping)}>Gets 3 fields from ${q("3 or more stories?")}</a>` : "";
    const plus = opt.plus?.[k] ? plusBtn(k, s.name, opt.plus[k]) : "";
    return `
          <li class="oaf-diagram__slot" data-node="${k}"${V(opt.show?.[k])}>
            <div class="oaf-diagram__node"${statusAttrs(mk(k).status)}>
              <span class="oaf-diagram__icon">${ic(s.icon)}</span>
              <span class="oaf-diagram__body">
                <a class="oaf-diagram__open" href="${href(k)}" id="${P}-n-${k}">${s.name}</a>
                <span class="oaf-diagram__kind">${s.kind}</span>${acc}
                <span class="oaf-diagram__meta">${meta(k)}</span>${notes(k)}${outs(k)}${map}
              </span>${plus}
            </div>
          </li>`;
  };
  const flow = opt.flow ? Object.entries(opt.flow).map(([k, v]) => [words(k).filter((s) => ctx.all.includes(s)), v]).filter(([k]) => k.length) : [];
  const flowAttr = flow.length ? ` data-flow-by-state="${flow.map(([k, v]) => `${k.join("|")}:${v}`).join(" ")}"` : "";
  const graph = `<section class="oaf-diagram w-graph" aria-label="${opt.label}" data-graph="${EDGES.join(",")}"${flowAttr}>
    <p class="oaf-sr-only">Read it left to right: a trigger starts a run, then each step in order. Each step opens its settings${opt.viewer ? "" : " in the Edit tab"}.</p>
    <ol class="oaf-diagram__stages">${COLUMNS.map((c, i) => `
      <li class="oaf-diagram__stage" aria-labelledby="${P}-st-${c.key}">
        <h3 class="oaf-diagram__stage-title" id="${P}-st-${c.key}">${i ? `<span class="oaf-sr-only">${c.title}</span><span aria-hidden="true">&nbsp;</span>` : `${c.title} <span class="oaf-diagram__stage-count">2</span>`}</h3>
        <ol class="oaf-diagram__nodes">${c.nodes.map(node).join("")}
        </ol>
      </li>`).join("")}
    </ol>
  </section>`;
  // the outline: the same steps as a list, in order, each saying what comes next
  const next = (k) => {
    const s = STEPS[k];
    if (s.outs) return s.outs.map(([lab, to]) => (lab === "No" && opt.noPlus ? `<span${V(`-${opt.noPlus}`)}>If no: ${STEPS[to].name}</span><span${V(opt.noPlus)}>If no: not connected</span>` : `If ${lab.toLowerCase()}: ${STEPS[to].name}`)).join(" · ");
    const e = EDGES.find((x) => x.startsWith(`${k}>`));
    return e ? `Then: ${STEPS[e.split(">")[1]].name}` : "Ends the run";
  };
  const row = (k) => `
            <li class="oaf-list__row"${statusAttrs(mk(k).status)}${V(opt.show?.[k])}>
              <span class="oaf-diagram__icon">${ic(STEPS[k].icon)}</span>
              <div class="oaf-list__main">
                <a class="oaf-list__title" href="${href(k)}">${STEPS[k].name}</a>
                <p class="oaf-list__meta">${STEPS[k].kind}${STEPS[k].account ? ` · <span class="oaf-sr-only">Account: </span>${STEPS[k].account}` : ""}</p>
                <p class="oaf-text-caption oaf-muted">${next(k)}</p>${notes(k)}
              </div>
              <div class="oaf-list__side oaf-diagram__meta">${meta(k)}</div>
            </li>`;
  const outline = `<div class="oaf-diagram-outline">
        <p class="oaf-diagram-outline__flow">A trigger starts each run; the steps follow in this order.</p>
        <section class="oaf-diagram-outline__stage" aria-labelledby="${P}-ol-triggers">
          <h3 class="oaf-diagram-outline__title oaf-h3" id="${P}-ol-triggers">1. Triggers <span class="oaf-diagram__stage-count oaf-muted oaf-text-caption">2</span></h3>
          <ul class="oaf-list">${["sched", "form"].map(row).join("")}
          </ul>
        </section>
        <section class="oaf-diagram-outline__stage" aria-labelledby="${P}-ol-steps">
          <h3 class="oaf-diagram-outline__title oaf-h3" id="${P}-ol-steps">2. Steps</h3>
          <ul class="oaf-list">${["news", "check", "send", "notify"].map(row).join("")}
          </ul>
        </section>
      </div>`;
  return { graph, outline };
}

// the empty draft (decision 21: the empty canvas calls for a trigger, never a blank box with a red line)
const EMPTY_CANVAS = (P, st) => `
              <div class="oaf-empty w-empty"${V(st)}>
                ${ic("trigger", true)}
                <h3 class="oaf-h3">Start with a trigger</h3>
                <p class="oaf-empty__text">A trigger starts each run: a schedule, a form people fill in, a webhook or another workflow. The steps come after it.</p>
                <span class="oaf-menu-anchor">
                  <button class="oaf-btn oaf-btn--primary" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="${P}-first">${ic("plus")}Add a trigger</button>${addMenu(`${P}-first`, { only: ["Triggers"], where: "The first step of every run.", cls: " oaf-menu--start" })}
                </span>
              </div>`;

// =====================================================================================================================
// The panel head (lib identity): name (h1, ≤ 2 lines), status and version badges, ⋯; row 2 only with a draft: the
// save state (or who holds the lock) and Publish (or Take over)
function WF_MENU(id, { draft = null, paused = null } = {}) {
  return `
          <span class="oaf-menu-anchor">
            <button class="oaf-btn oaf-btn--ghost oaf-btn--icon" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="${id}" aria-label="More actions for ${WF}">${ic("more")}</button>
            <div class="oaf-menu" id="${id}" role="menu" aria-label="More actions for ${WF}" hidden>
              <a class="oaf-menu__item" role="menuitem" href="workflow-builder.html">${ic("assistant")}Change with the assistant</a>
              <button class="oaf-menu__item" role="menuitem" type="button">${ic("file-text")}Export</button>
              <button class="oaf-menu__item" role="menuitem" type="button">${ic("copy")}Copy</button>
              <button class="oaf-menu__item" role="menuitem" type="button"${V(`${draft ? `-${draft}` : ""} ${paused ? `-${paused}` : ""}`.trim())}>${ic("stop")}Pause triggers<span class="oaf-menu__hint">Stays published</span></button>${paused ? `
              <button class="oaf-menu__item" role="menuitem" type="button"${V(paused)}>${ic("play")}Start triggers</button>` : ""}
              <button class="oaf-menu__item" role="menuitem" type="button"${V(draft ? `-${draft}` : "")}>${ic("ban")}Unpublish</button>
              <hr class="oaf-menu__sep">
              <button class="oaf-menu__item oaf-menu__item--danger" role="menuitem" type="button">${ic("trash")}Delete</button>
            </div>
          </span>`;
}
// h: { pub, draft, unpub, paused, needs, saved: { states: text }, publish, lock } (true = always, string = those states)
function identityOf(P, h) {
  const badges = [
    h.pub && `<span class="oaf-badge" data-tone="success"${V(h.pub)}>${ic("dot")}Published v3</span>`,
    h.v1 && `<span class="oaf-badge" data-tone="success"${V(h.v1)}>${ic("dot")}Published v1</span>`,
    h.draft && `<span class="oaf-badge"${V(h.draft)}>${ic("dot-empty")}Draft</span>`,
    h.unpub && UNPUBLISHED(h.unpub === true ? null : h.unpub).replace(/ data-states="[^"]*"/, "").replace(/ hidden/, "").replace(">", `${V(h.unpub)}>`),
    h.paused && `<span class="oaf-badge" data-tone="warning" title="Triggers paused"${V(h.paused)}>${ic("stop")}Paused<span class="oaf-sr-only"> triggers</span></span>`,
    h.needs && `<span class="oaf-badge oaf-dock__peek-flag" data-tone="warning"${V(h.needs)}>${ic("hand")}Needs you</span>`,
  ].filter(Boolean).join("\n            ");
  const saved = Object.entries(h.saved ?? {}).map(([st, t]) => t === "busy"
    ? `\n                    <span class="oaf-inline-status" data-tone="busy"${V(st)}>${ic("loader")}Saving…</span>`
    : `\n                    <span class="oaf-inline-status" data-tone="success"${V(st)}>${ic("check")}${t}</span>`).join("");
  const lock = h.lock ? `\n                    <span class="oaf-inline-status"${V(h.lock)}>${ic("lock")}Luis Romero is editing</span>` : "";
  const save = saved || lock ? `
                  <span role="status">${saved}${lock}
                  </span>` : "";
  const publish = [
    h.publish && `
                  <button class="oaf-btn oaf-btn--primary" type="button"${V(h.publish)}>${ic("external")}Publish</button>`,
    h.lock && `
                  <button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button"${V(h.lock)} aria-describedby="${P}-take-why">Take over</button><span class="oaf-sr-only" id="${P}-take-why">Luis Romero has been editing since 10:12 AM. Taking over keeps his saved changes in the draft.</span>`,
  ].filter(Boolean).join("");
  return { name: WF, badges, save, publish, more: WF_MENU(`${P}-menu`, { draft: h.draftMenu, paused: h.paused === true ? null : h.paused }) };
}

// =====================================================================================================================
// RUN tab (decision 21): the workflow's "Chat". The entry trigger's form with the same target selector as Chat
// (Published v3 | Draft), runs as cards streaming their steps (the canvas marks the path), the approval answered here.
// r: { first (states: never published: Draft only), draftPick (states that pick Draft), paused, cards (states), needs }
const RUN_TAB = { key: "run", label: "Run", icon: "play", shortcut: "U" };
function runForm(P, t, { first = null } = {}) {
  const id = `${P}-${t}`;
  const draft = t === "draft";
  return `
                  <div class="oaf-composer-dock">${t === "published" ? APPROVAL(P) : ""}
${t === "published" ? W("working needs-you done failed", `
                    <form class="oaf-composer w-runform" aria-label="Run ${WF} again"${V("working needs-you done failed")}>
                      <p class="w-runform__summary oaf-text-caption"><span class="oaf-muted">Next run:</span> Form · week of Dec 7 · team@acme.com</p>
                      <div class="oaf-composer__bar">
                        <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button" aria-expanded="false">${ic("pencil")}Change input</button>
                        <span class="oaf-composer__context">To: Published v3</span>
                        <button class="oaf-btn oaf-btn--sm oaf-composer__send" type="submit">${ic("play")}Run</button>
                      </div>
                    </form>`) : ""}
                    <form class="oaf-composer w-runform"${draft ? ' data-target="draft"' : ""} aria-label="Run ${WF}${draft ? ", the draft" : ""}"${first ? V(`-${first}`) : t === "published" ? V("-working -needs-you -done -failed") : ""}>
                      <div class="w-runform__fields">
                        <div class="oaf-field w-runform__wide">
                          <label class="oaf-label" for="${id}-start">Start as</label>
                          <span class="oaf-select-wrap"><select class="oaf-select" id="${id}-start"><option selected>Form · ${STEPS.form.name}</option><option>Schedule · once now, with its defaults</option></select></span>
                        </div>
                        <div class="oaf-field">
                          <label class="oaf-label" for="${id}-week">Week of <span class="oaf-label__req">(required)</span></label>
                          <input class="oaf-input" id="${id}-week" value="Dec 7, 2026" required>
                        </div>
                        <div class="oaf-field">
                          <label class="oaf-label" for="${id}-to">Send to</label>
                          <span class="oaf-select-wrap"><select class="oaf-select" id="${id}-to"><option selected>team@acme.com (14)</option><option>Only me</option></select></span>
                        </div>
                        <div class="oaf-field w-runform__wide">
                          <label class="oaf-label" for="${id}-focus">Focus <span class="oaf-label__opt">(optional)</span></label>
                          <input class="oaf-input" id="${id}-focus" placeholder="E.g. AI and chips">
                        </div>
                      </div>
                      <div class="oaf-composer__bar">
                        <span class="oaf-composer__context">To: ${draft ? "Draft" : "Published v3"}</span>
                        <span class="oaf-composer__hint"><kbd class="oaf-kbd">⌘⏎</kbd></span>
                        <button class="oaf-btn oaf-btn--sm oaf-composer__send" type="submit" aria-keyshortcuts="Meta+Enter Control+Enter">${ic("play")}Run</button>
                      </div>
                    </form>${first ? `
                    <p class="oaf-disabled-reason"${V(first.split(" ")[0])}>${ic("trigger")}<span>Add a trigger on the canvas first: every run starts from one.</span></p>` : ""}
                  </div>`;
}
function APPROVAL(P) {
  return W("needs-you", `
                    <section class="oaf-approval-dock" aria-labelledby="${P}-ap-title"${V("needs-you")} data-announce="The run needs you: approve or reject the email">
                      <div class="oaf-approval-dock__head">
                        <span class="oaf-run-status" data-status="waiting">${ic("hand")}Needs you</span>
                        <span class="oaf-elapsed oaf-text-caption" data-elapsed="24">24 s</span>
                      </div>
                      <h3 class="oaf-approval-dock__title oaf-text-ui" id="${P}-ap-title">Email “Tech this week” to team@acme.com?</h3>
                      <p class="oaf-approval-dock__effect">External effect: a real email will reach 14 people.</p>
                      <details class="oaf-approval-dock__details">
                        <summary>${ic("chevron-right")}See the email and add a comment</summary>
                        <div class="oaf-approval-dock__body">
                          <p class="oaf-muted">Subject: “Tech this week · December 7”. Body: the 5 stories Daily news found, each with its source. From Acme mail to team@acme.com (14 people).</p>
                          <div class="oaf-field">
                            <label class="oaf-label" for="${P}-ap-c">Comment <span class="oaf-label__opt">(optional)</span></label>
                            <input class="oaf-input" id="${P}-ap-c" placeholder="E.g. fine, send it">
                          </div>
                        </div>
                      </details>
                      <div class="oaf-approval-dock__actions">
                        <button class="oaf-btn oaf-btn--primary" type="button" id="${P}-ap-approve">${ic("check")}Approve and send</button>
                        <button class="oaf-btn oaf-btn--secondary" type="button">Reject</button>
                      </div>
                    </section>`);
}
const ACT = (state, icon, label) => `
                        <li class="oaf-activity__item"${state ? ` data-state="${state}"` : ""}>${ic(icon)}<span class="oaf-activity__label">${label}</span></li>`;
function runCards(P) {
  const input = (st) => `
                    <p class="oaf-msg-user"${V(st)}>Week of Dec 7 · Send to team@acme.com</p>
                    <span class="oaf-msg-user__meta"${V(st)}><span class="oaf-sr-only">Started by </span>You · form · <time datetime="2026-12-12T10:41">10:41 AM</time></span>`;
  const head = (status, icon, text, elapsed, actions, ann) => `
                      <div class="oaf-run-card__header">
                        <span class="oaf-run-status" data-status="${status}"${ann ? ` data-announce="${ann}"` : ""}>${ic(icon)}${text}</span>
                        ${elapsed}
                        <div class="oaf-run-card__actions">${actions}</div>
                      </div>`;
  const VIEW = `<a class="oaf-btn oaf-btn--ghost oaf-btn--sm" href="workflow-runs.html?state=run">View run</a>`;
  const ORIGIN = ACT("done", "check", "Started from the form");
  const NEWS_DONE = ACT("done", "check", "Summarize the week · 5 stories · 16 s");
  const CHECK_DONE = ACT("done", "check", "3 or more stories? · Yes");
  return W("working needs-you done failed", `${input("working needs-you done failed")}${W("working", `
                    <article class="oaf-run-card" data-status="running" aria-label="Run of ${WF}, working"${V("working")}>${head("running", "loader", "Working", `<span class="oaf-elapsed oaf-text-caption" data-elapsed="9">9 s</span>`, `${VIEW}<button class="oaf-btn oaf-btn--danger-quiet oaf-btn--sm" type="button">${ic("stop")}Stop</button>`, "Working")}
                      <ol class="oaf-activity oaf-activity--inline" aria-label="Steps">${ORIGIN}${ACT("current", "loader", "Summarize the week · Daily news is working…")}${ACT("pending", "dot-empty", "3 or more stories?")}
                      </ol>
                    </article>`)}${W("needs-you", `
                    <article class="oaf-run-card" data-status="waiting" aria-label="Run of ${WF}, needs you"${V("needs-you")}>${head("waiting", "hand", "Needs you", `<span class="oaf-run-card__text oaf-text-caption">Email the newsletter · answer below</span>`, VIEW)}
                      <ol class="oaf-activity oaf-activity--inline" aria-label="Steps">${ORIGIN}${NEWS_DONE}${CHECK_DONE}${ACT("", "hand", "Email the newsletter · waits for your approval")}
                      </ol>
                    </article>`)}${W("done", `
                    <article class="oaf-run-card" data-status="succeeded" aria-label="Run of ${WF}, done"${V("done")}>${head("succeeded", "circle-check", "Done", `<span class="oaf-elapsed oaf-text-caption">2 min 12 s</span>`, `<a class="oaf-btn oaf-btn--ghost oaf-btn--sm" href="workflow-runs.html?state=run">Details</a>`, "Run done: the newsletter was sent")}
                      <ol class="oaf-activity oaf-activity--inline" aria-label="Steps">${ORIGIN}${NEWS_DONE}${CHECK_DONE}${ACT("done", "check", "Email the newsletter · sent to 14 people · approved by you")}
                      </ol>
                      <p class="oaf-run-card__text">Sent “Tech this week · December 7” to team@acme.com. 1 min 50 s of the time was waiting for your approval.</p>
                      <div class="oaf-run-card__footer">
                        <span class="oaf-num">2 min 12 s · 2,480 tokens</span>
                        <span class="oaf-push oaf-cluster" data-gap="xs">
                          <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button">${ic("checks")}Save as test</button>
                          <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button" aria-label="Run again with the same input">${ic("retry")}Run again</button>
                        </span>
                      </div>
                    </article>`)}${W("failed", `
                    <article class="oaf-run-card" data-status="failed" aria-label="Run of ${WF}, failed"${V("failed")}>${head("failed", "circle-x", "Failed", `<span class="oaf-elapsed oaf-text-caption">4 s</span>`, VIEW, "The run failed at Summarize the week: the model provider could not be reached")}
                      <ol class="oaf-activity oaf-activity--inline" aria-label="Steps">${ORIGIN}${ACT("failed", "circle-x", "Summarize the week · failed after 4 s")}
                      </ol>
                      <div class="oaf-run-card__body">
                        <p class="oaf-run-card__error-title">The model provider could not be reached.</p>
                        <p class="oaf-muted">This is usually temporary. Nothing was emailed. If it keeps failing, tell whoever runs OAF at Acme. <a class="oaf-link" href="#">Copy report</a></p>
                        <div class="oaf-btn-group">
                          <button class="oaf-btn oaf-btn--primary oaf-btn--sm" type="button">${ic("retry")}Try again with the same input</button>
                          <button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button">Explain</button>
                        </div>
                      </div>
                    </article>`)}`);
}
function runView(P, r = {}) {
  const pane = (t, body, hidden) => `
                <div class="oaf-dock__pane" id="${P}-run-${t}" data-live-scope${hidden ? " hidden" : ""}>
                  <p class="oaf-sr-only" role="status" data-live></p>
                  <div class="oaf-dock__body">
                  <div class="oaf-dock__tools">
                  <p class="oaf-text-caption oaf-muted">${t === "draft" ? "Runs the draft as you see it (anything pending is saved first), never what’s published." : "Runs started here show here; every run is in Runs."}</p>
                  </div>${body}
                  </div>
                  <div class="oaf-dock__foot">${runForm(P, t, { first: t === "draft" ? r.firstEmpty : null })}
                  </div>
                </div>`;
  const radio = (val, label, icon, on, st) => `
                    <label class="oaf-segmented__item"><input class="oaf-segmented__input" type="radio" name="${P}-target" value="${val}" data-show="${P}-run-${val}"${on ? " checked" : ""}${st ? ` data-checked-states="${st}"` : ""}>${ic(icon)}${label}</label>`;
  const draftDefault = r.draftDefault ?? false;
  const pickDraft = words(r.draftPick ?? "").filter((s) => ctx.all.includes(s)).join(" ");
  const emptyPub = `
                  <p class="oaf-text-caption oaf-muted"${V("-working -needs-you -done -failed")}>No runs from here yet. Fill in the form and run it: each step shows here and on the canvas as it happens.</p>`;
  const emptyDraft = `
                  <p class="oaf-text-caption oaf-muted">Nothing run on the draft yet. Only people who can edit ${WF} see these runs.</p>`;
  const paused = r.paused ? `
                <div class="oaf-banner w-banner" data-tone="warning" role="status"${V(r.paused)}>
                  ${ic("stop")}
                  <div class="oaf-banner__body">
                    <p class="oaf-banner__title">Triggers are paused</p>
                    <p>The schedule won’t start runs until they start again. You can still run it here.</p>
                    <div class="oaf-banner__actions"><button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button">${ic("play")}Start triggers</button></div>
                  </div>
                </div>` : "";
  return {
    id: `${P}-v-run`,
    title: "Run",
    titleId: `${P}-run-title`,
    raw: `
                <div class="oaf-dock__target"${V(r.first ? `-${r.first.split(" ").join(" -")}` : "")}>
                  <div class="oaf-segmented" role="radiogroup" aria-label="Run" data-remember="oaf.wfTarget">${radio("published", "Published v3", "dot", !draftDefault, pickDraft ? `-${pickDraft.split(" ").join(" -")}` : "")}${radio("draft", "Draft", "dot-empty", draftDefault, pickDraft || "")}
                  </div>
                </div>${r.first ? `
                <p class="oaf-text-caption oaf-muted oaf-dock__target"${V(r.first)}>Not published yet: every run uses the draft.</p>` : ""}${paused}${pane("published", `${emptyPub}
                  <div class="oaf-conversation">${runCards(P)}
                  </div>`, draftDefault)}${pane("draft", emptyDraft, !draftDefault)}`,
  };
}

// =====================================================================================================================
// EDIT tab (decision 21): the root lists the workflow's own sections; a step on the canvas opens its settings (a
// drill-in: back to Edit, Esc back to the step); an edge opens its mapping. Autosaved (decision 3), settings included.
const LOCKED = (P, st) => (st ? W(st, `
                  <p class="oaf-disabled-reason"${V(st)}>${ic("lock")}<span><strong>Luis Romero is editing.</strong> You can look; to change it, wait for Luis or take over (above).</span></p>`) : "");
const fld = (id, label, value, { req, opt, hint, area, select, saved, err } = {}) => `
                  <div class="oaf-field">
                    <label class="oaf-label" for="${id}">${label}${req ? ' <span class="oaf-label__req">(required)</span>' : ""}${opt ? ' <span class="oaf-label__opt">(optional)</span>' : ""}</label>${hint ? `
                    <p class="oaf-hint" id="${id}-hint">${hint}</p>` : ""}
                    ${select ? `<span class="oaf-select-wrap"><select class="oaf-select" id="${id}"${hint ? ` aria-describedby="${id}-hint"` : ""}>${select.map((o, i) => `<option${i ? "" : " selected"}>${o}</option>`).join("")}</select></span>` : area ? `<textarea class="oaf-textarea" id="${id}" rows="3"${hint ? ` aria-describedby="${id}-hint"` : ""}>${value}</textarea>` : `<input class="oaf-input" id="${id}" value="${value}"${req ? " required" : ""}${err ? ` aria-invalid="true" aria-describedby="${id}-err"` : hint ? ` aria-describedby="${id}-hint"` : ""}>`}${err ? `
                    <p class="oaf-field-error" id="${id}-err">${ic("alert-circle")}${err}</p>` : ""}${saved ? `
                    <p class="oaf-inline-status" data-tone="success"${saved === true ? "" : V(saved)}>${ic("check")}Saved</p>` : ""}
                  </div>`;
const sec = (id, title, body) => `
                  <section class="oaf-dock__section" aria-labelledby="${id}">
                    <h3 class="oaf-h3" id="${id}">${title}</h3>${body}
                  </section>`;
function stepBody(P, k, lock) {
  const s = STEPS[k];
  const id = (x) => `${P}-${k}-${x}`;
  const intro = `
                  <p class="oaf-text-caption oaf-muted">${s.kind}</p>${LOCKED(P, lock)}
                  <p>${ABOUT[k]}</p>`;
  const name = fld(id("name"), "Name", s.name, { req: true });
  const after = sec(id("next"), "Then", `
                    <p class="oaf-text-caption oaf-muted">${s.outs ? s.outs.map(([l, t]) => `${l}: ${STEPS[t].name}`).join(" · ") : EDGES.find((e) => e.startsWith(`${k}>`)) ? `Its output goes to ${STEPS[EDGES.find((e) => e.startsWith(`${k}>`)).split(">")[1]].name}.` : "Nothing yet: it ends the run. The “+” on its output adds a step after it."}</p>`);
  if (k === "news")
    return `${intro}${name}${fld(id("agent"), "Agent", "", { select: ["Daily news · Published v3", "Research a topic · Published v1", "Meeting notes · Published v4"], hint: "Runs the published agent; its changes reach this step when they are published." })}${sec(id("gets"), "Gets", `${fld(id("msg"), "Message to the agent", "Summarize the tech news of the week of {{trigger.week}}. Focus on: {{trigger.focus}}.", { area: true, hint: "Type {{ to insert a value from the trigger or an earlier step. With the pinned sample: “Summarize the tech news of the week of Dec 7. Focus on: AI and chips.”" })}`)}${sec(id("gives"), "Gives", `
                    <dl class="oaf-dock__facts">
                      <dt><code class="oaf-mono">stories</code></dt><dd>A list · 5 in the pinned sample</dd>
                      <dt><code class="oaf-mono">summary</code></dt><dd>Text · “Five stories from the last week, from 11 sources…”</dd>
                    </dl>`)}${sec(id("sample"), "Sample", `
                    <p class="oaf-text-caption oaf-muted">Pinned from the 10:41 AM run: the previews in this workflow use it.</p>
                    <div class="oaf-btn-group">
                      <a class="oaf-btn oaf-btn--secondary oaf-btn--sm" href="workflow-edit.html?state=tests">${ic("checks")}Make a test</a>
                      <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button">Unpin</button>
                    </div>`)}
                  <details class="oaf-disclosure" id="${id("fail")}">
                    <summary>${ic("chevron-right")}If it fails</summary>
                    <div class="oaf-disclosure__body">${fld(id("onfail"), "Then", "", { select: ["Stop the run", "Try again, up to 2 times", "Go on without it"] })}
                    </div>
                  </details>${after}`;
  if (k === "sched")
    return `${intro}${name}${fld(id("day"), "Every", "", { select: ["Monday", "Weekday", "Day"] })}${fld(id("time"), "At", "9:00 AM")}${fld(id("tz"), "Time zone", "", { select: ["Europe/Madrid", "UTC"] })}
                  <p class="oaf-text-caption oaf-muted">Runs with the form’s defaults: this week, to team@acme.com. Pausing it is in <a class="oaf-link" href="#${P}-triggers-title">Triggers</a>.</p>${after}`;
  if (k === "form")
    return `${intro}${name}${sec(id("fields"), "Fields", `
                    <ul class="oaf-list" aria-label="Form fields">
                      <li class="oaf-list__row"><div class="oaf-list__main"><span class="oaf-list__title">Week of</span><p class="oaf-list__meta">Date · required · default: this week</p></div></li>
                      <li class="oaf-list__row"><div class="oaf-list__main"><span class="oaf-list__title">Send to</span><p class="oaf-list__meta">Choice · team@acme.com or Only me</p></div></li>
                      <li class="oaf-list__row"><div class="oaf-list__main"><span class="oaf-list__title">Focus</span><p class="oaf-list__meta">Text · optional</p></div></li>
                    </ul>
                    <div><button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button">${ic("plus")}Add field</button></div>`)}
                  <p class="oaf-text-caption oaf-muted">The Run tab shows these fields. Anyone who can use ${WF} can run it.</p>${after}`;
  if (k === "check")
    return `${intro}${name}${sec(id("rule"), "Rule", `${fld(id("value"), "Value", "{{news.stories.count}}")}${fld(id("op"), "Is", "", { select: ["at least", "more than", "equal to", "less than"] })}${fld(id("than"), "Number", "3")}
                    <p class="oaf-inline-status" data-tone="success">${ic("check")}With the pinned sample: 5, so Yes</p>`)}${after}`;
  if (k === "send")
    return `${intro}
                  <p class="oaf-hint">${ic("hand")} <strong>Needs approval</strong> · it acts outside OAF (<code class="oaf-mono">side_effect: external</code>), so every run waits for a person. Admins can only make this stricter.</p>${name}${fld(id("acc"), "Account", "", { select: ["Acme mail · team@acme.com"] })}
                  <label class="oaf-switch-row"><input class="oaf-switch" type="checkbox" role="switch" checked>Only send to team@acme.com</label>${sec(id("gets"), "Gets", `
                    <p class="oaf-text-caption oaf-muted">3 fields from ${q("3 or more stories?")} (Yes): <a class="oaf-link" href="#${P}-edge-title">Open the mapping</a></p>`)}${after}`;
  return `${intro}${name}${fld(id("who"), "Who", "", { select: ["Ana Pérez", "Marta Gil", "Luis Romero"] })}${fld(id("msg"), "Message", "Only {{news.stories.count}} stories this week: no newsletter.", { area: true })}${after}`;
}
function editViews(P, { lock = null, states = {}, first = null, empty = null } = {}) {
  const views = [];
  const sectionRow = (key, title, meta, side = "", attr = "") => `
                    <li class="oaf-list__row"${attr}>
                      <div class="oaf-list__main">
                        <a class="oaf-list__title" href="#${P}-${key}-title">${title}</a>
                        <p class="oaf-list__meta">${meta}</p>
                      </div>${side ? `
                      <div class="oaf-list__side">${side}</div>` : ""}
                    </li>`;
  views.push({
    id: `${P}-v-edit`,
    title: "Edit",
    titleId: `${P}-edit-title`,
    body: `
                  <p class="oaf-text-caption oaf-muted">It saves on its own and shows on the canvas. Select a step on the canvas to change it; <strong>Add step</strong> (on the canvas) adds one.</p>${LOCKED(P, lock)}
                  <ul class="oaf-list" aria-label="${WF}: its parts">${sectionRow("tests", "Tests", first ? `<span${V(`-${first.split(" ").join(" -")}`)}>3 tests · 1 failed the last time</span><span${V(first)}>None yet: “Save as test” on a run, or add one</span>` : "3 tests · 1 failed the last time", first ? `<span${V(`-${first.split(" ").join(" -")}`)}>${rs("failed", "circle-x", "1 failed")}</span>` : rs("failed", "circle-x", "1 failed"))}${sectionRow("triggers", "Triggers", first ? `<span${V(`-${first.split(" ").join(" -")}`)}>2 · the schedule is on</span><span${V(empty)}>None yet: add one on the canvas</span><span${V(first.split(" ").filter((x) => x !== empty).join(" "))}>2 · they turn on when published</span>` : "2 · the schedule is on")}${sectionRow("settings", "Settings", "10 min per run · 2 variables · Acme mail")}${sectionRow("memory", "Memory", "4 values kept", "", first ? V(`-${first.split(" ").join(" -")}`) : "")}
                  </ul>
                  <p class="oaf-text-caption oaf-muted">Steps: <a class="oaf-link" href="#${P}-n-news">select one on the canvas</a> or turn on “View as list”.</p>`,
  });
  for (const k of ORDER)
    views.push({
      id: `${P}-v-step-${k}`, icon: STEPS[k].icon, title: STEPS[k].name, titleId: `${P}-step-${k}-title`,
      back: { view: `${P}-v-edit`, label: "Edit" },
      viewStates: k === "news" ? states.step : undefined, stateTarget: k === "news" && states.step ? `${P}-step-news-title` : undefined,
      body: stepBody(P, k, lock),
    });
  const map = (id, label, expr, preview) => `
                  <div class="oaf-field">
                    <label class="oaf-label" for="${id}">${label}</label>
                    <input class="oaf-input oaf-mono" id="${id}" value="${expr}" aria-describedby="${id}-p">
                    <p class="oaf-hint" id="${id}-p">Preview: ${preview}</p>
                  </div>`;
  views.push({
    id: `${P}-v-edge`, icon: "diagram", title: "Into “Email the newsletter”", titleId: `${P}-edge-title`,
    back: { view: `${P}-v-step-send`, label: "Email the newsletter" }, viewStates: states.edge, stateTarget: states.edge ? `${P}-edge-title` : undefined,
    body: `
                  <p class="oaf-text-caption oaf-muted">From ${q("3 or more stories?")}, when Yes. What each field of the email gets; previews use the pinned sample (10:41 AM run).</p>${LOCKED(P, lock)}${map(`${P}-map-to`, "To", "{{trigger.send_to}}", "team@acme.com")}${map(`${P}-map-subj`, "Subject", "Tech this week · {{trigger.week}}", "“Tech this week · December 7”")}${map(`${P}-map-body`, "Body", "{{news.summary}}", "“Five stories from the last week, from 11 sources. What matters most to Acme comes first…”")}
                  <p class="oaf-text-caption oaf-muted">Type {{ in a field to pick a value from the trigger or an earlier step.</p>`,
  });
  views.push({
    id: `${P}-v-tests`, icon: "checks", title: "Tests", titleId: `${P}-tests-title`, back: { view: `${P}-v-edit`, label: "Edit" }, viewStates: states.tests,
    tools: `
                  <p class="oaf-text-caption oaf-muted">They run the draft. Publish asks when one fails.</p>
                  <button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button">${ic("play")}Run all</button>`,
    body: `${LOCKED(P, lock)}
                  <ul class="oaf-list" aria-label="Saved tests">${TESTS.map((t, i) => `
                    <li class="oaf-list__row">
                      <div class="oaf-list__main">
                        <span class="oaf-list__title">${t.name}</span>
                        <p class="oaf-list__meta">${t.what} · <time datetime="2026-12-12T10:20">${t.when}</time></p>${t.why ? `
                        <p class="oaf-text-caption">${t.why} <a class="oaf-link" href="workflow-runs.html?state=run">View the run<span class="oaf-sr-only">: ${t.name}</span></a></p>` : ""}
                      </div>
                      <div class="oaf-list__side">${rs(...t.st)}<a class="oaf-btn oaf-btn--ghost oaf-btn--sm" href="workflow-run.html?state=draft" aria-label="Run ${t.name} in the Run tab, on the draft">${ic("play")}Run</a></div>
                    </li>`).join("")}
                  </ul>
                  ${states.tests ? `<form class="w-addtest"${V(states.tests)} aria-labelledby="${P}-nt-title" novalidate>
                    <h3 class="oaf-h3" id="${P}-nt-title">New test</h3>${fld(`${P}-nt-name`, "Name", "", { req: true })}
                    <fieldset class="oaf-fieldset">
                      <legend class="oaf-label">Input (the form’s fields)</legend>${fld(`${P}-nt-week`, "Week of", "Dec 14, 2026")}${fld(`${P}-nt-focus`, "Focus", "", { opt: true })}
                    </fieldset>${fld(`${P}-nt-what`, "What it checks", "", { select: ["The run ends at a step", "A step’s output", "The run fails"] })}${fld(`${P}-nt-step`, "Step", "", { select: ["Tell Ana", "Email the newsletter"], hint: "The step is marked on the canvas while you choose." })}
                    <div class="oaf-btn-group">
                      <button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="submit">${ic("check")}Save test</button>
                      <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button">Cancel</button>
                    </div>
                  </form>` : ""}
                  <div${V(states.tests ? `-${states.tests}` : "")}><button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button">${ic("plus")}Add a test</button></div>
                  <p class="oaf-text-caption oaf-muted">Or save a run as a test from its card in Run (“Save as test”), or from a step’s pinned sample.</p>`,
  });
  views.push({
    id: `${P}-v-triggers`, icon: "trigger", title: "Triggers", titleId: `${P}-triggers-title`, back: { view: `${P}-v-edit`, label: "Edit" }, viewStates: states.triggers,
    body: `
                  <p class="oaf-text-caption oaf-muted">On and off apply now to Published v3. A new or changed trigger turns on when you publish.</p>${LOCKED(P, lock)}
                  <ul class="oaf-list" aria-label="Triggers">
                    <li class="oaf-list__row">
                      <div class="oaf-list__main"><a class="oaf-list__title" href="#${P}-step-sched-title">${STEPS.sched.name}</a><p class="oaf-list__meta">Schedule · next run Mon, Dec 14 · 9:00 AM</p></div>
                      <div class="oaf-list__side"><label class="oaf-switch-row"><input class="oaf-switch" type="checkbox" role="switch" checked>On<span class="oaf-sr-only">: ${STEPS.sched.name}</span></label></div>
                    </li>
                    <li class="oaf-list__row">
                      <div class="oaf-list__main"><a class="oaf-list__title" href="#${P}-step-form-title">${STEPS.form.name}</a><p class="oaf-list__meta">Form · in the Run tab, and a link for people without the page</p></div>
                      <div class="oaf-list__side"><button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button">${ic("copy")}Copy link</button></div>
                    </li>
                  </ul>
                  <p class="oaf-text-caption oaf-muted">To stop every trigger at once, use <strong>Pause triggers</strong> in ⋯: the workflow stays published and you can still run it here. Unpublish takes it away from everyone.</p>
                  <span class="oaf-menu-anchor">
                    <button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="${P}-add-trigger">${ic("plus")}Add trigger</button>${addMenu(`${P}-add-trigger`, { only: ["Triggers"], where: "It turns on when you publish.", cls: " oaf-menu--start" })}
                  </span>`,
  });
  views.push({
    id: `${P}-v-settings`, icon: "settings", title: "Settings", titleId: `${P}-settings-title`, back: { view: `${P}-v-edit`, label: "Edit" }, viewStates: states.settings,
    stateTarget: states.settings ? `${P}-set-limit` : undefined,
    body: `
                  <p class="oaf-text-caption oaf-muted">Each field saves when you leave it; one with a problem says so and is not saved.</p>${LOCKED(P, lock)}${fld(`${P}-set-name`, "Name", WF, { req: true })}${fld(`${P}-set-desc`, "Description", WF_DESC, { opt: true })}${fld(`${P}-set-limit`, "Time per run", "", { select: ["10 minutes", "5 minutes", "30 minutes"], saved: states.settings })}${fld(`${P}-set-wait`, "Longest wait for a person", "90 days", { err: states.settings ? "At most 30 days. Not saved: the last saved value (7 days) still applies." : undefined })}
                  <section class="oaf-dock__section" aria-labelledby="${P}-set-vars">
                    <h3 class="oaf-h3" id="${P}-set-vars">Variables</h3>
                    <dl class="oaf-dock__facts">
                      <dt><code class="oaf-mono">team_list</code></dt><dd>team@acme.com</dd>
                      <dt><code class="oaf-mono">tz</code></dt><dd>Europe/Madrid</dd>
                    </dl>
                    <div><button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button">${ic("plus")}Add variable</button></div>
                  </section>${fld(`${P}-set-onfail`, "If a run fails", "", { select: ["Do nothing else", "Run “Alert the on-call”"] })}
                  <label class="oaf-switch-row"><input class="oaf-switch" type="checkbox" role="switch">Keep only a summary of each run</label>
                  <section class="oaf-dock__section" aria-labelledby="${P}-set-conn">
                    <h3 class="oaf-h3" id="${P}-set-conn">Connections it may use</h3>
                    <p class="oaf-text-caption oaf-muted">Acme mail (Email the newsletter) · the model provider through Daily news. They are managed in <a class="oaf-link" href="#">Connections</a>.</p>
                  </section>`,
  });
  views.push({
    id: `${P}-v-memory`, icon: "memory", title: "Memory", titleId: `${P}-memory-title`, back: { view: `${P}-v-edit`, label: "Edit" }, viewStates: states.memory,
    tools: `
                  <p class="oaf-text-caption oaf-muted">What runs keep for the next ones, newest first.</p>
                  <button class="oaf-btn oaf-btn--danger-quiet oaf-btn--sm" type="button">${ic("trash")}Clear</button>`,
    body: `${LOCKED(P, lock)}
                  <ul class="oaf-list" aria-label="Kept values">${MEMORY.map((m) => `
                    <li class="oaf-list__row">
                      <div class="oaf-list__main"><span class="oaf-list__title"><code class="oaf-mono">${m.key}</code> = ${m.value}</span><p class="oaf-list__meta">Kept by the <a class="oaf-link" href="workflow-runs.html?state=run">${m.by}<span class="oaf-sr-only"> (${m.key})</span></a></p></div>
                    </li>`).join("")}
                  </ul>`,
  });
  return views;
}

// =====================================================================================================================
// RUNS and VERSIONS tabs (decision 21; the API already filters runs by workflow_id)
function runsViews(P, { runState = null } = {}) {
  const row = (r) => `
                    <li class="oaf-list__row">
                      <div class="oaf-list__main">
                        ${r.open ? `<a class="oaf-list__title" href="workflow-runs.html?state=run"${runState ? ` data-set-state="${runState}" data-set-state-focus="${P}-runv-title"` : ""}>${r.title}</a>` : `<span class="oaf-list__title">${r.title}</span>`}
                        <p class="oaf-list__meta">${[r.kind, r.who, r.ver, `<span class="oaf-num">${r.dur}</span>`].filter(Boolean).join(" · ")}</p>
                      </div>
                      <div class="oaf-list__side">${rs(...r.st)}</div>
                    </li>`;
  const STEPROW = (st, icon, title, notes, time, k) => `
                    <li class="oaf-step-history__item" data-status="${st}">
                      <span class="oaf-step-history__icon">${ic(icon)}</span>
                      <div class="oaf-step-history__main">
                        <p class="oaf-step-history__title">${title}</p>${notes ? `
                        <p class="oaf-step-history__note">${notes}</p>` : ""}
                        <p class="oaf-step-history__meta"><a class="oaf-link" href="#${P}-n-${k}">Show on canvas<span class="oaf-sr-only">: ${STEPS[k].name}</span></a></p>
                      </div>
                      <span class="oaf-step-history__time">${time}</span>
                    </li>`;
  return [
    {
      id: `${P}-v-runs`, title: "Runs", titleId: `${P}-runs-title`,
      tools: `
                  <p class="oaf-text-caption oaf-muted">Every run, newest first</p>
                  <span class="oaf-menu-anchor">
                    <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="${P}-runs-filter">All ${ic("chevron-down")}</button>
                    <div class="oaf-menu" id="${P}-runs-filter" role="menu" aria-label="Filter runs" hidden>
                      <button class="oaf-menu__item" role="menuitemradio" aria-checked="true" type="button">All</button>
                      <button class="oaf-menu__item" role="menuitemradio" aria-checked="false" type="button">Needs you</button>
                      <button class="oaf-menu__item" role="menuitemradio" aria-checked="false" type="button">With problems</button>
                      <button class="oaf-menu__item" role="menuitemradio" aria-checked="false" type="button">Draft runs</button>
                    </div>
                  </span>`,
      body: `
                  <ul class="oaf-list" aria-label="Latest runs of ${WF}">${RUNS.map(row).join("")}
                  </ul>
                  <p class="oaf-text-caption oaf-muted">A title draws the run on the canvas. Draft runs show only to people who can edit ${WF}. A run that waits for someone is answered where it is (here, in Run, on its page); <a class="oaf-link" href="#">Needs you</a> lists them all for emailed links.</p>`,
    },
    {
      id: `${P}-v-runv`, icon: "runs", title: "10:41 AM run", titleId: `${P}-runv-title`, back: { view: `${P}-v-runs`, label: "Runs", state: runState ? "list" : undefined },
      viewStates: runState ?? undefined,
      body: `
                  <p class="oaf-cluster" data-gap="xs">${rs("succeeded", "circle-check", "Done")}<span class="oaf-text-caption oaf-muted">2 min 12 s · Published v3 · form by You</span></p>
                  <p class="oaf-text-caption oaf-muted">Input: week of Dec 7 · send to team@acme.com</p>
                  <ol class="oaf-step-history" aria-label="Steps of the run, first to last">${STEPROW("done", "check", "Run with a form", "Ana Pérez started it.", "10:41 AM", "form")}${STEPROW("done", "check", "Summarize the week", "Daily news found 5 stories · 16 s", "10:41 AM", "news")}${STEPROW("done", "check", "3 or more stories?", "5, so Yes", "10:41 AM", "check")}${STEPROW("done", "check", "Email the newsletter", "Needed you; approved by Ana Pérez after 1 min 50 s. Sent to 14 people.", "10:43 AM", "send")}
                  </ol>
                  <p class="oaf-text-caption oaf-muted">Not reached: Tell Ana. <a class="oaf-link" href="#">Open the run page</a></p>`,
    },
  ];
}
function versionsView(P, { menuState = null } = {}) {
  const row = (v, i) => {
    const id = `${P}-ver${v.n}`;
    const menu = (open) => `
                          <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="${open}" aria-controls="${id}${open ? "-open" : ""}" aria-label="More actions for version ${v.n}"${menuState && v.n === 2 ? V(open ? menuState : `-${menuState}`) : ""}>${ic("more")}</button>
                          <div class="oaf-menu" id="${id}${open ? "-open" : ""}" role="menu" aria-label="Version ${v.n}"${open ? V(menuState) : " hidden"}>
                            <button class="oaf-menu__item" role="menuitem" type="button">${ic("diagram")}Show on canvas</button>
                            <button class="oaf-menu__item" role="menuitem" type="button">${ic("eye")}Compare with version 3</button>
                            <button class="oaf-menu__item" role="menuitem" type="button">${ic("retry")}Restore as draft</button>
                            <hr class="oaf-menu__sep">
                            <button class="oaf-menu__item" role="menuitem" type="button">${ic("external")}Make live…</button>
                          </div>`;
    return `
                    <li class="oaf-list__row">
                      <div class="oaf-list__main">
                        <span class="oaf-list__title">Version ${v.n}</span>
                        <p class="oaf-list__meta">${v.who} · ${v.when}</p>
                        <p class="oaf-text-caption oaf-muted">${v.note}</p>
                      </div>
                      <div class="oaf-list__side">${i === 0 ? `
                        <span class="oaf-badge" data-tone="success">${ic("dot")}Published</span>` : `
                        <span class="oaf-menu-anchor">${menu(false)}${menuState && v.n === 2 ? menu(true) : ""}
                        </span>`}
                      </div>
                    </li>`;
  };
  return {
    id: `${P}-v-versions`, title: "Versions", titleId: `${P}-versions-title`,
    body: `
                  <ul class="oaf-list" aria-label="Published versions">${VERSIONS.map(row).join("")}
                  </ul>
                  <p class="oaf-text-caption oaf-muted">Restore copies a version into the draft: nothing changes for others until you publish. Make live moves the triggers to that version now (it asks first); runs already started keep theirs.</p>`,
  };
}

// =====================================================================================================================
// Screen-local layout (layout only: placement of the run form's fields, the "+" on an output, the empty canvas)
const STYLE = `    .w-graph .oaf-diagram__node { overflow: visible; }
    .w-plus { position: absolute; inset-inline-start: 100%; top: 50%; transform: translate(-50%, -50%); z-index: var(--oaf-z-sticky); }
    .w-map { position: relative; z-index: var(--oaf-z-sticky); }
    .w-plus > .oaf-menu { inset-inline-end: auto; inset-inline-start: 0; }
    .w-plus-inline { margin-inline-start: auto; }
    .w-outs { display: flex; flex-direction: column; gap: var(--oaf-space-stack-xs); margin-top: var(--oaf-space-stack-xs); }
    .w-out { display: flex; align-items: center; gap: var(--oaf-space-inline-xs); }
    .w-out__label { font-weight: var(--oaf-font-weight-semibold); min-width: var(--oaf-size-icon-md); }
    .w-map { display: inline-block; margin-top: var(--oaf-space-stack-xs); }
    .w-empty { margin-inline: auto; max-width: var(--oaf-container-sm); }
    .w-runform__fields { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--oaf-space-stack-sm) var(--oaf-space-inline-md); padding: var(--oaf-space-inset-sm) var(--oaf-space-inset-sm) 0; }
    .w-runform__wide { grid-column: 1 / -1; }
    .w-runform__summary { padding: var(--oaf-space-inset-sm) var(--oaf-space-inset-sm) 0; }
    .w-addmenu { max-height: 70dvh; overflow-y: auto; }
    .w-plus:has([aria-expanded="true"]) { z-index: var(--oaf-z-dropdown); }
    .w-banner { margin: 0 var(--oaf-space-inset-md); }
    .w-addtest { display: flex; flex-direction: column; gap: var(--oaf-space-stack-md); padding-top: var(--oaf-space-stack-md); border-top: var(--oaf-border-width) solid var(--oaf-color-border); }
    @media (max-width: 599px) { .w-runform__fields { grid-template-columns: minmax(0, 1fr); } .w-plus { position: static; transform: none; } }`;

// =====================================================================================================================
// One workflow page. cfg: { file, P, title, comment, states, def, h (identity), flags, tabs: { sel, tabStates },
//   openStates, edit (editViews opts), runs, versions, run (runView opts), canvas (canvas opts), addOpen, empty }
function page(cfg) {
  Object.assign(ctx, { def: cfg.def, all: words(cfg.states), defRole: "" });
  const c = canvas(cfg.P, { label: `${WF} canvas`, ...cfg.canvas });
  const graph = cfg.empty ? `${EMPTY_CANVAS(cfg.P, cfg.empty)}<div${V(`-${cfg.empty}`)}>${c.graph}</div>` : c.graph;
  const outline = cfg.empty ? `${EMPTY_CANVAS(`${cfg.P}o`, cfg.empty)}<div${V(`-${cfg.empty}`)}>${c.outline}</div>` : c.outline;
  const tools = `${ADD_STEP(cfg.P, { openState: cfg.addOpen, locked: cfg.lockState })}${LIST_SWITCH(null)}`;
  const tab = (t, views, extra = {}) => ({ ...t, selected: cfg.tabs.sel === t.key, states: cfg.tabs.tabStates?.[t.key] && words(cfg.tabs.tabStates[t.key]).filter((s) => ctx.all.includes(s)).join(" ") || undefined, views, ...extra });
  const P = cfg.P;
  const html = `${head({ comment: cfg.comment, title: cfg.title, state: cfg.def, states: cfg.states, style: STYLE })}${wfShell()}

    <div class="oaf-main">
      <main id="main" class="oaf-canvas" tabindex="-1">${panel({
        id: `${P}-panel`,
        P,
        peekOnEntry: cfg.peek ?? true,
        label: `${WF} panel`,
        closeHref: `${cfg.file}?drawer=closed`,
        openStates: cfg.openStates,
        identity: identityOf(P, cfg.h),
        flags: cfg.flags ?? "",
        tabs: [
          tab(RUN_TAB, [runView(P, cfg.run)]),
          tab({ key: "edit", label: "Edit", icon: "pencil" }, editViews(P, cfg.edit)),
          tab({ key: "runs", label: "Runs", icon: "runs" }, runsViews(P, cfg.runs)),
          tab({ key: "versions", label: "Versions", icon: "versions" }, [versionsView(P, cfg.versions)]),
        ],
      })}
${stage({ P, title: `${WF} canvas`, live: true, tools, graph, outline })}
      </main>
    </div>${foot()}`;
  out(cfg.file, html);
}

// run marks on the canvas (W2 working/needs-you/done/failed, W1 needs-you, W4 run): step order, status, what happened
function runMarks(S) {
  const g = (k) => words(S[k] ?? "").filter(Boolean).join(" ");
  const any = [S.working, S.needs, S.done, S.failed].filter(Boolean).join(" ");
  const after = [S.needs, S.done].filter(Boolean).join(" ");
  return {
    flow: Object.fromEntries([
      [S.working, "form>news*"], [S.needs, "form>news,news>check,check>send*"], [S.done, "form>news,news>check,check>send"], [S.failed, "form>news!"],
    ].filter(([k]) => k)),
    marks: {
      sched: { status: any ? { [any]: "unused" } : {}, meta: any ? [badge(null, "minus", "Not used", any)] : [] },
      form: { status: any ? { [any]: "succeeded" } : {}, meta: any ? [step(1, any)] : [], notes: any ? [note("You started this run at 10:41 AM.", any)] : [] },
      news: {
        status: Object.fromEntries([[S.working, "running"], [after, "succeeded"], [S.failed, "failed"]].filter(([k]) => k)),
        meta: [S.working || S.failed || after ? step(2, [S.working, after, S.failed].filter(Boolean).join(" ")) : "", S.working ? rs("running", "loader", "Working", S.working) : "", after ? rs("succeeded", "circle-check", "Done · 16 s", after) : "", S.failed ? rs("failed", "circle-x", "Failed", S.failed) : ""],
        notes: [after ? note("5 stories.", after) : "", S.failed ? note("The model provider could not be reached.", S.failed) : ""],
      },
      check: { status: after ? { [after]: "succeeded" } : {}, meta: after ? [step(3, after)] : [], notes: after ? [note("5, so Yes.", after)] : [] },
      send: {
        status: Object.fromEntries([[S.needs, "waiting"], [S.done, "succeeded"]].filter(([k]) => k)),
        meta: [after ? step(4, after) : "", S.needs ? rs("waiting", "hand", "Needs you", S.needs) : "", S.done ? rs("succeeded", "circle-check", "Sent", S.done) : ""],
      },
      notify: { status: after ? { [after]: "unused" } : {}, meta: after ? [badge(null, "minus", "Not reached", after)] : [] },
    },
  };
}
const mergeMarks = (a, b) => { const m = { ...a }; for (const [k, v] of Object.entries(b)) m[k] = { status: { ...(a[k]?.status ?? {}), ...(v.status ?? {}) }, meta: [...(a[k]?.meta ?? []), ...(v.meta ?? [])], notes: [...(a[k]?.notes ?? []), ...(v.notes ?? [])] }; return m; };

const FLAGS = {
  unpub: (st) => flag({ tone: "warning", icon: "pencil", text: "Unpublished", sr: "changes", states: st }),
  paused: (st) => flag({ tone: "warning", icon: "stop", text: "Paused", sr: "triggers", states: st }),
  needs: (st) => flag({ tone: "warning", icon: "hand", text: "Needs you", states: st }),
  problem: (st) => flag({ tone: "danger", icon: "alert-circle", text: "1 test failed", states: st }),
};

// ---------------------------------------------------------------------------------------------------------------------
// W1 · workflow.html — the page states
{
  const states = "published draft-empty draft locked paused needs-you";
  Object.assign(ctx, { def: "published", all: words(states) });
  const rm = runMarks({ needs: "needs-you" });
  page({
    file: "workflow.html", P: "w1", def: "published", states,
    title: `${WF} · OAF`,
    comment: `  W1 · workflow.html — the workflow page (proposal v1.15 §4.8, decisions 21–27; generated by tools/workflow-page/screens.mjs).
  The agent page's pattern for a workflow: the canvas (the graph, left to right: triggers, then each step) fills the
  view; ONE right panel, open on entry, whose head is the page header (name, Published v3 / Draft / Unpublished /
  Paused, ⋯; row 2 with a draft: the save state and Publish, or who holds the lock and Take over) above the tabs
  Run · Edit · Runs · Versions (Alt+Shift+U / E / R / V). Run is the workflow's Chat: the entry trigger's form with the
  "Published v3 | Draft" target, runs as cards that stream their steps while the canvas marks the path, and an approval
  answered right there. On the canvas: the Menu ribbon, "Add step" (the palette, a searchable menu) and "View as list";
  "+" on a step's open output adds the next one. Opening Edit takes the lock silently, like agents; someone else's lock
  shows in the head (row 2), never as a box over the page. Paused triggers show as a badge, a ribbon flag, on the
  schedule's node and as a banner in Run. No back link, no row of buttons, no palette column, no Save settings.
  States: published (default) · draft-empty (a new workflow: "Add a trigger") · draft (never published, steps, the "No"
  output still open with its "+") · locked (Luis Romero is editing) · paused · needs-you (a run waits at
  "Email the newsletter"). ?drawer=closed shows the ribbon with its flags.
  FOUNDATION-REQUEST: a "pause" icon (Paused uses "stop") and a "branch" icon (the condition uses "diagram"); the Workflows
  nav entry in _shell.html (added here by the generator); a searchable menu component (combobox + grouped listbox) for
  Add step (here: .oaf-menu with a search field and a nested [role=menu]).`,
    h: { pub: "-draft-empty -draft", draft: "draft-empty draft", unpub: "locked", paused: "paused", needs: "needs-you", saved: { "draft-empty draft": "Saved · 3 s ago" }, publish: "draft", lock: "locked", draftMenu: "draft-empty draft" },
    flags: `${FLAGS.unpub("locked")}${FLAGS.paused("paused")}${FLAGS.needs("needs-you")}`,
    tabs: { sel: "run", tabStates: { edit: "draft-empty locked", run: "published draft paused needs-you" } },
    lockState: "locked",
    empty: "draft-empty",
    run: { first: "draft-empty draft", draftPick: "draft-empty draft", paused: "paused", firstEmpty: "draft-empty" },
    edit: { lock: "locked", first: "draft-empty draft", empty: "draft-empty" },
    runs: {}, versions: {},
    canvas: {
      show: { notify: "-draft" },
      noPlus: "draft",
      flow: rm.flow,
      marks: mergeMarks(rm.marks, {
        sched: { status: { paused: "unused" }, meta: [badge("warning", "stop", "Paused", "paused")], notes: [note("Won’t start runs until triggers start again.", "paused")] },
      }),
    },
  });
}
// W2 · workflow-run.html — the Run tab
{
  const states = "ready draft working needs-you done failed";
  Object.assign(ctx, { def: "ready", all: words(states) });
  const rm = runMarks({ working: "working", needs: "needs-you", done: "done", failed: "failed" });
  page({
    file: "workflow-run.html", P: "w2", def: "ready", states, peek: false,
    title: `${WF} · Run · OAF`,
    comment: `  W2 · workflow-run.html — the Run tab (proposal v1.15 §4.8, decisions 21 and 24; generated by tools/workflow-page/screens.mjs).
  Run replaces "Run now" (a dialog, then a jump to /runs/:id) and "Test run" (an inline JSON form that pushed the
  buttons around): one form, the entry trigger's fields ("Start as" picks another trigger: a schedule runs once now with
  its defaults), sent to "Published v3" or "Draft" (the Chat selector; the Draft form has its own border and says
  "To: Draft"). The run stays here: a card with its status (Working / Needs you / Done / Failed), the steps so far and a
  link to the run, while the canvas marks the path in step order (the edge it is on moves; a failed one is red). An
  approval is answered here, in the dock above the form (decision 24); Needs you (/runs/pending) stays the inbox for
  emailed links. A done run offers "Save as test" and "Run again"; a failed one "Try again with the same input".
  States: ready (default) · draft (target Draft, the draft has unpublished changes) · working · needs-you · done · failed.`,
    h: { pub: true, unpub: "draft", needs: "needs-you", saved: { draft: "Saved · 5 s ago" }, publish: "draft" },
    flags: `${FLAGS.unpub("draft")}${FLAGS.needs("needs-you")}`,
    tabs: { sel: "run" },
    run: { draftPick: "draft" },
    edit: {}, runs: {}, versions: {},
    canvas: { flow: rm.flow, marks: rm.marks },
  });
}
// W3 · workflow-edit.html — the Edit tab
{
  const states = "step edge tests triggers settings memory add-step add-after";
  Object.assign(ctx, { def: "step", all: words(states) });
  page({
    file: "workflow-edit.html", P: "w3", def: "step", states, peek: false,
    title: `${WF} · Edit · OAF`,
    comment: `  W3 · workflow-edit.html — the Edit tab (proposal v1.15 §4.8, decisions 3 and 20–23; generated by tools/workflow-page/screens.mjs).
  Edit is where the workflow changes, beside the canvas it changes (never a modal, decision 20). Its root lists the
  workflow's own parts (Tests, Triggers, Settings, Memory); a step on the canvas opens its settings (Esc returns to the
  step, which stays selected); "Gets 3 fields…" on a step opens the mapping of the edge into it, with previews from
  the pinned sample. Tests: the list with their last result, "Run" sends one to the Run tab on Draft (decision 20),
  "Add a test" opens its form inline (it picks a step, so it needs the canvas: it was a modal). Triggers: one place for
  on / off; "Pause triggers" (all at once) is in ⋯. Settings autosave on leaving each field; a field with a problem
  says so and is not saved; no "Save settings" button. Memory: what runs keep, each with the run that wrote it.
  The palette (decision 22): "Add step" on the canvas toolbar opens a searchable, grouped menu; the "+" on a step's open
  output opens the same menu for "after this step". Opening Edit took the lock silently (decision 23).
  States: step (default: "Summarize the week" open) · edge · tests (the new test's form open) · triggers · settings ·
  memory · add-step (the toolbar's menu open) · add-after (the "+" after "Email the newsletter" open).`,
    h: { pub: true, unpub: true, saved: { "-settings": "Saved · 5 s ago", settings: "Saved · just now" }, publish: true },
    flags: FLAGS.unpub(),
    tabs: { sel: "edit" },
    openStates: "step edge tests triggers settings memory",
    addOpen: "add-step",
    run: {},
    edit: { states: { step: "step", edge: "edge", tests: "tests", triggers: "triggers", settings: "settings", memory: "memory" } },
    runs: {}, versions: {},
    canvas: {
      mapping: true,
      plus: { send: { states: "", open: "add-after" }, notify: { states: "" } },
      marks: { news: { status: { step: "selected" } }, send: { status: { edge: "selected" } } },
    },
  });
}
// W4 · workflow-runs.html — the Runs tab
{
  const states = "list run";
  Object.assign(ctx, { def: "list", all: words(states) });
  const rm = runMarks({ done: "run" });
  page({
    file: "workflow-runs.html", P: "w4", def: "list", states, peek: false,
    title: `${WF} · Runs · OAF`,
    comment: `  W4 · workflow-runs.html — the Runs tab (proposal v1.15 §4.8, decision 21; generated by tools/workflow-page/screens.mjs).
  The runs of this workflow, newest first (the API's listRuns?workflow_id=, as the agent's Runs tab uses agent_id):
  status, trigger, who, version, time. A title draws that run on the canvas (state run): its steps in order, each with
  "Show on canvas", what was not reached, and a link to the full run page. Draft runs only for people who can edit.
  States: list (default) · run.`,
    h: { pub: true },
    tabs: { sel: "runs" },
    openStates: "run",
    run: {}, edit: {}, runs: { runState: "run" }, versions: {},
    canvas: { flow: rm.flow, marks: rm.marks },
  });
}
// W5 · workflow-versions.html — the Versions tab
{
  const states = "list menu";
  Object.assign(ctx, { def: "list", all: words(states) });
  page({
    file: "workflow-versions.html", P: "w5", def: "list", states, peek: false,
    title: `${WF} · Versions · OAF`,
    comment: `  W5 · workflow-versions.html — the Versions tab (proposal v1.15 §4.8, decision 21; generated by tools/workflow-page/screens.mjs).
  The published versions as a list (at 390 px the old table cut its buttons): who, when, what changed; ⋯ per version:
  Show on canvas, Compare with version 3, Restore as draft, Make live… (a confirm dialog: it moves the triggers).
  States: list (default) · menu (version 2's actions open).`,
    h: { pub: true },
    tabs: { sel: "versions" },
    run: {}, edit: {}, runs: {}, versions: { menuState: "menu" },
    canvas: {},
  });
}

// =====================================================================================================================
// W6 · workflow-builder.html — build with the assistant on the same canvas (decisions 8, 20, 27): Assistant · Edit · Steps ·
// History, like the agent builder (#101). The diff is marked on the canvas (New); publishing asks once, in the card.
{
  const states = "needs-you building steps history published";
  Object.assign(ctx, { def: "needs-you", all: words(states) });
  const P = "w6";
  const NEWN = (st) => badge("success", "plus", "New", st);
  const built = "needs-you steps history";
  const marks = {
    sched: { status: { [built]: "added" }, meta: [NEWN(built)] },
    form: { status: { [built]: "added", building: "added" }, meta: [NEWN(`${built} building`)] },
    news: { status: { [built]: "added", building: "added" }, meta: [NEWN(`${built} building`)] },
    check: { status: { [built]: "added", building: "adding" }, meta: [NEWN(built)], notes: [note("Adding…", "building")] },
    send: { status: { [built]: "added" }, meta: [NEWN(built)] },
    notify: { status: { [built]: "added" }, meta: [NEWN(built)] },
  };
  const c = canvas(P, { label: `${WF} canvas, as the assistant builds it`, marks, show: { sched: "-building", send: "-building", notify: "-building" } });
  const LAST = `
            <div class="w6-laststep">
            <button class="oaf-last-step" type="button" data-status="done" data-drawer-show="${P}-v-steps" aria-controls="${P}-p-steps">
              <span class="oaf-last-step__status">${ic("check")}</span>
              <span class="oaf-last-step__text"><span class="oaf-sr-only">Last step done: </span><span${V("building")}>Added “Summarize the week”</span><span${V("needs-you steps history")}>Tried the draft: it stopped before emailing</span><span${V("published")}>Published version 1</span></span>
              <span class="oaf-last-step__time"><span${V("building")}>10:29 AM</span><span${V("needs-you steps history")}>10:31 AM</span><span${V("published")}>10:32 AM</span></span>
              <span class="oaf-last-step__count"><span${V("building")}>3 steps</span><span${V("needs-you steps history")}>7 steps</span><span${V("published")}>8 steps</span><span class="oaf-sr-only">. Show all in Steps</span>${ic("chevron-right")}</span>
            </button>
            </div>`;
  const assistant = {
    id: `${P}-v-assistant`, title: "Assistant", titleId: `${P}-a-title`, live: true,
    raw: `
                <p class="oaf-sr-only" role="status" data-live></p>${LAST}
                <div class="oaf-dock__body w6-scroll">
                  <div class="oaf-conversation">
                    <p class="oaf-msg-user">Every Monday, take Daily news’s summary of the week and email it to the team, but only if there are at least 3 stories. Otherwise just tell me.</p>
                    <span class="oaf-msg-user__meta"><span class="oaf-sr-only">Sent by </span>You · 10:28 AM</span>
                    <article class="oaf-run-card" data-status="running" aria-label="Assistant, working"${V("building")} data-announce="The assistant is building the workflow">
                      <div class="oaf-run-card__header">
                        <span class="oaf-run-status" data-status="running">${ic("loader")}Working</span>
                        <span class="oaf-elapsed oaf-text-caption" data-elapsed="14">14 s</span>
                        <div class="oaf-run-card__actions"><button class="oaf-btn oaf-btn--danger-quiet oaf-btn--sm" type="button">${ic("stop")}Stop</button></div>
                      </div>
                      <p class="oaf-run-card__text">Adding “3 or more stories?”…</p>
                    </article>
                    <article class="oaf-answer" aria-label="Assistant’s answer"${V("-building")}>
                      <p class="w6-who">${ic("assistant")}Assistant · 10:31 AM</p>
                      <div class="oaf-markdown">
                        <p>I built <strong>${WF}</strong>: every Monday at 9:00 AM (or from its form) Daily news sums up the week; with 3 or more stories it emails team@acme.com, otherwise it tells you. Each new step is marked <strong>New</strong> on the canvas.</p>
                        <p>I tried the draft with the week of Dec 7: 5 stories, so it took Yes. The email step needs approval, so the try stopped there and sent nothing. <a href="workflow-runs.html?state=run">View the try</a></p>
                        <p>Shall I publish it, so the schedule turns on?</p>
                      </div>
                    </article>
                    <p class="oaf-msg-user"${V("-building")}>Yes, publish it</p>
                    <span class="oaf-msg-user__meta"${V("-building")}><span class="oaf-sr-only">Sent by </span>You · 10:31 AM</span>
                    <article class="oaf-run-card" data-status="succeeded" aria-label="Assistant, done"${V("published")} data-announce="${WF} published as version 1">
                      <div class="oaf-run-card__header">
                        <span class="oaf-run-status" data-status="succeeded">${ic("circle-check")}Done</span>
                        <span class="oaf-run-card__text oaf-text-caption">Approved by Ana Pérez · 10:32 AM</span>
                      </div>
                      <div class="oaf-markdown"><p>I published <strong>${WF}</strong> as version 1. The schedule is on: the first run is Monday, December 14 at 9:00 AM.</p></div>
                      <div class="oaf-btn-group">
                        <a class="oaf-btn oaf-btn--secondary oaf-btn--sm" href="workflow.html">${ic("play")}Open ${WF}</a>
                      </div>
                    </article>
                  </div>
                </div>
                <div class="oaf-dock__foot">
                  <div class="oaf-composer-dock">
                    <section class="oaf-approval-dock" aria-labelledby="${P}-ap-title"${V("needs-you steps history")} data-announce="The assistant needs you: approve or reject publishing">
                      <div class="oaf-approval-dock__head">
                        <span class="oaf-run-status" data-status="waiting">${ic("hand")}Needs you</span>
                        <span class="oaf-elapsed oaf-text-caption" data-elapsed="4">4 s</span>
                      </div>
                      <h3 class="oaf-approval-dock__title oaf-text-ui" id="${P}-ap-title">Publish ${WF} as version 1?</h3>
                      <p class="oaf-approval-dock__effect">Its schedule turns on (Mondays at 9:00 AM) and others in Acme can run it. It publishes the 6 steps marked New on the canvas.</p>
                      <ul class="oaf-approval-dock__effects">
                        <li>${ic("mail")}Will be able to send email as Acme mail (it asks before each email)</li>
                      </ul>
                      <details class="oaf-approval-dock__details">
                        <summary>${ic("chevron-right")}Why it asks, and add a comment</summary>
                        <div class="oaf-approval-dock__body">
                          <p class="oaf-muted">Publishing always waits for you: it changes what others use and turns on triggers. Changes to the draft and tries never ask: they save on their own and can be undone in Steps.</p>
                          <div class="oaf-field">
                            <label class="oaf-label" for="${P}-ap-c">Comment <span class="oaf-label__opt">(optional)</span></label>
                            <input class="oaf-input" id="${P}-ap-c" placeholder="E.g. publish it, but start next week">
                          </div>
                        </div>
                      </details>
                      <div class="oaf-approval-dock__actions">
                        <button class="oaf-btn oaf-btn--primary" type="button" id="${P}-ap-approve">${ic("check")}Approve</button>
                        <button class="oaf-btn oaf-btn--secondary" type="button">Reject</button>
                      </div>
                    </section>
                    <form class="oaf-composer" aria-label="Message the assistant">
                      <label class="oaf-sr-only" for="${P}-msg">Message the assistant</label>
                      <textarea class="oaf-composer__input" id="${P}-msg" rows="2" placeholder="Ask for a change: “send it on Fridays”, “also post it in the team channel”…" aria-keyshortcuts="Enter Meta+Enter Control+Enter"></textarea>
                      <div class="oaf-composer__bar">
                        <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm" type="button" aria-label="Attach file">${ic("paperclip")}</button>
                        <span class="oaf-composer__context">Assistant</span>
                        <span class="oaf-composer__hint"><kbd class="oaf-kbd">⏎</kbd> Send · <kbd class="oaf-kbd">⇧⏎</kbd> New line</span>
                        <button class="oaf-btn oaf-btn--icon oaf-btn--sm oaf-composer__send" type="submit" aria-label="Send" aria-disabled="true" aria-describedby="${P}-msg-why">${ic("arrow-up")}</button>
                        <span class="oaf-sr-only" id="${P}-msg-why">Write a message to send it.</span>
                      </div>
                    </form>
                  </div>
                </div>`,
  };
  const SH = (st, icon, title, notes, time, k, undo = true, states = "") => `
                  <li class="oaf-step-history__item" data-status="${st}"${V(states)}>
                    <span class="oaf-step-history__icon">${ic(icon)}</span>
                    <div class="oaf-step-history__main">
                      <p class="oaf-step-history__title">${title}</p>${notes ? `
                      <p class="oaf-step-history__note">${notes}</p>` : ""}
                      <p class="oaf-step-history__meta"><span>${st === "running" ? "Working" : "Done"}</span>${k ? `<a class="oaf-link" href="#${P}-n-${k}">Show on canvas<span class="oaf-sr-only">: ${STEPS[k].name}</span></a>` : ""}${undo ? `<button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button">Undo<span class="oaf-sr-only">: ${title.replace(/<[^>]+>/g, "")}</span></button>` : ""}</p>
                    </div>
                    <span class="oaf-step-history__time">${time}</span>
                  </li>`;
  const stepsView = {
    id: `${P}-v-steps`, title: "Steps", titleId: `${P}-s-title`, live: true,
    body: `
                  <p class="oaf-text-ui">What the assistant did</p>
                  <p class="oaf-muted oaf-text-caption"><span${V("building")}>3 steps done · the assistant is still working</span><span${V("needs-you steps history")}>7 steps done · waiting for your approval</span><span${V("published")}>8 steps done · version 1 published</span></p>
                  <ol class="oaf-step-history" aria-label="Assistant steps, first to last">${SH("done", "check", "Created the draft “Weekly newsletter”", "Named from your description.", "10:28 AM", null, false)}${SH("done", "check", "Added “Run with a form”", "Week of · Send to · Focus", "10:28 AM", "form")}${SH("done", "check", "Added “Summarize the week”", "Runs Daily news (Published v3).", "10:29 AM", "news")}${SH("running", "loader", "Adding “3 or more stories?”…", "", "now", "check", false, "building")}${SH("done", "check", "Added “3 or more stories?”", "Yes: 3 or more stories.", "10:30 AM", "check", true, "-building")}${SH("done", "check", "Added “Email the newsletter” and “Tell Ana”", "Email needs approval: it acts outside OAF.", "10:30 AM", "send", true, "-building")}${SH("done", "check", "Added “Every Monday at 9:00 AM”", "Turns on when published.", "10:30 AM", "sched", true, "-building")}${SH("done", "check", "Tried the draft", "Week of Dec 7: Yes; stopped before emailing (needs approval).", "10:31 AM", "send", false, "-building")}${SH("done", "check", "Published version 1", "Approved by Ana Pérez.", "10:32 AM", null, false, "published")}
                  </ol>`,
  };
  const historyView = {
    id: `${P}-v-history`, title: "History", titleId: `${P}-h-title`,
    body: `
                  <p class="oaf-text-ui">Your conversations about ${WF}</p>
                  <ul class="oaf-list" aria-label="Conversations with the assistant, newest first">
                    <li class="oaf-list__row"><div class="oaf-list__main"><a class="oaf-list__title" href="workflow-builder.html" aria-current="page">Every Monday, take Daily news’s summary…</a><p class="oaf-list__meta">Today 10:28 AM · this conversation</p></div></li>
                    <li class="oaf-list__row"><div class="oaf-list__main"><span class="oaf-list__title">Send it on Fridays too?</span><p class="oaf-list__meta">Dec 3 · no changes made</p></div></li>
                  </ul>`,
  };
  const sel = "assistant";
  const tab = (t, views, st) => ({ ...t, selected: t.key === sel, states: st, views });
  const html = `${head({
    comment: `  W6 · workflow-builder.html — build a workflow with the assistant (proposal v1.15 §4.8, decisions 8, 20, 27; generated by
  tools/workflow-page/screens.mjs). The old builder had three panes (chat · log · the embedded editor, ~3,000 px tall,
  the canvas under an approval card). Now it is the workflow page's canvas with ONE right panel, Assistant · Edit ·
  Steps · History, exactly like the agent builder (#101): Assistant holds the last-step line (it opens Steps), the
  conversation, and the approval dock above the composer; Edit is the same Edit tab as the workflow page (one
  component); Steps is what the assistant did in this conversation, each step with Show on canvas and Undo, never a
  pane or a modal (decision 20); History is your conversations about this workflow. The diff is on the canvas: every
  step the assistant added says New. Approvals follow decision 8: drafts and tries never ask; publishing asks once, in
  the card (no second "Are you sure?" dialog), listing external effects one per line.
  States: needs-you (default) · building · steps · history · published. Story: the workflow's first day (version 1).`,
    title: `${WF} · Build with the assistant · OAF`, state: "needs-you", states, style: `${STYLE}
    .w6-laststep { padding: var(--oaf-space-inset-sm) var(--oaf-space-inset-md); border-bottom: var(--oaf-border-width) solid var(--oaf-color-border); }
    .w6-scroll { flex-direction: column-reverse; }
    .w6-who { display: flex; align-items: center; gap: var(--oaf-space-inline-sm); color: var(--oaf-color-fg-muted); font-size: var(--oaf-text-caption-size); line-height: var(--oaf-text-caption-line); }`,
  })}${wfShell()}

    <div class="oaf-main">
      <main id="main" class="oaf-canvas" tabindex="-1">${panel({
        id: `${P}-panel`, P, label: `${WF} panel`, closeHref: "workflow-builder.html?drawer=closed",
        identity: identityOf(P, { draft: "-published", v1: "published", needs: "needs-you steps history", saved: { "-building": "Saved · 3 s ago", building: "busy" }, publish: "building", draftMenu: "-published" }),
        flags: FLAGS.needs("needs-you steps history"),
        tabs: [
          tab({ key: "assistant", label: "Assistant", icon: "assistant", shortcut: "A" }, [assistant]),
          tab({ key: "edit", label: "Edit", icon: "pencil" }, editViews(P, {})),
          tab({ key: "steps", label: "Steps", icon: "list", shortcut: "S" }, [stepsView], "steps"),
          tab({ key: "history", label: "History", icon: "versions", shortcut: "H" }, [historyView], "history"),
        ],
      })}
${stage({ P, title: `${WF} canvas`, live: true, tools: `${ADD_STEP(P)}${LIST_SWITCH(null)}`, graph: c.graph, outline: c.outline })}
      </main>
    </div>${foot()}`;
  out("workflow-builder.html", html);
}
console.log("workflow screens written");
