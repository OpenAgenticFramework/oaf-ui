// Shared helpers for the agent page generator (phase 2a). See README.md in this folder.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(HERE, "../..");
// pre-round pages: the content source (answer, thread, banners, form) the generator lifts blocks from
export const ORIG = resolve(HERE, "source");
export const read = (p) => readFileSync(p, "utf8");
export const between = (s, a, b, { incl = true, from = 0 } = {}) => {
  const i = s.indexOf(a, from);
  if (i < 0) throw new Error("marker not found: " + a.slice(0, 60));
  const j = s.indexOf(b, i + a.length);
  if (j < 0) throw new Error("end marker not found: " + b.slice(0, 60));
  return incl ? s.slice(i, j + b.length) : s.slice(i + a.length, j);
};

// ---- page context: default state + all states (for hidden + data-status fill)
export const ctx = { def: "", all: [], defRole: "" };
export const matchList = (list, v) => {
  const items = list.split(/\s+/).filter(Boolean);
  const neg = items.filter((i) => i.startsWith("-")).map((i) => i.slice(1));
  return neg.length ? !neg.includes(v) : items.includes(v);
};
export const vis = (states) => (states ? ` data-states="${states}"${matchList(states, ctx.def) ? "" : " hidden"}` : "");
export const roles = (r) => (r ? ` data-roles="${r}"${matchList(r, ctx.defRole) ? "" : " hidden"}` : "");
export const ic = (n, md) => `<span class="oaf-icon${md ? " oaf-icon--md" : ""}" data-icon="${n}" aria-hidden="true"></span>`;
export const step = (n, st) => `<span class="oaf-diagram__step"${vis(st)}><span class="oaf-sr-only">Step </span>${n}</span>`;
export const badge = (tone, icon, text, st, outline) =>
  `<span class="oaf-badge${outline ? " oaf-badge--outline" : ""}"${tone ? ` data-tone="${tone}"` : ""}${vis(st)}>${ic(icon)}${text}</span>`;
export const rs = (status, icon, text, st) => `<span class="oaf-run-status" data-status="${status}"${vis(st)}>${ic(icon)}${text}</span>`;
export const note = (text, st) => `<span class="oaf-diagram__note"${vis(st)}>${text}</span>`;

// status map {"a b": "succeeded"} -> attributes; states not listed get "none" when the HTML default has a status
export function statusAttrs(map = {}) {
  if (map.__all) return ` data-status="${map.__all}"`;
  const per = {};
  for (const [k, v] of Object.entries(map)) for (const s of k.split(/\s+/)) per[s] = v;
  if (!Object.keys(per).length) return "";
  const d = per[ctx.def];
  const parts = [];
  for (const s of ctx.all) {
    if (per[s] && per[s] !== d) parts.push(`${s}:${per[s]}`);
    else if (!per[s] && d) parts.push(`${s}:none`);
  }
  return (d ? ` data-status="${d}"` : "") + (parts.length ? ` data-status-by-state="${parts.join(" ")}"` : "");
}

