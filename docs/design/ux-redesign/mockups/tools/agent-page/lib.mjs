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

// ---- shell: copied from _shell.html at generation time (the shell worker owns it), immersive
export function shell() {
  const s = read(`${ROOT}/screens/_shell.html`);
  return between(s, '<div class="oaf-shell-float">', "</aside>");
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

// ---- floating bar
// views: [{ states, roles, current, panel, inView: { use|edit|runs|versions: view id }, tabs: { edit: tab id }, open,
// noEdit }] one nav per group. v1.8: a view the page holds opens in the ONE right container (data-drawer-view); the
// others are links to the page that holds it (in the product, one page). mock.js keeps aria-current on the view shown.
const VIEWS = [
  ["use", "agent-use.html", "conversation", "Use"],
  ["edit", "agent-edit.html", "pencil", "Edit"],
  ["runs", "agent-anatomy.html?state=runs", "runs", "Runs"],
  ["versions", "agent-anatomy.html?state=versions", "versions", "Versions"],
];
export function views(groups, P) {
  return groups
    .map(
      (g) => `
        <nav class="oaf-segmented oaf-canvas__views" aria-label="Agent views"${vis(g.states)}${g.roles ? roles(g.roles) : ""}>${VIEWS.filter(([k]) => !(g.noEdit && k === "edit"))
          .map(([k, href, icon, label]) => {
            const v = g.inView?.[k];
            const drawer = v ? ` data-drawer-open="${g.panel}" data-drawer-view="${v}" aria-controls="${g.panel}" aria-expanded="${!!g.open && g.current === k}"${g.tabs?.[k] ? ` data-drawer-tab="${g.tabs[k]}"` : ""}` : "";
            return `
          <a class="oaf-segmented__item" href="${href}"${g.current === k ? ' aria-current="page"' : ""}${drawer}${k === "edit" && !g.noEdit && !g.roles ? roles("-viewer") : ""}>${ic(icon)}${label}</a>`;
          })
          .join("")}
        </nav>`,
    )
    .join("");
}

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

export function bar({ badges, viewsHtml, end = "", more, moreRaw }) {
  return `
        <!-- Floating bar (COMPONENTS.md § Canvas): back · name + status/version · views · status + the one primary · ⋯ -->
        <header class="oaf-canvas__bar">
          <a class="oaf-btn oaf-btn--ghost oaf-btn--icon" href="agents.html" aria-label="Back to Agents">${ic("arrow-left")}</a>
          <div class="oaf-canvas__title">
            <h1 class="oaf-canvas__name">Daily news</h1>
            ${badges}
          </div>${viewsHtml}
          <div class="oaf-canvas__end">${end}</div>
${moreRaw ?? `
          <div class="oaf-canvas__more">${more}
          </div>`}
        </header>`;
}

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

// ---- the ONE right container (v1.5 drawer, v1.7 tabs, v1.8 views). Everything that opens beside the diagram is a view
// of it: Use, the draft (tabs Edit | Try draft), Runs, Versions, a run, a node's read-only details.
// c: { id, noun, closeHref, closed, pristine (no ribbon until it opens), openStates, current (view id), views: [view] }
// view: { id, label, icon, title, titleId, titleSr, headExtra (the tablist), actions, back: { view, label, state },
//   parent (bar view that stays current), viewStates, stateTarget, live, body, foot, panels: [{ id, tab, body, foot,
//   live, selected }], bodyLabel }
export function container(c) {
  const cur = c.views.find((v) => v.id === c.current) ?? c.views[0];
  const tools = `
                <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm" type="button" data-drawer-size aria-pressed="false" aria-label="Wide panel">${ic("maximize")}</button>
                <a class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm" href="${c.closeHref ?? "#"}" data-drawer-close aria-label="Close ${c.noun}" aria-keyshortcuts="Escape">${ic("x")}</a>`;
  const body = (b) => `${b.live ? `
              <p class="oaf-sr-only" role="status" data-live></p>` : ""}
              <div class="oaf-dock__body"${b.bodyLabel ? ` tabindex="0" aria-label="${b.bodyLabel}"` : ""}>${b.body}
              </div>${b.foot ? `
              <div class="oaf-dock__foot">${b.foot}
              </div>` : ""}`;
  const view = (v) => {
    const back = v.back
      ? `
              <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm oaf-dock__back" type="button" data-drawer-show="${v.back.view}"${v.back.state ? ` data-set-state="${v.back.state}"` : ""} aria-label="Back to ${v.back.label}">${ic("arrow-left")}</button>`
      : "";
    const attrs = [
      v.label && ` data-label="${v.label}"`,
      v.icon && ` data-icon="${v.icon}"`,
      v.parent && ` data-parent="${v.parent}"`,
      v.viewStates && ` data-view-states="${v.viewStates}"`,
      v.stateTarget && ` data-state-target="${v.stateTarget}"`,
      v.live && !v.panels && " data-live-scope",
      v === cur ? "" : " hidden",
    ].filter(Boolean).join("");
    return `
          <div class="oaf-dock__view" id="${v.id}"${attrs}>
            <header class="oaf-dock__head">${back}
              ${v.headExtra || v.back ? "" : ic(v.icon)}
              <h2 class="oaf-dock__title${v.titleSr ? " oaf-sr-only" : ""}" id="${v.titleId}" tabindex="-1">${v.title}</h2>${v.headExtra ?? ""}
              <div class="oaf-dock__actions">${v.actions ?? ""}${tools}
              </div>
            </header>
            <div class="oaf-dock__content">${v.panels ? v.panels.map((p) => `
              <div class="oaf-dock__panel" role="tabpanel" id="${p.id}" aria-labelledby="${p.tab}"${p.live ? " data-live-scope" : ""}${p.selected ? "" : " hidden"}>${body(p).replace(/\n {14}/g, "\n                ")}
              </div>`).join("") : body(v)}
            </div>
          </div>`;
  };
  const sel = cur.panels?.find((p) => p.selected);
  const handle = sel ? { label: sel.tabLabel, icon: sel.tabIcon } : { label: cur.label, icon: cur.icon };
  return `
        <section class="oaf-dock oaf-dock--drawer" id="${c.id}" aria-labelledby="${cur.titleId}"${c.closed ? " data-closed" : ""}${c.openStates ? ` data-open-states="${c.openStates}"` : ""}>${c.views.map(view).join("")}
        </section>
        <button class="oaf-dock__handle" type="button" data-drawer-open="${c.id}" aria-controls="${c.id}" aria-expanded="${!c.closed}"${c.pristine ? " hidden" : ""}><span class="oaf-icon" data-icon="${handle.icon}" data-handle-icon aria-hidden="true"></span><span data-handle-label>${handle.label}</span>${ic("chevron-left")}</button>`;
}
