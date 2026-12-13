// Generates the agent page screens (phase 2a; v1.8 one right container): agent-diagram, agent-use, agent-edit,
// agent-anatomy. node screens.mjs  (reads the pre-round originals from ./source for the conversation, form and panels)
//
// v1.8 (team decision): everything that opens beside the diagram is a VIEW of the one right container (the drawer with
// the edge ribbon): Use (the conversation), the draft (tabs Edit | Try draft), Runs, Versions, a run, a node's read-only
// details. The floating bar picks the view (one view per bar choice, no extra tabs: the bar already is the view switch).
// A node opens the Edit tab on its own field (editors) or its read-only details (Use, viewers); × / Esc go back to it.
import { writeFileSync } from "node:fs";
import { ROOT, ORIG, read, between, ctx, vis, roles, ic, badge, rs, diagram, shell, head, foot, views, AGENT_MENU, bar, stage, LIST_SWITCH, container } from "./lib.mjs";
import { published, EMPTY, v4Draft } from "./data.mjs";

// vis() and roles() may both hide one element: keep a single `hidden` attribute per tag
const dedupeHidden = (html) => html.replace(/<[a-z][^<>]*>/g, (tag) => { let n = 0; return tag.replace(/\shidden(?=[\s>])/g, (m) => (n++ ? "" : m)); });
const out = (name, html) => writeFileSync(`${ROOT}/screens/${name}`, dedupeHidden(html));
const PUB = (st) => `<span class="oaf-badge" data-tone="success"${vis(st)}>${ic("dot")}Published v3</span>`;
const RO = (st, role) => `<span class="oaf-badge oaf-badge--outline"${st ? vis(st) : ""}${role ? roles(role) : ""}>${ic("eye")}Read-only</span>`;
const strip = (h) => h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const main = (inner) => `${shell()}

    <div class="oaf-main">
      <main id="main" class="oaf-canvas" tabindex="-1">${inner}
      </main>
    </div>`;

// =====================================================================================================================
// Shared pieces
// ---------------------------------------------------------------------------------------------------------------------
// node → its field in the Edit form (the form IS the settings; no second panel)
const FIELD = {
  conv: "#c4-triggers", sched: "#c4-triggers", hook: "#c4-triggers", api: "#c4-triggers", wf: "#c4-triggers",
  agent: "#c4-name", instr: "#c4-instr", know: "#c4-instr", model: "#c4-model", memory: "#c4-mem", limits: "#c4-adv",
  search: "#c4-t-search", files: "#c4-t-files", email: "#c4-t-email", child: "#c4-t-child", format: "#c4-adv", dest: "#c4-adv",
};
const toField = (n) => FIELD[n.key];
// what each part does, in one sentence (the read-only details)
const ABOUT = {
  conv: "People start a run by sending it a message in Use.",
  sched: "Starts a run every day at 8:00 AM, Europe/Madrid time.",
  api: 'Code starts runs with <code class="oaf-mono">startRun</code>.',
  wf: "The “Weekly newsletter” workflow calls it on Mondays.",
  agent: "Reads the instructions, picks its tools and writes the answer.",
  instr: "Only people who can edit Daily news see the full instructions; this is their summary.",
  model: "Acme’s default model: if Acme changes it, this agent follows.",
  memory: "Each message stands on its own.",
  limits: "A run stops after 5 minutes or 20 steps.",
  search: "Searches the web. Read-only: it changes nothing outside OAF.",
  know: "11 trusted outlets, added to the instructions.",
  files: "Lists files in Acme files. Read-only.",
  email: 'Sends email outside OAF (<code class="oaf-mono">side_effect: external</code>), so it always asks first. An admin can make this stricter, never turn it off.',
  child: "Hands a topic to the agent “Research a topic” (Published v1) and uses its answer.",
  format: "Answers as markdown: headings, lists and links.",
  dest: "Replies to whoever started the run: the conversation, the API or the workflow.",
};
const detailId = (P, k) => `${P}-d-${k}`;
const toDetail = (P) => (n) => `#${detailId(P, n.key)}-title`;

// a node's read-only details (Use, viewers): what it is, its account, what it does; in Use, what it did in this run.
// who: "viewer" (the page is a viewer state) or "role" (?role=viewer decides)
function nodeViews(data, P, { who, parent, back, run }) {
  const one = (n, { kind, value }) => {
    const meta = (n.meta ?? []).join("");
    const notes = (n.notes ?? []).join("");
    return {
      id: detailId(P, n.key),
      label: strip(n.name),
      icon: n.icon,
      title: n.name,
      titleId: `${detailId(P, n.key)}-title`,
      parent,
      back,
      body: `
              <p class="oaf-text-caption oaf-muted">${kind}</p>
              <dl class="oaf-dock__facts">${value ? `
                <dt>Set to</dt><dd>${value}</dd>` : ""}${n.account ? `
                <dt>Account</dt><dd>${n.account}</dd>` : ""}
                <dt>What it does</dt><dd>${ABOUT[n.key] ?? ""}</dd>
              </dl>${meta || notes ? `
              <section class="oaf-dock__section" aria-labelledby="${detailId(P, n.key)}-run">
                <h3 class="oaf-h3" id="${detailId(P, n.key)}-run">${run ? "In this run" : "Marks"}</h3>
                <p class="oaf-cluster" data-gap="xs">${meta}</p>${notes ? `
                <p class="oaf-text-caption">${notes}</p>` : ""}
              </section>` : ""}
              ${who === "viewer" ? "" : `<p${roles("-viewer")}><a class="oaf-link" href="agent-edit.html${FIELD[n.key]}">Change it in Edit</a></p>`}
              <p class="oaf-disabled-reason"${who === "viewer" ? "" : roles("viewer")}>${ic("lock")}<span>Read-only: ask <strong>admin</strong> for permission to edit Daily news.</span></p>`,
    };
  };
  const res = [];
  for (const st of data.stages)
    for (const n of st.nodes) {
      res.push(one(n, { kind: n.kind }));
      if (n.agent)
        for (const f of n.facets)
          res.push(one({ ...f, name: f.label }, { kind: `Part of the agent · ${f.label}`, value: f.values.map((v) => `<span${vis(v.states)}>${v.text}</span>`).join("") }));
    }
  return res;
}