// ---- diagram: graph + outline from one data source
// node: { key, icon, name, kind, account, status, meta:[html], notes:[html], actions:[html], show, href }
// mode: "link" (v1.8: every node is a link into the right container: its field in Edit, or its read-only details;
// href(n) overrides node.href), "text" (no link)
export function diagram(data, P, { mode, label, href, hint }) {
  const hrefOf = (n) => (href ? href(n) : n.href);
  const open = (n, tag = "graph") => {
    const id = tag === "graph" ? ` id="${P}-n-${n.key}"` : "";
    const cls = tag === "graph" ? "oaf-diagram__open" : "oaf-list__title";
    if (mode === "link" && hrefOf(n)) return `<a class="${cls}" href="${hrefOf(n)}"${id}>${n.name}</a>`;
    return `<span class="${cls}"${id}>${n.name}</span>`;
  };
  const account = (n) => (n.account ? `<span class="oaf-diagram__account">${ic("connections")}<span><span class="oaf-sr-only">Account: </span>${n.account}</span></span>` : "");
  const meta = (n) => (n.meta ?? []).join("");
  const join = (a) => (a ?? []).join("");
  const actions = (n) => (n.actions ?? []).map((a) => `<span class="oaf-diagram__actions"${vis(a.states)}>${a.html}</span>`).join("");
  const facetOpen = (f) => {
    const inner = `${ic(f.icon)}
                  <span class="oaf-diagram__facet-text"><span class="oaf-diagram__facet-label">${f.label}</span>${f.values.map((v) => `<span class="oaf-diagram__facet-value"${vis(v.states)}>${v.text}</span>`).join("")}</span>
                  <span class="oaf-diagram__meta">${meta(f)}</span>${join(f.notes)}`;
    if (mode === "link" && hrefOf(f)) return `<a class="oaf-diagram__facet" href="${hrefOf(f)}" id="${P}-f-${f.key}"${statusAttrs(f.status)}>${inner}</a>`;
    return `<span class="oaf-diagram__facet" id="${P}-f-${f.key}"${statusAttrs(f.status)}>${inner}</span>`;
  };
  const stages = data.stages;
  // v1.9: run path per state for the edge layer (mock.js): "state|state:a>b,b>c* …"
  const flowAttr = data.flow
    ? ` data-flow-by-state="${Object.entries(data.flow).map(([k, v]) => `${k.trim().split(/\s+/).join("|")}:${v}`).join(" ")}"`
    : "";
  let g = `<section class="oaf-diagram" aria-label="${label}"${flowAttr}>
    <p class="oaf-sr-only">Read it left to right: inputs, agent, capabilities and output.${mode === "text" ? "" : ` ${hint ?? "Each item opens its settings."}`}</p>
    <ol class="oaf-diagram__stages">`;
  stages.forEach((st, i) => {
    g += `
      <li class="oaf-diagram__stage" aria-labelledby="${P}-st-${st.key}">
        <h3 class="oaf-diagram__stage-title" id="${P}-st-${st.key}"><span class="oaf-sr-only">${i + 1} of 4: </span>${st.title} ${st.count != null ? `<span class="oaf-diagram__stage-count">${st.count}</span>` : ""}</h3>
        <ol class="oaf-diagram__nodes">`;
    for (const n of st.nodes) {
      if (n.agent) {
        g += `
          <li class="oaf-diagram__slot" data-node="${n.key}"${vis(n.show)}>
            <div class="oaf-diagram__node oaf-diagram__node--agent"${statusAttrs(n.status)}>
              <div class="oaf-diagram__head">
                <span class="oaf-diagram__icon">${ic(n.icon)}</span>
                <span class="oaf-diagram__body">
                  ${open(n)}
                  <span class="oaf-diagram__kind">${n.kind}</span>
                  <span class="oaf-diagram__meta">${meta(n)}</span>${join(n.notes)}
                </span>
              </div>
              <ul class="oaf-diagram__facets" aria-label="Agent parts">${n.facets.map((f) => `
                <li>${facetOpen(f)}</li>`).join("")}
              </ul>
            </div>
          </li>`;
      } else {
        g += `
          <li class="oaf-diagram__slot" data-node="${n.key}"${vis(n.show)}>
            <div class="oaf-diagram__node"${statusAttrs(n.status)}>
              <span class="oaf-diagram__icon">${ic(n.icon)}</span>
              <span class="oaf-diagram__body">
                ${open(n)}
                <span class="oaf-diagram__kind">${n.kind}</span>${account(n)}
                <span class="oaf-diagram__meta">${meta(n)}</span>${join(n.notes)}${actions(n)}
              </span>
            </div>
          </li>`;
      }
    }
    for (const gh of st.ghosts ?? [])
      g += `
          <li class="oaf-diagram__slot oaf-diagram__slot--ghost"${vis(gh.states)}><button class="oaf-diagram__ghost" type="button"${gh.href ? ` data-href="${gh.href}"` : ""}>${ic("plus")}${gh.text}</button></li>`;
    g += `
        </ol>
      </li>`;
  });
  g += `
    </ol>
  </section>`;

  // outline: same content as headed lists
  let o = `<div class="oaf-diagram-outline">
        <p class="oaf-diagram-outline__flow">The flow goes in this order: an input starts the agent, the agent uses its capabilities, and the answer goes to the output.</p>`;
  stages.forEach((st, i) => {
    o += `
        <section class="oaf-diagram-outline__stage" aria-labelledby="${P}-ol-${st.key}">
          <h3 class="oaf-diagram-outline__title oaf-h3" id="${P}-ol-${st.key}">${i + 1}. ${st.title} ${st.count != null ? `<span class="oaf-diagram__stage-count oaf-muted oaf-text-caption">${st.count}</span>` : ""}</h3>
          <ul class="oaf-list">`;
    const row = (n, kind, metaHtml, notes, acts) => `
            <li class="oaf-list__row"${statusAttrs(n.status)}${vis(n.show)}>
              <span class="oaf-diagram__icon">${ic(n.icon)}</span>
              <div class="oaf-list__main">
                ${open(n, "outline")}
                <p class="oaf-list__meta">${kind}</p>${notes}${acts}
              </div>
              <div class="oaf-list__side oaf-diagram__meta">${metaHtml}</div>
            </li>`;
    for (const n of st.nodes) {
      if (n.agent) {
        o += row(n, n.kind, meta(n), join(n.notes), "");
        for (const f of n.facets) {
          const fv = f.values.map((v) => `<span${vis(v.states)}>${v.text}</span>`).join("");
          o += row({ ...f, name: f.label, show: undefined }, fv, meta(f), join(f.notes), "");
        }
      } else {
        const kind = `${n.kind}${n.account ? ` · <span class="oaf-sr-only">Account: </span>${n.account}` : ""}`;
        o += row(n, kind, meta(n), join(n.notes), actions(n));
      }
    }
    if (!st.nodes.length) o += `
            <li class="oaf-list__row"><div class="oaf-list__main"><p class="oaf-list__meta"><span>Nothing yet</span></p></div></li>`;
    o += `
          </ul>
        </section>`;
  });
  o += `
      </div>`;
  return { graph: g, outline: o };
}

// ---- shell: copied from _shell.html at generation time (the shell worker owns it), immersive. v1.13: in immersive views
// the floating menu button becomes the Menu ribbon on the left edge (MENU_RIBBON; the builder carries the same markup)
export const MENU_RIBBON = `<!-- v1.13 the Menu ribbon: the nav drawer's button as a tab on the LEFT edge, level with the drawer's × and with the
         panel's ribbon on the right edge (--oaf-shell-ribbon-top). Its name is its word. -->
    <button class="oaf-shell-ribbon" type="button" data-nav-toggle aria-expanded="false" aria-controls="oaf-drawer"><span class="oaf-icon" data-icon="menu" aria-hidden="true"></span><span class="oaf-shell-ribbon__label">Menu</span><span class="oaf-icon" data-icon="chevron-right" aria-hidden="true"></span></button>`;
export function shell() {
  const s = read(`${ROOT}/screens/_shell.html`);
  const float = between(s, '<div class="oaf-shell-float">', "</div>");
  return between(s, '<div class="oaf-shell-float">', "</aside>").replace(float, MENU_RIBBON);
}

export function head({ comment, title, state, states, metas = "", style = "" }) {
  return `<!doctype html>
<!--
${comment}
-->
<html lang="en" data-theme="dark" data-state="${state}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <meta name="oaf-states" content="${states}">${metas}
  <link rel="stylesheet" href="../tokens/tokens.css">
  <link rel="stylesheet" href="../components/components.css">
  <script src="mock.js" defer></script>${style ? `
  <style>
    /* layout only */
${style}
  </style>` : ""}
</head>
<body>
  <a class="oaf-skip-link" href="#main">Skip to content</a>

  <div class="oaf-app" data-shell="immersive">
    <!-- ===== Shell (copied from _shell.html). Immersive: the diagram is the whole view; the floating menu button
         opens the drawer over it. ===== -->
    `;
}