// Runs and Versions: views of the container, on every agent page
function runsView(P, { here = false, viewerState = "" } = {}) {
  const runRow = (title, kind, who, when, dur, status, statusIcon, statusText, href, diagramHref, setState) => `
                <li class="oaf-list__row">
                  <div class="oaf-list__main">
                    ${href ? `<a class="oaf-list__title" href="${href}"${setState ? ` data-set-state="${setState}" data-set-state-focus="${P}-run-title"` : ""}>${title}</a>` : `<span class="oaf-list__title">${title}</span>`}
                    <p class="oaf-list__meta">${[kind, who, when, `<span class="oaf-num">${dur}</span>`].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div class="oaf-list__side">
                    ${rs(status, statusIcon, statusText)}
                    ${diagramHref ? `<a class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm" href="${diagramHref}" aria-label="Show on diagram: ${strip(title)}">${ic("diagram")}</a>` : ""}
                  </div>
                </li>`;
  return {
    id: `${P}-v-runs`,
    label: "Runs",
    icon: "runs",
    title: "Runs",
    titleId: `${P}-runs-title`,
    actions: `
                <span class="oaf-menu-anchor">
                  <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="${P}-runs-filter">All ${ic("chevron-down")}</button>
                  <div class="oaf-menu" id="${P}-runs-filter" role="menu" aria-label="Filter runs" hidden>
                    <button class="oaf-menu__item" role="menuitemradio" aria-checked="true" type="button">All</button>
                    <button class="oaf-menu__item" role="menuitemradio" aria-checked="false" type="button">With problems</button>
                    <button class="oaf-menu__item" role="menuitemradio" aria-checked="false" type="button">Needs you</button>
                    <button class="oaf-menu__item" role="menuitemradio" aria-checked="false" type="button">Mine</button>
                  </div>
                </span>`,
    body: `
              <ul class="oaf-list" aria-label="Latest runs">${runRow("“give me today’s news”", "Conversation", "You", '<time datetime="2026-12-12T10:32">Today 10:32 AM</time>', "18 s", "succeeded", "circle-check", "Done", "run.html", "agent-use.html?state=done")}${runRow("Every day at 8:00 AM", "Schedule", "", '<time datetime="2026-12-12T08:00">Today 8:00 AM</time>', "2 min 55 s · v2", "failed", "circle-x", "Failed", "agent-diagram.html?state=run-trace", "", here ? "run-trace" : "")}${runRow("“Weekly AI summary”", "Conversation", "Marta Gil", "Yesterday", "21 s", "succeeded", "circle-check", "Done", "", "")}${runRow("Weekly newsletter", "Workflow", "", "Mon, Dec 8", "25 s", "succeeded", "circle-check", "Done", "", "")}${runRow("“What happened with the chips?”", "Conversation", "You", "Dec 9", "16 s", "succeeded", "circle-check", "Done", "", "")}
              </ul>
              <p class="oaf-text-caption oaf-muted">The title opens the run (the full run page, or the run drawn on this diagram); ${ic("diagram")}<span class="oaf-sr-only">the diagram button</span> draws it on the diagram. <a class="oaf-link" href="#">View all 48 runs</a></p>
              <p class="oaf-text-caption oaf-muted"${roles("-viewer")}${viewerState ? vis(`-${viewerState}`) : ""}>Each run shows the version it ran on. Try draft runs show only to people who can edit Daily news.</p>`,
  };
}
function versionsView(P, { viewerState = "" } = {}) {
  const verRow = (n, current, who, when, note) => `
                <li class="oaf-list__row">
                  <div class="oaf-list__main">
                    <a class="oaf-list__title" href="agent-diagram.html">Version ${n}</a>
                    <p class="oaf-list__meta">${who} · ${when}</p>
                    <p class="oaf-text-caption oaf-muted">${note}</p>
                  </div>
                  <div class="oaf-list__side">${current
                    ? `
                    <span class="oaf-badge" data-tone="success">${ic("dot")}Published</span>`
                    : `
                    <span class="oaf-menu-anchor">
                      <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="${P}-v${n}-menu" aria-label="More actions for version ${n}">${ic("more")}</button>
                      <div class="oaf-menu" id="${P}-v${n}-menu" role="menu" aria-label="Version ${n}" hidden>
                        <a class="oaf-menu__item" role="menuitem" href="agent-diagram.html">${ic("diagram")}Show on diagram</a>
                        <button class="oaf-menu__item" role="menuitem" type="button">${ic("eye")}Compare with version 3</button>
                        <button class="oaf-menu__item" role="menuitem" type="button"${roles("-viewer")}${viewerState ? vis(`-${viewerState}`) : ""}>${ic("retry")}Restore as draft</button>
                      </div>
                    </span>`}
                  </div>
                </li>`;
  return {
    id: `${P}-v-versions`,
    label: "Versions",
    icon: "versions",
    title: "Versions",
    titleId: `${P}-versions-title`,
    body: `
              <ul class="oaf-list" aria-label="Published versions">${verRow(3, true, "Luis Romero", '<time datetime="2026-12-12T08:14" title="Dec 12, 2026, 8:14 AM">2 h ago</time>', "Wording: two sentences per story.")}${verRow(2, false, "Marta Gil", "Dec 3", "Adds Trusted sources and email.send (needs approval). Today’s 8:00 AM run used it.")}${verRow(1, false, "You", "Nov 28", "First version: 5 stories with sources.")}
              </ul>
              <p class="oaf-text-caption oaf-muted">Changes in Edit go to a draft and don’t affect what’s published until you publish.</p>`,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The draft: the Edit form (v3 = no changes yet, agent-diagram / agent-anatomy; v4 = agent-edit's draft) + Try draft
const SRC_EDIT = read(`${ORIG}/agent-edit.html`);
function draftSource(variant) {
  let o = SRC_EDIT;
  const fix = (a, b, n = 1) => {
    const c = o.split(a).length - 1;
    if (c !== n) throw new Error(`source fix (${variant}): ${c}× ${a.slice(0, 70)}`);
    o = o.split(a).join(b);
  };
  const v4 = variant === "v4";
  if (v4) {
    fix("- Pick the 5 most relevant", "- Pick the 3 most relevant", 3);
    fix('- Pick the <del><span class="oaf-sr-only">Removed: </span>5</del> <ins><span class="oaf-sr-only">Added: </span>3</ins> most relevant', "- Pick the 3 most relevant");
  }
  // tools: one row per capability, each with an id a node can open (v1.8); email.send keeps its sub-settings together
  {
    const a = o.indexOf('                <label class="oaf-check"><input type="checkbox" checked><span>Search the web');
    const b = o.indexOf("              </fieldset>", a);
    if (a < 0 || b < 0) throw new Error("tools fieldset");
    const sub = v4
      ? `                  <label class="oaf-switch-row c4-sub" data-states="-needs-confirmation"><input class="oaf-switch" type="checkbox" role="switch" checked>Only send to team@acme.com</label>
                  <!-- needs-confirmation (§3.4): removing a safeguard is NOT autosaved; it waits for an explicit button -->
                  <label class="oaf-switch-row c4-sub" data-states="needs-confirmation" hidden><input class="oaf-switch" type="checkbox" role="switch" aria-describedby="c4-email-why">Only send to team@acme.com</label>
                  <div class="c4-confirm" data-states="needs-confirmation" hidden>
                    <p class="oaf-disabled-reason" id="c4-email-why"><span class="oaf-icon" data-icon="lock" aria-hidden="true"></span><span><strong>Confirm this change.</strong> It removes a safeguard: the agent could email anyone, not only team@acme.com (it still asks before each email). It isn’t saved until you confirm it.</span></p>
                    <div class="oaf-btn-group">
                      <button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button"><span class="oaf-icon" data-icon="check" aria-hidden="true"></span>Confirm change</button>
                      <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button">Discard</button>
                    </div>
                  </div>
`
      : `                  <label class="oaf-switch-row c4-sub"><input class="oaf-switch" type="checkbox" role="switch" checked>Only send to team@acme.com</label>
`;
    o = o.slice(0, a) + `                <label class="oaf-check"><input type="checkbox" id="c4-t-search" checked><span>Search the web <code class="oaf-mono">web_search</code></span></label>
                <label class="oaf-check"><input type="checkbox" id="c4-t-files"${v4 ? ' aria-describedby="c4-files-hint"' : " checked"}><span>Read Acme files <code class="oaf-mono">files.list</code></span></label>${v4 ? `
                <p class="oaf-hint" id="c4-files-hint">Removed in this draft: the published version (v3) has it.</p>` : ""}
                <div class="c4-group" data-node-block>
                  <label class="oaf-check"><input type="checkbox" id="c4-t-email" checked aria-describedby="c4-email-ext"><span>Send email <code class="oaf-mono">email.send</code> · Acme mail</span></label>
                  <p class="oaf-hint c4-sub" id="c4-email-ext"><span class="oaf-icon" data-icon="hand" aria-hidden="true"></span> <strong>Needs approval</strong> · it acts outside OAF (<code class="oaf-mono">side_effect: external</code>), so it always asks first. Admins can only make this stricter.</p>
${sub}                </div>
                <label class="oaf-check"><input type="checkbox" id="c4-t-child" checked><span>Ask the agent “Research a topic” · Published v1</span></label>
` + o.slice(b);
  }
  {
    const a = o.indexOf('<p class="oaf-muted">Schedules, webhooks and API access. They turn on when published: the draft can only be tried here.</p>');
    const b = o.indexOf("</div>\n              </details>", a);
    o = o.slice(0, a) + `<p class="oaf-muted">Changes here apply when you publish; until then, v3’s stay in place.</p>
                  <ul class="oaf-list" aria-label="Triggers">
                    <li class="oaf-list__row"><div class="oaf-list__main"><span class="oaf-list__title">Every day at 8:00 AM</span><p class="oaf-list__meta">Schedule · Europe/Madrid</p></div></li>${v4 ? `
                    <li class="oaf-list__row"><div class="oaf-list__main"><span class="oaf-list__title">Webhook</span><p class="oaf-list__meta">New · turns on when published</p></div></li>` : ""}
                    <li class="oaf-list__row"><div class="oaf-list__main"><span class="oaf-list__title">From code</span><p class="oaf-list__meta">API · <code class="oaf-mono">startRun</code></p></div></li>
                    <li class="oaf-list__row"><div class="oaf-list__main"><span class="oaf-list__title">Weekly newsletter</span><p class="oaf-list__meta">Workflow that calls it · on Mondays</p></div></li>
                  </ul>
                  <div><button class="oaf-btn oaf-btn--secondary oaf-btn--sm" type="button"><span class="oaf-icon" data-icon="trigger" aria-hidden="true"></span>Add schedule</button></div>
                ` + o.slice(b);
  }
  if (v4) {
    fix("<option>1 minute</option><option selected>5 minutes</option>", "<option>1 minute</option><option selected>3 minutes</option><option>5 minutes</option>");
    fix("This creates <strong>version 1</strong>; you can keep editing the draft without affecting what’s published.", "This creates <strong>version 4</strong> with 4 changes from v3 (Instructions, Limits, new Webhook, <code class=\"oaf-mono\">files.list</code> removed). Until then, v3 stays published.");
    fix('placeholder="E.g. First version: 5 stories with sources"', 'placeholder="E.g. 3 stories, 3 min limit, webhook"');
    fix("Publish version 1</a>", "Publish version 4</a>");
  }
  let form = between(o, '<form class="oaf-split__main" aria-label="Edit Daily news" novalidate>', "</form>");
  form = form
    .replace('class="oaf-split__main"', 'class="c4-form"')
    .replace(/<h2 class="oaf-h2" id="c4-s-/g, '<h3 class="oaf-h3" id="c4-s-')
    .replace(/(<h3 class="oaf-h3" id="c4-s-[a-z]+">[^<]*)<\/h2>/g, "$1</h3>")
    .replace('<fieldset class="oaf-fieldset">', '<fieldset class="oaf-fieldset" id="c4-tools">')
    .replace('<input class="oaf-switch" type="checkbox" role="switch" aria-describedby="c4-mem-hint">', '<input class="oaf-switch" type="checkbox" role="switch" id="c4-mem" aria-describedby="c4-mem-hint">')
    .replace('<details class="oaf-disclosure">\n                <summary><span class="oaf-icon" data-icon="chevron-right" aria-hidden="true"></span>Triggers and API', '<details class="oaf-disclosure" id="c4-triggers">\n                <summary><span class="oaf-icon" data-icon="chevron-right" aria-hidden="true"></span>Triggers and API')
    .replace('<details class="oaf-disclosure">\n                <summary><span class="oaf-icon" data-icon="chevron-right" aria-hidden="true"></span>Advanced', '<details class="oaf-disclosure" id="c4-adv">\n                <summary><span class="oaf-icon" data-icon="chevron-right" aria-hidden="true"></span>Advanced');
  for (const id of new Set(Object.values(FIELD))) if (!form.includes(`id="${id.slice(1)}"`)) throw new Error(`form anchor missing: ${id}`);
  const tryCaption = between(o, '<p class="oaf-text-caption oaf-muted">Use the draft as you see it', "</p>");
  const tryComposer = between(o, '<div class="oaf-composer-dock">', "\n          </section>", { incl: true }).replace(/\n          <\/section>$/, "");
  return { o, form, tryCaption, tryComposer };
}

const DRAFT_STYLE = `    .c4-form { display: flex; flex-direction: column; gap: var(--oaf-space-stack-xl); }
    .c4-section { display: flex; flex-direction: column; gap: var(--oaf-space-stack-lg); }
    .c4-instructions { min-height: calc(var(--oaf-text-ui-line) * 11 + 2 * var(--oaf-space-stack-sm)); }
    .c4-group { display: flex; flex-direction: column; }
    .c4-confirm { display: flex; flex-direction: column; gap: var(--oaf-space-stack-sm); padding-inline-start: calc(var(--oaf-size-icon-sm) + var(--oaf-space-inline-sm)); }
    .c4-sub { padding-inline-start: calc(var(--oaf-size-icon-sm) + var(--oaf-space-inline-sm)); }`;

// the draft view: tabs Edit | Try draft at its top; both panels stay mounted (each keeps its state)
function draftView(P, { form, banners = "", tryBody, tryComposer, tabStates, viewStates, stateTarget }) {
  return {
    id: `${P}-v-draft`,
    label: "Edit",
    icon: "pencil",
    title: "Draft",
    titleId: `${P}-draft-title`,
    titleSr: true,
    viewStates,
    stateTarget,
    headExtra: `
              <div class="oaf-segmented oaf-dock__switch" role="tablist" aria-label="Draft">
                <button class="oaf-segmented__item" type="button" role="tab" id="c4-tab-edit" aria-controls="c4-edit" aria-selected="true" tabindex="0"${tabStates ? ` data-tab-states="${tabStates.edit}"` : ""}>${ic("pencil")}Edit</button>
                <button class="oaf-segmented__item" type="button" role="tab" id="c4-tab-try" aria-controls="c4-try" aria-selected="false" tabindex="-1"${tabStates ? ` data-tab-states="${tabStates.try}"` : ""}>${ic("conversation")}Try draft</button>
              </div>`,
    panels: [
      {
        id: "c4-edit",
        tab: "c4-tab-edit",
        selected: true,
        tabLabel: "Edit",
        tabIcon: "pencil",
        body: `
              <p class="oaf-text-caption oaf-muted">It saves on its own and shows on the diagram. Select something on the diagram to go to its field.</p>${banners ? `
              ${banners}` : ""}
              ${form}`,
      },
      { id: "c4-try", tab: "c4-tab-try", live: true, body: tryBody, foot: `\n              ${tryComposer}` },
    ],
  };
}
const tryTools = (caption) => `
              <div class="oaf-dock__tools">${caption}
                <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm" type="button" aria-label="New conversation">${ic("plus")}</button>
              </div>`;
// a draft nobody has tried yet (v3 = published): an empty conversation
const EMPTY_TRY = (caption) => `${tryTools(caption)}
              <p class="oaf-text-caption oaf-muted">Nothing tried yet. Write a message below: it runs on the draft, never on what’s published.</p>`;

// =====================================================================================================================
// D1 · agent-diagram.html — what entering an agent opens
{
  const states = "default draft-changes problem empty node-selected outline viewer viewer-node run-trace";
  Object.assign(ctx, { def: "default", all: states.split(" "), defRole: "" });
  const o = read(`${ORIG}/agent-diagram.html`);
  const VIEWER = "viewer viewer-node";
  // editors: a node opens the Edit tab on its field; viewers (state viewer): its read-only details
  const pub = diagram(published("diagram"), "d1", { mode: "link", href: toField, label: "Daily news diagram", hint: "Each item opens its settings in the Edit panel." });
  const pubV = diagram(published("diagram"), "d1v", { mode: "link", href: toDetail("d1v"), label: "Daily news diagram", hint: "Each item opens its details." });
  const emp = diagram(EMPTY, "d1e", { mode: "link", href: toField, label: "New draft diagram", hint: "Each item opens its settings in the Edit panel." });
  const runPanel = between(o, '<div class="d1-panel-section">\n                <h3 class="oaf-h3">Next step</h3>', "</section>\n          </div>", { incl: true });
  const runBody = runPanel.slice(0, runPanel.lastIndexOf("</section>")).trim().replace(/d1-panel-section/g, "oaf-dock__section");
  const d3 = draftSource("v3");
  const details = nodeViews(published(null), "d1v", { who: "viewer" });
  const email = details.find((v) => v.id === detailId("d1v", "email"));
  email.viewStates = "viewer-node";

  const html =
    head({
      comment: `  D1 · agent-diagram.html — entering an agent opens its diagram on the whole viewport (agent page round, phase 2a;
  proposal §4.5 anatomy, §4.7 diagram, §3.4 autosave, §4.6 errors). Immersive shell: no drawer, only the floating menu
  button. A compact floating bar (back · name + status/version · Use · Edit · Runs · Versions · the one primary ·
  ⋯) sits over the canvas. v1.8: everything opens in the ONE right container (the drawer with the edge ribbon), one
  view per bar choice: Edit (tabs Edit | Try draft), Runs, Versions, a run, a node's details. Selecting a node opens the
  container on the Edit tab, focused on that node's field (the form IS the settings); × or Esc closes it and focus goes
  back to the node. Viewers get the node's read-only details instead. Nothing is open on entry, so there is no ribbon
  until the container has shown something.
  States: default (Published v3, nothing open) · draft-changes (vs v3, Publish) · problem (node in error) · empty (a new
  draft: what "Create" lands on) · node-selected (Edit tab, scrolled to email.send's fields) · outline ("View as list",
  the accessible alternative; the default below 600 px) · viewer (read-only) · viewer-node (read-only details of
  email.send) · run-trace (a run drawn on the diagram, its steps in the container's run view; opened from Runs or from
  the run page). Generated by tools/agent-page/screens.mjs: edit the generator, not this file.`,
      title: "Daily news · OAF",
      state: "default",
      states,
      metas: `\n  <meta name="oaf-levels" content="technical">`,
      style: DRAFT_STYLE,
    }) +
    main(
      bar({
        badges: `${PUB("-empty")}
            <span class="oaf-badge" data-tone="warning"${vis("draft-changes")}>${ic("pencil")}Unpublished changes</span>
            <span class="oaf-badge"${vis("empty")}>${ic("dot-empty")}Draft</span>
            ${RO(VIEWER)}`,
        viewsHtml: views(
          [
            { states: `-${VIEWER.replace(" ", " -")}`, current: null, panel: "d1-panel", inView: { edit: "d1-v-draft", runs: "d1-v-runs", versions: "d1-v-versions" }, tabs: { edit: "c4-tab-edit" } },
            { states: VIEWER, current: null, noEdit: true, panel: "d1-panel", inView: { runs: "d1-v-runs", versions: "d1-v-versions" } },
          ],
          "d1",
        ),
        end: `
            <span role="status">
              <span class="oaf-inline-status" data-tone="success"${vis("draft-changes")}>${ic("check")}Saved · 5 s ago</span>
              <span class="oaf-inline-status" data-tone="success"${vis("node-selected")}>${ic("check")}Saved · 2 s ago</span>
              <span class="oaf-inline-status" data-tone="success"${vis("empty")}>${ic("check")}Saved · 3 s ago</span>
            </span>
            <a class="oaf-btn oaf-btn--primary" href="agent-edit.html?state=publish"${vis("draft-changes empty")}>${ic("external")}Publish</a>`,
        moreRaw: `
          <div class="oaf-canvas__more"${vis(`-${VIEWER.replace(" ", " -")}`)}>${AGENT_MENU("d1-menu")}
          </div>
          <div class="oaf-canvas__more"${vis(VIEWER)}>${AGENT_MENU("d1-menu-viewer", { viewer: true })}
          </div>`,
      }) +
        stage({
          P: "d1",
          live: true,
          title: `<span${vis(`-${VIEWER.replace(" ", " -")} -run-trace`)}>Daily news diagram</span><span${vis(VIEWER)}>How Daily news works</span><span${vis("run-trace")}>8:00 AM run on the diagram</span>`,
          tools: `${LIST_SWITCH("outline")}
            <p class="oaf-diagram-view__legend"${vis("draft-changes")} data-announce="Draft with 4 changes from Published v3">
              <span>Compared with Published v3:</span>
              ${badge("success", "plus", "1 new")}
              ${badge("warning", "pencil", "2 changed")}
              ${badge(null, "minus", "1 removed")}
              <a class="oaf-link" href="#">View changes</a>
            </p>
            <p class="oaf-diagram-view__legend"${vis("problem")} data-announce="1 problem: email.send has no access">
              ${badge("danger", "alert-circle", "1 problem")}
              <a class="oaf-link" href="#d1-n-email">Go to <code class="oaf-mono">email.send</code></a>
            </p>
            <p class="oaf-diagram-view__legend"${vis("empty")}>
              <span>It can already chat. Add what it needs or</span>
              <a class="oaf-link" href="builder.html?state=diagram-building">describe it to the assistant</a>
            </p>
            <p class="oaf-disabled-reason"${vis(VIEWER)}>${ic("lock")}<span>Read-only: you see how it works, not account addresses, credentials or the full instructions. Ask <strong>admin</strong> for edit permission.</span></p>
            <p class="oaf-diagram-view__legend"${vis("run-trace")}>${ic("versions")}<span>The diagram shows <strong>v2</strong>, the version this run used.</span></p>`,
          graph: `<div${vis(`-empty -${VIEWER.replace(" ", " -")}`)}>\n${pub.graph}\n</div>\n<div${vis(VIEWER)}>\n${pubV.graph}\n</div>\n<div${vis("empty")}>\n${emp.graph}\n</div>`,
          outline: `<div${vis(`-empty -${VIEWER.replace(" ", " -")}`)}>\n${pub.outline}\n</div>\n<div${vis(VIEWER)}>\n${pubV.outline}\n</div>\n<div${vis("empty")}>\n${emp.outline}\n</div>`,
        }) +
        `
        <!-- v1.8 the ONE right container: closed on entry (no ribbon until it shows something). node-selected = the Edit
             tab on email.send's fields (autosave §3.4; removing a safeguard waits for confirmation); run-trace = the
             run's steps; viewer-node = a node's read-only details. -->` +
        container({
          id: "d1-panel",
          noun: "panel",
          closeHref: "agent-diagram.html",
          closed: true,
          pristine: true,
          openStates: "node-selected run-trace viewer-node",
          current: "d1-v-draft",
          views: [
            draftView("d1", {
              form: d3.form,
              tryBody: EMPTY_TRY(d3.tryCaption),
              tryComposer: d3.tryComposer,
              tabStates: { edit: "node-selected", try: "none" },
              viewStates: "node-selected",
              stateTarget: "c4-t-email",
            }),
            runsView("d1", { here: true, viewerState: "viewer" }),
            versionsView("d1", { viewerState: "viewer" }),
            {
              id: "d1-v-run",
              label: "8:00 AM run",
              icon: "runs",
              title: "8:00 AM run",
              titleId: "d1-run-title",
              parent: "d1-v-runs",
              viewStates: "run-trace",
              back: { view: "d1-v-runs", label: "Runs", state: "default" },
              body: `
              <p class="oaf-cluster" data-gap="xs">${rs("failed", "circle-x", "Failed")}<span class="oaf-muted oaf-text-caption">Schedule · today 8:00 AM · <span class="oaf-num">2 min 55 s</span></span></p>
              <p class="oaf-cluster" data-gap="xs">${badge("info", "versions", "Ran on v2 — current is v3")}<a class="oaf-link" href="agent-anatomy.html?state=versions" data-drawer-show="d1-v-versions">View version 2</a></p>
              ${runBody}`,
            },
            ...details,
          ],
        }),
    ) +
    foot();
  out("agent-diagram.html", html);
}

// =====================================================================================================================
// R1 · agent-use.html — Use: the conversation in the right container, the run lighting up the nodes
{
  const o = read(`${ORIG}/agent-use.html`);
  const seq = between(o, '<meta name="oaf-sequence" content="', '">', { incl: false });
  const states = "starting slow-start queued working needs-you done failed timed-out cancelled";
  const all = [...states.split(" "), ...seq.split(" ").map((p) => p.split(":")[0])];
  Object.assign(ctx, { def: "starting", all, defRole: "" });
  const d = diagram(published("use"), "r1", { mode: "link", href: toDetail("r1"), label: "Daily news diagram, with the run in progress", hint: "Each item opens its details beside the conversation." });
  let thread = between(o, '<div class="oaf-conversation r1-thread">', "<!-- ============ Composer (sticky) ============ -->", { incl: true });
  thread = thread.slice(0, thread.lastIndexOf("</div>") + 6);
  thread = thread.replace("<h2>Tech · Saturday, December 12</h2>", "<h3>Tech · Saturday, December 12</h3>").replace("<h3>Why it matters</h3>", "<h4>Why it matters</h4>");
  let composer = between(o, '<div class="oaf-composer-dock">', "</section>\n      </main>", { incl: true });
  composer = composer.slice(0, composer.lastIndexOf("</div>") + 6);
  composer = composer
    .replaceAll('<form class="oaf-composer" aria-label="Message Daily news" data-states=', '<form class="oaf-composer" aria-label="Message Daily news" data-roles="-viewer" data-states=')
    .replaceAll('<form class="oaf-composer" aria-label="Message Daily news" aria-busy="true" data-states=', '<form class="oaf-composer" aria-label="Message Daily news" aria-busy="true" data-roles="-viewer" data-states=')
    .replace(
      /\n(\s*)<\/div>$/,
      `\n$1  <!-- ?role=viewer: no composer; the disabled-reason pattern says why and who to ask -->\n$1  <p class="oaf-disabled-reason" data-roles="viewer" hidden>${ic("lock")}<span>Read-only: you can see this agent and its conversations, but not send it messages. Ask <a class="oaf-link" href="#">admin</a> for permission to use it.</span></p>\n$1</div>`,
    );
  // the node details see the run: published("use") carries the per-state statuses, step pills and notes
  const details = nodeViews(published("use"), "r1", { who: "role", parent: "r1-v-use", back: { view: "r1-v-use", label: "Conversation" }, run: true });

  const html =
    head({
      comment: `  R1 · agent-use.html — Use (agent page round, phase 2a; v1.5 drawer; v1.8 one container; proposal §4.1–4.3, §4.5,
  §4.7): the published agent's diagram on the whole viewport and the unified conversation (one message = one run) in
  the ONE right container, which slides over the canvas from the right edge. The diagram is centred in what it leaves
  free, so as the run advances the nodes it goes through light up: Conversation → Agent → Trusted sources →
  web_search → output; email.send says "Needs you" while the approval waits above the composer. v1.8: Runs and
  Versions in the bar open their own view of the same container; a node opens its read-only details there (what it
  is, its account, what it did in this run), with a back button to the conversation; × or Esc closes it and focus
  returns to the node. The ribbon is named after the last view. Below 600 px it is a bottom sheet over the outline.
  ?drawer=closed shows the ribbon, ?drawer=wide the wide container.
  States: ?state=starting|slow-start|queued|working|needs-you|done|failed|timed-out|cancelled · ?demo=timeline plays §4.2
  (internal t-* states) · ?level=technical opens "Technical details" in the failed card · ?role=viewer: no composer, a line
  says why and whom to ask. Generated by tools/agent-page/screens.mjs.`,
      title: "Daily news · Use · OAF",
      state: "starting",
      states,
      metas: `\n  <meta name="oaf-sequence" content="${seq}">\n  <meta name="oaf-levels" content="technical">\n  <meta name="oaf-roles" content="viewer">`,
      style: `    .r1-thread { margin: 0; }
    .r1-empty { align-self: center; text-align: center; padding-block: var(--oaf-space-stack-2xl); max-width: var(--oaf-container-sm); }
    .r1-jump { display: flex; justify-content: center; gap: var(--oaf-space-inline-xs); padding-bottom: var(--oaf-space-stack-sm); }`,
    }) +
    main(
      bar({
        badges: `${PUB()}
            ${RO(null, "viewer")}`,
        viewsHtml: views([{ current: "use", open: true, panel: "r1-dock", inView: { use: "r1-v-use", runs: "r1-v-runs", versions: "r1-v-versions" } }], "r1"),
        moreRaw: `
          <div class="oaf-canvas__more"${roles("-viewer")}>${AGENT_MENU("r1-menu")}
          </div>
          <div class="oaf-canvas__more"${roles("viewer")}>${AGENT_MENU("r1-menu-viewer", { viewer: true })}
          </div>`,
      }) +
        stage({ P: "r1", title: "Daily news diagram, with the run in progress", tools: LIST_SWITCH(), graph: d.graph, outline: d.outline }) +
        `
        <!-- Use: the conversation (§4.1) in the one right container. Its live region is the view's only one (mounted empty). -->` +
        container({
          id: "r1-dock",
          noun: "panel",
          current: "r1-v-use",
          views: [
            {
              id: "r1-v-use",
              label: "Conversation",
              icon: "conversation",
              title: "Conversation",
              titleId: "conv-title",
              live: true,
              actions: `
                <span class="oaf-menu-anchor">
                  <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="conv-menu">Conversations ${ic("chevron-down")}</button>
                  <div class="oaf-menu" id="conv-menu" role="menu" aria-label="Conversations" hidden>
                    <button class="oaf-menu__item" role="menuitem" type="button"${roles("-viewer")}>${ic("plus")}New conversation</button>
                    <hr class="oaf-menu__sep"${roles("-viewer")}>
                    <button class="oaf-menu__item" role="menuitem" type="button">give me today’s news<span class="oaf-menu__hint">10:32 AM</span></button>
                    <button class="oaf-menu__item" role="menuitem" type="button">Weekly AI summary<span class="oaf-menu__hint">Yesterday</span></button>
                    <button class="oaf-menu__item" role="menuitem" type="button">What happened with the chips?<span class="oaf-menu__hint">Dec 9</span></button>
                  </div>
                </span>`,
              body: `
              <p class="oaf-text-caption oaf-muted">Doesn’t remember earlier messages: each message stands on its own.</p>
              ${thread}`,
              foot: `
              ${composer}`,
            },
            runsView("r1"),
            versionsView("r1"),
            ...details,
          ],
        }),
    ) +
    foot();
  out("agent-use.html", html);
}