export const foot = (after = "") => `
  </div>
${after}
  <div class="oaf-toast-region" role="status" aria-live="polite"></div>
</body>
</html>
`;

// ---- v1.12 the panel's identity (team decision: the PANEL variant adopted; the chip and ?variant= are gone): the page
// header lives at the top of the right panel, above its tabs. v1.13: the badges moved up beside ⋯ (a row saved):
//   1  [h1 the agent's name, ≤ 2 lines] ··· status / version badges · ⋯ | wide · ×   (mobile peek: × → expand)
//   2  [save state] ······························· the one primary (Publish)   (only while there is a draft)
// The name is clamped to two lines; its full text stays the h1's content (its accessible name) and its title. The
// panel starts OPEN on entry, so the identity, status, save state and Publish are in view from the first paint;
// closed, the h1 stays in the accessibility tree (visually hidden) and the ribbon carries the essential state (flags).
// id: { name = "Daily news" (html; title = its words), badges, save, publish, more }; actions: the panel's own controls
export function identity({ name = "Daily news", badges = "", save = "", publish = "", more = "" }, actions = "") {
  const title = name.includes("<") ? "Daily news" : name; // a per-state name sets its title through mock.js
  return `
            <div class="oaf-dock__identity">
              <div class="oaf-dock__id-row">
                <div class="oaf-dock__heading">
                  <h1 class="oaf-dock__name" title="${title}" data-title-from-text>${name}</h1>
                </div>${badges ? `
                <div class="oaf-dock__status">
                  ${badges}
                </div>` : ""}
                <div class="oaf-dock__more">${more}
                </div>${actions}
              </div>${save || publish ? `
              <div class="oaf-dock__draft">${save ? `
                <div class="oaf-dock__save">${save}
                </div>` : ""}${publish ? `
                <div class="oaf-dock__publish">${publish}
                </div>` : ""}
              </div>` : ""}
            </div>`;
}
// v1.13: "Unpublished changes" in the head: the short word on screen (like the ribbon's flag), the whole phrase in its
// text for screen readers and in its title, so the badges fit stacked beside the name in the 336 px panel
export const UNPUBLISHED = (st) =>
  `<span class="oaf-badge" data-tone="warning" title="Unpublished changes"${vis(st)}>${ic("pencil")}Unpublished<span class="oaf-sr-only"> changes</span></span>`;
// ---- v1.12 ribbon flags: what must not hide while the panel is closed (Unpublished changes, Needs you, a problem). One
// short label each, with its icon (never colour alone); 960–1279 px icon-only, the words stay in the ribbon's name.
// flag: { tone, icon, text, sr (rest of the words, screen readers), states }. The ribbon's name: “Chat (Unpublished changes)”
export const flag = ({ tone, icon, text, sr = "", states }) =>
  `<span class="oaf-dock__flag oaf-badge"${tone ? ` data-tone="${tone}"` : ""}${vis(states)}>${ic(icon)}<span class="oaf-sr-only">(${text}${sr ? ` ${sr}` : ""})</span><span class="oaf-dock__flag-text" aria-hidden="true">${text}</span></span>`;

export const AGENT_MENU = (id, { draft = false, viewer = false, open = false } = {}) => `
          <span class="oaf-menu-anchor">
            <button class="oaf-btn oaf-btn--ghost oaf-btn--icon" type="button" aria-haspopup="menu" aria-expanded="${open}" aria-controls="${id}" aria-label="More actions for Daily news">${ic("more")}</button>
            <div class="oaf-menu" id="${id}" role="menu" aria-label="More actions for Daily news"${open ? "" : " hidden"}>
              <button class="oaf-menu__item" role="menuitem" type="button">${ic("info")}Explain</button>${viewer ? "" : `
              <a class="oaf-menu__item" role="menuitem" href="builder.html?state=diagram-review">${ic("assistant")}Change with the assistant</a>
              <button class="oaf-menu__item" role="menuitem" type="button">${ic("copy")}Copy</button>${draft ? "" : `
              <button class="oaf-menu__item" role="menuitem" type="button">${ic("ban")}Unpublish</button>`}
              <hr class="oaf-menu__sep">
              <button class="oaf-menu__item oaf-menu__item--danger" role="menuitem" type="button">${ic("trash")}${draft ? "Delete draft" : "Delete"}</button>`}
            </div>
          </span>`;