// =====================================================================================================================
// C4 · agent-edit.html — Edit: the draft's form in the right container, its changes visible on the diagram
{
  const states = "saved saving offline conflict lock-lost needs-confirmation publish try";
  Object.assign(ctx, { def: "saved", all: states.split(" "), defRole: "" });
  // the source page told the agent's first day; this round it is the v3 agent's draft of v4 (= agent-diagram
  // ?state=draft-changes): 3 stories, 3 min limit, new webhook, files.list removed
  const d4 = draftSource("v4");
  const o = d4.o;
  // Try draft (§3.3): the source page's conversation, on the v4 draft
  let tryConv = between(o, '<div class="oaf-conversation">', "</article>\n              </div>");
  const cut = (a, b) => {
    const i = tryConv.indexOf(a);
    if (i < 0) throw new Error("try conv: " + a.slice(0, 50));
    const j = tryConv.indexOf(b, i) + b.length;
    tryConv = tryConv.slice(0, i) + tryConv.slice(j);
  };
  const sub = (a, b) => {
    if (!tryConv.includes(a)) throw new Error("try conv: " + a.slice(0, 50));
    tryConv = tryConv.replace(a, b);
  };
  sub("Five stories from the last 24 hours", "Three stories from the last 24 hours");
  cut("<li><strong>Mobile.</strong>", "</li>\n");
  cut("                      <li><strong>Investment.</strong>", "</li>\n");
  sub('<span class="oaf-elapsed oaf-text-caption">18 s</span>', '<span class="oaf-elapsed oaf-text-caption">16 s</span>');
  sub('<div class="oaf-run-card__actions"><a class="oaf-btn oaf-btn--ghost oaf-btn--sm" href="run.html">Details</a></div>', "");
  sub('<span class="oaf-num">18 s · 2,140 tokens</span>', '<span class="oaf-num">16 s · 1,480 tokens</span>');
  sub('<time datetime="2026-12-12T10:32">10:32 AM</time>', '<time datetime="2026-12-12T10:33">10:33 AM</time>');
  const d = diagram(v4Draft(), "c4", { mode: "link", href: toField, label: "Diagram of the Daily news v4 draft", hint: "Each item opens its settings in the Edit panel." });
  const status = between(o, '<span class="c4-save" role="status">', "</span>\n\n", { incl: true }).replace(/\n\n$/, "");
  const banners = between(o, '<div class="oaf-banner" data-tone="warning" role="status" data-states="offline" hidden>', "<!-- ===================== editor + Probar borrador", { incl: true }).replace(
    /\s*<!-- =+ editor \+ Probar borrador$/,
    "",
  );
  const sheet = between(o, '<div class="oaf-scrim" data-states="publish" hidden></div>', "</div>\n\n  <div class=\"oaf-toast-region\"", { incl: true }).replace(/\n\n  <div class="oaf-toast-region"$/, "");
  const sheetFixed = sheet
    .replace('<div class="oaf-sheet" role="dialog" aria-modal="true"', '<div class="oaf-sheet" id="c4-publish" role="dialog" aria-modal="true" tabindex="-1"')
    .replace('<a class="oaf-btn oaf-btn--ghost oaf-btn--icon" href="agent-edit.html" aria-label="Close"', '<a class="oaf-btn oaf-btn--ghost oaf-btn--icon" href="agent-edit.html" data-dialog-close aria-label="Close"')
    .replace('<a class="oaf-btn oaf-btn--ghost" href="agent-edit.html">Cancel</a>', '<a class="oaf-btn oaf-btn--ghost" href="agent-edit.html" data-dialog-close>Cancel</a>')
    .replace('<a class="oaf-btn oaf-btn--primary" href="agent-use.html">', '<a class="oaf-btn oaf-btn--primary" href="agent-diagram.html">');
  const pubBtns = between(o, '<!-- Publicar: explicit (§3.3). Disabled states name their reason. -->', '<div class="oaf-page-header__more">', { incl: false })
    .replace(/\s*<\/div>\s*$/, "")
    .replace('<a class="oaf-btn oaf-btn--primary" href="agent-edit.html?state=publish" aria-haspopup="dialog">', '<a class="oaf-btn oaf-btn--primary" href="agent-edit.html?state=publish" aria-haspopup="dialog" aria-controls="c4-publish" aria-expanded="false" data-dialog-open="c4-publish">');
  // ?state=try (Try draft open) is the saved draft with the other tab: same status and Publish as saved
  const withTry = (h) => h.replaceAll('data-states="saved publish"', 'data-states="saved publish try"').replaceAll('data-states="saved saving publish"', 'data-states="saved saving publish try"');

  const html =
    head({
      comment: `  C4 · agent-edit.html — Edit (agent page round, phase 2a; proposal §3.3–3.4, §4.5, §4.7): the draft's form in the ONE
  right container beside its diagram, so what is being edited stays visible: the field in focus marks its node
  (Instructions), every saved change shows on the diagram, and each node opens the Edit tab on its own field (v1.8:
  the form IS the node settings; Esc or × go back to the node). Autosave, no Save/Done (800 ms debounce, offline
  queue, 412 conflict, lock lost, a change that needs confirmation). The one primary is Publish (a modal sheet: focus
  trapped, Esc, focus returns to Publish). The container's draft view has the tabs "Edit | Try draft" (arrow keys,
  Home/End); both stay mounted, so each keeps what it had. v1.8: Runs and Versions in the bar open their own view of
  the same container (no extra tabs). The ribbon reopens it on the last view/tab and is named after it; × or Esc
  close the whole container. Below 600 px it is a bottom sheet with the same content. ?state=try opens on Try draft.
  Story: Published v3 with the draft of v4 (the same 4 changes as agent-diagram ?state=draft-changes); Publish creates
  version 4. States: saved · saving · offline · conflict · lock-lost · needs-confirmation · publish · try.
  Generated by tools/agent-page/screens.mjs.`,
      title: "Daily news · Edit · OAF",
      state: "saved",
      states,
      style: `${DRAFT_STYLE}
    .c4-publish { display: flex; align-items: center; flex-wrap: wrap; gap: var(--oaf-space-stack-xs) var(--oaf-space-inline-sm); }
    .c4-save { display: inline-flex; }
    @media (max-width: 599px) {
      .c4-publish { flex: 1 1 auto; }
      .c4-publish > .oaf-btn { flex: 1 1 auto; }
    }`,
    }) +
    main(
      bar({
        badges: `${PUB()}
            <span class="oaf-badge" data-tone="warning">${ic("pencil")}Unpublished changes</span>`,
        viewsHtml: views([{ current: "edit", open: true, panel: "c4-panel", inView: { edit: "c4-v-draft", runs: "c4-v-runs", versions: "c4-v-versions" }, tabs: { edit: "c4-tab-edit" } }], "c4"),
        end: `
            <!-- Autosave indicator (§3.4): one polite region, always mounted; only the words change. -->
            ${withTry(status.trim())}
            <!-- Publish: explicit (§3.3). Disabled states name their reason, next to it. -->${withTry(pubBtns).replace(/<div class="c4-publish"([^>]*)>\s*(<button[^\n]*<\/button>)\s*(<span class="oaf-disabled-reason"[^\n]*<\/span>)\s*<\/div>/g, '<div class="c4-publish"$1>\n                $3\n                $2\n              </div>')}`,
        more: AGENT_MENU("c4-menu"),
      }) +
        stage({ P: "c4", title: "Draft diagram: every saved change shows here", tools: LIST_SWITCH(), graph: d.graph, outline: d.outline }) +
        `
        <!-- v1.8 the ONE right container: the draft (tabs Edit | Try draft), Runs, Versions. -->` +
        container({
          id: "c4-panel",
          noun: "panel",
          closeHref: "agent-edit.html?drawer=closed",
          current: "c4-v-draft",
          views: [
            draftView("c4", {
              form: d4.form,
              banners: banners.trim(),
              tryBody: `${tryTools(d4.tryCaption)}
              ${tryConv}`,
              tryComposer: d4.tryComposer,
              tabStates: { edit: "-try", try: "try" },
            }),
            runsView("c4"),
            versionsView("c4"),
          ],
        }),
    ) +
    foot(`
  <!-- ===================== Publish: modal sheet, explained, with checks (§3.3) ===================== -->
  ${sheetFixed}`);
  out("agent-edit.html", html);
}