export function stage({ P, title, live = false, tools = "", graph, outline }) {
  return `
        <!-- The main component: the diagram (the outline below 600 px, or with "View as list") -->
        <section class="oaf-diagram-view oaf-canvas__stage" aria-labelledby="${P}-stage-title"${live ? " data-live-scope" : ""}>
          <h2 class="oaf-sr-only" id="${P}-stage-title">${title}</h2>${live ? `
          <p class="oaf-sr-only" role="status" data-live></p>` : ""}
          <div class="oaf-canvas__tools">${tools}
          </div>
          <div class="oaf-diagram-view__body">
            <div class="oaf-diagram-view__content">
              <div class="oaf-diagram-view__graph">
${graph}
              </div>
              <div class="oaf-diagram-view__outline">
${outline}
              </div>
            </div>
          </div>
        </section>`;
}

export const LIST_SWITCH = (outlineState) =>
  outlineState
    ? `
            <label class="oaf-switch-row oaf-diagram-view__as-list"${vis("-" + outlineState)}><input class="oaf-switch" type="checkbox" role="switch">View as list</label>
            <label class="oaf-switch-row oaf-diagram-view__as-list"${vis(outlineState)}><input class="oaf-switch" type="checkbox" role="switch" checked>View as list</label>
            <label class="oaf-switch-row oaf-diagram-view__as-graph"><input class="oaf-switch" type="checkbox" role="switch">View diagram</label>`
    : `
            <label class="oaf-switch-row oaf-diagram-view__as-list"><input class="oaf-switch" type="checkbox" role="switch">View as list</label>
            <label class="oaf-switch-row oaf-diagram-view__as-graph"><input class="oaf-switch" type="checkbox" role="switch">View diagram</label>`;

// ---- v1.11 the ONE right panel with tabs: Chat · Edit · Runs · Versions (team decision). Each tab is a tabpanel holding
// its own view and the drill-ins it opens (Runs → a run; Chat → a node's details for viewers), all mounted so each tab
// keeps its state. × / Esc close the whole panel from any tab; the ribbon is named after the last tab and reopens it.
// c: { id, P, label, closed, openStates, identity (identity()'s fields), flags (flag() html, the ribbon), tabs: [tab] }
// v1.12: open on entry (closed only with ?drawer=closed or a person's ×/Esc); the identity sits above the tabs.
// peekOnEntry: below 600 px the sheet starts as its peek (entering an agent: agent-diagram, agent-anatomy)
// tab: { key, label, icon, key letter `shortcut`, attrs (data-states / data-roles), states (data-tab-states), selected,
//        views: [view] }
// view: { id, title, titleId, icon, back: { view, label, state }, viewStates, stateTarget, live, tools, body, foot, raw }
//   the first view of a tab is its own (an sr-only h2); the others are drill-ins (a subhead: back · icon · h2)
export const TAB_SHORTCUT = { chat: "C", edit: "E", runs: "R", versions: "V", assistant: "A" };
export function panel(c) {
  const sel = c.tabs.find((t) => t.selected) ?? c.tabs[0];
  // the panel's own controls: wide/narrow, close; below 600 px, closed = the peek, and "expand" takes ×'s place
  const actions = `
                <div class="oaf-dock__actions">
                  <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm" type="button" data-drawer-size aria-pressed="false" aria-label="Wide panel">${ic("maximize")}</button>
                  <a class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm oaf-dock__close" href="${c.closeHref ?? "#"}" data-drawer-close aria-label="Close panel" aria-keyshortcuts="Escape">${ic("x")}</a>
                  <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm oaf-dock__expand" type="button" data-drawer-open="${c.id}" aria-controls="${c.id}" aria-expanded="${!c.closed}"><span class="oaf-sr-only">Open </span><span class="oaf-sr-only" data-handle-label>${sel.label}</span>${ic("chevron-down")}</button>
                </div>`;
  const body = (b) => `${b.live ? `
                <p class="oaf-sr-only" role="status" data-live></p>` : ""}${b.tools ? `
                <div class="oaf-dock__body">
                <div class="oaf-dock__tools">${b.tools}
                </div>${b.body}
                </div>` : `
                <div class="oaf-dock__body">${b.body}
                </div>`}${b.foot ? `
                <div class="oaf-dock__foot">${b.foot}
                </div>` : ""}`;
  const view = (v, i) => {
    const attrs = [
      v.viewStates && ` data-view-states="${v.viewStates}"`,
      v.stateTarget && ` data-state-target="${v.stateTarget}"`,
      v.live && " data-live-scope",
      i ? " hidden" : "",
    ].filter(Boolean).join("");
    const head = i
      ? `
                <header class="oaf-dock__subhead">${v.back ? `
                  <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm oaf-dock__back" type="button" data-drawer-show="${v.back.view}"${v.back.state ? ` data-set-state="${v.back.state}"` : ""} aria-label="Back to ${v.back.label}">${ic("arrow-left")}</button>` : ""}
                  ${ic(v.icon)}
                  <h2 class="oaf-dock__title" id="${v.titleId}" tabindex="-1">${v.title}</h2>
                </header>`
      : `
                <h2 class="oaf-sr-only" id="${v.titleId}">${v.title}</h2>`;
    return `
              <div class="oaf-dock__view" id="${v.id}"${attrs}>${head}${v.raw ?? body(v)}
              </div>`;
  };
  const tabEl = (t) => {
    const on = t === sel;
    const k = t.shortcut ?? TAB_SHORTCUT[t.key];
    return `
                <button class="oaf-tab" type="button" role="tab" id="${c.P}-tab-${t.key}" aria-controls="${c.P}-p-${t.key}" aria-selected="${on}" tabindex="${on ? 0 : -1}" data-label="${t.label}"${k ? ` data-shortcut="Key${k}" aria-keyshortcuts="Alt+Shift+${k}"` : ""}${t.states ? ` data-tab-states="${t.states}"` : ""}${t.attrs ?? ""}>${ic(t.icon)}<span class="oaf-tab__label">${t.label}</span></button>`;
  };
  const panelEl = (t) => `
            <div class="oaf-dock__panel" role="tabpanel" id="${c.P}-p-${t.key}" aria-labelledby="${c.P}-tab-${t.key}"${t === sel ? "" : " hidden"}>${t.views.map(view).join("")}
            </div>`;
  const k = sel.shortcut ?? TAB_SHORTCUT[sel.key];
  return `
        <section class="oaf-dock oaf-dock--drawer" id="${c.id}" aria-label="${c.label}"${c.closed ? " data-closed" : ""}${c.openStates ? ` data-open-states="${c.openStates}"` : ""}${c.peekOnEntry ? " data-peek-on-entry" : ""}>
          <header class="oaf-dock__head">${identity(c.identity ?? {}, actions)}
            <div class="oaf-tabs oaf-dock__tabs" role="tablist" aria-label="${c.label}">${c.tabs.map(tabEl).join("")}
            </div>
          </header>
          <div class="oaf-dock__content">${c.tabs.map(panelEl).join("")}
          </div>
        </section>
        <button class="oaf-dock__handle" type="button" data-drawer-open="${c.id}" aria-controls="${c.id}" aria-expanded="${!c.closed}"${k ? ` aria-keyshortcuts="Alt+Shift+${k}"` : ""}><span class="oaf-icon" data-icon="${sel.icon}" data-handle-icon aria-hidden="true"></span><span data-handle-label>${sel.label}</span>${ic("chevron-left")}${c.flags ? `<span class="oaf-dock__flags">${c.flags}</span>` : ""}</button>`;
}