// =====================================================================================================================
// R3 · agent-anatomy.html — the agent page anatomy: bar, ⋯ menu, and the container's Runs / Versions views
{
  const states = "default menu runs versions";
  Object.assign(ctx, { def: "default", all: states.split(" "), defRole: "" });
  const d = diagram(published(null), "r3", { mode: "link", href: toField, label: "Daily news diagram", hint: "Each item opens its settings in the Edit panel." });
  const dv = diagram(published(null), "r3v", { mode: "link", href: toDetail("r3v"), label: "Daily news diagram", hint: "Each item opens its details." });
  const d3 = draftSource("v3");
  const details = nodeViews(published(null), "r3v", { who: "role" });
  const moreFor = (st, role, id, open, viewer) => `
          <div class="oaf-canvas__more"${vis(st)}${roles(role)}>${AGENT_MENU(id, { open, viewer })}
          </div>`;

  const html =
    head({
      comment: `  R3 · agent-anatomy.html — the agent page anatomy (agent page round, phase 2a; proposal §4.5). The page IS the diagram
  (immersive, no drawer). A compact floating bar replaces the page header and the 4 route tabs: back to Agents · name +
  status/version · views Use · Edit · Runs · Versions · the one primary (Publish, only with unpublished changes) · ⋯
  (Explain, Change with the assistant, Copy, Unpublish; Delete separated). v1.8: every view opens in the ONE right
  container (one view per bar choice), and a node opens its field in Edit (editors) or its details (viewers).
  States: default (the mockup notes, a view of the container) · menu (⋯ open, container closed, so the menu overlaps
  nothing) · runs (Runs view: a run opens on the diagram or full page) · versions (Versions view). ?role=viewer
  (decision 3): no Edit, ⋯ keeps only Explain, nodes open read-only details. Generated by tools/agent-page/screens.mjs.`,
      title: "Daily news · Anatomy · OAF",
      state: "default",
      states,
      metas: `\n  <meta name="oaf-roles" content="viewer">`,
      style: `${DRAFT_STYLE}
    .r3-notes { display: flex; flex-direction: column; gap: var(--oaf-space-stack-sm); padding-inline-start: var(--oaf-space-stack-lg); margin: 0; color: var(--oaf-color-fg-muted); }`,
    }) +
    main(
      bar({
        badges: `${PUB()}
            ${RO(null, "viewer")}`,
        viewsHtml: views([{ current: null, panel: "r3-panel", inView: { edit: "r3-v-draft", runs: "r3-v-runs", versions: "r3-v-versions" }, tabs: { edit: "c4-tab-edit" } }], "r3"),
        moreRaw: moreFor("menu", "-viewer", "r3-menu", true) + moreFor("menu", "viewer", "r3-menu-viewer", true, true) + moreFor("-menu", "-viewer", "r3-menu-2", false) + moreFor("-menu", "viewer", "r3-menu-viewer-2", false, true),
      }) +
        stage({
          P: "r3",
          title: "Daily news diagram",
          tools: LIST_SWITCH(),
          graph: `<div${roles("-viewer")}>\n${d.graph}\n</div>\n<div${roles("viewer")}>\n${dv.graph}\n</div>`,
          outline: `<div${roles("-viewer")}>\n${d.outline}\n</div>\n<div${roles("viewer")}>\n${dv.outline}\n</div>`,
        }) +
        container({
          id: "r3-panel",
          noun: "panel",
          openStates: "default runs versions",
          current: "r3-v-notes",
          views: [
            {
              id: "r3-v-notes",
              label: "Mockup notes",
              icon: "info",
              title: "Mockup notes · §4.5",
              titleId: "r3-notes-title",
              viewStates: "default",
              body: `
              <ol class="r3-notes oaf-text-caption">
                <li>Entering an agent opens its diagram on the whole screen, with no drawer: the floating menu button opens it on top.</li>
                <li>The header is a compact floating bar: back to Agents, name with status and version, the views and a single primary action (Publish, only with unpublished changes).</li>
                <li>Use, Edit, Runs and Versions are not tabs and not pages: each opens its own view of ONE right container that slides in over the canvas (wide or narrow). Edit has two tabs, Edit | Try draft. It closes to a ribbon on the edge, named after what it last showed, that reopens it there. The diagram glides to the centre of what is left.</li>
                <li>Selecting a node opens the container on Edit, on that node’s field: the form is the node’s settings. People who can’t edit, and Use, get the node’s read-only details. Esc or × go back to the node.</li>
                <li>Use lights up the nodes as the run advances; a run from Runs draws itself on the diagram, or opens as a full page.</li>
                <li>No metadata line: model and memory are already on the Agent node; who published and when, in Versions.</li>
                <li>“More actions” menu, at the end of the bar: Explain, Change with the assistant, Copy, Unpublish; Delete set apart and in a danger tone.</li>
                <li>Read-only (<a class="oaf-link" href="agent-anatomy.html?role=viewer">see</a>): no Edit and no actions that change things; in Use, a line says why and whom to ask for permission.</li>
                <li>Below 600 px the list shows first (with “View diagram”) and the container is a bottom sheet with the same views.</li>
              </ol>`,
            },
            { ...runsView("r3"), viewStates: "runs" },
            { ...versionsView("r3"), viewStates: "versions" },
            draftView("r3", { form: d3.form, tryBody: EMPTY_TRY(d3.tryCaption), tryComposer: d3.tryComposer }),
            ...details,
          ],
        }),
    ) +
    foot();
  out("agent-anatomy.html", html);
}
console.log("generated");
