// Generates the agent page screens (phase 2a; v1.8 one right container; v1.11 one panel with tabs): agent-diagram,
// agent-use, agent-edit, agent-anatomy. node screens.mjs  (reads the pre-round originals from ./source for the
// conversation, form and panels)
//
// v1.11 (team decision): ONE right panel with tabs Chat · Edit · Runs · Versions (the floating bar's view buttons and
// the draft's Edit | Try draft tabs are gone). Chat replaces Use and Try draft: editors pick "Published v3 | Draft" at
// its top (remembered; the Draft composer has its own border token and says "To: Draft"); viewers (use-only) have no
// selector and see only Chat and Runs (their own runs). A node opens Edit on its field (editors) or its read-only details
// inside Chat (viewers). The ribbon is named after the last tab and reopens it; × / Esc close the whole panel.
// v1.12 (team decision: the panel variant adopted): the identity (h1 name, status/version, Unpublished changes, save
// state), Publish and ⋯ live in the panel head above the tabs; no chip, no ?variant=. The panel starts OPEN on entry
// (Chat; Edit when the URL or state says so); closed, the ribbon carries flags (Unpublished, Needs you, 1 problem).
// v1.13: the status / version badges sit on the head's first row beside ⋯ (the name ≤ 2 lines, title = the full name);
// the save state and Publish share a second row only while there is a draft. The nav button is the Menu ribbon on the
// left edge; both ribbons are level with the × of what they open. agent-use also starts as the peek on a phone; the
// peek shows "Needs you" / "1 problem" (PEEK_FLAG) so a closed sheet never hides them. agent-diagram ?state=long-name.
import { writeFileSync } from "node:fs";
import { ROOT, ORIG, read, between, ctx, vis, roles, ic, badge, rs, diagram, shell, head, foot, flag, AGENT_MENU, stage, LIST_SWITCH, panel, UNPUBLISHED } from "./lib.mjs";
import { published, EMPTY, v4Draft } from "./data.mjs";

// vis() and roles() may both hide one element: keep a single `hidden` attribute per tag
const dedupeHidden = (html) => html.replace(/<[a-z][^<>]*>/g, (tag) => { let n = 0; return tag.replace(/\shidden(?=[\s>])/g, (m) => (n++ ? "" : m)); });
const out = (name, html) => writeFileSync(`${ROOT}/screens/${name}`, dedupeHidden(html));
const PUB = (st) => `<span class="oaf-badge" data-tone="success"${vis(st)}>${ic("dot")}Published v3</span>`;
// v1.11: the viewer is a use-only person (team decision 1): Chat and their own Runs, no Edit, no Versions
const USE_ONLY = (st, role) => `<span class="oaf-badge oaf-badge--outline"${st ? vis(st) : ""}${role ? roles(role) : ""}>${ic("eye")}Use only</span>`;
const strip = (h) => h.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const main = (inner) => `${shell()}

    <div class="oaf-main">
      <main id="main" class="oaf-canvas" tabindex="-1">${inner}
      </main>
    </div>`;
// v1.12: the essential state the closed panel's ribbon keeps in view
const FLAG_UNPUBLISHED = (states) => flag({ tone: "warning", icon: "pencil", text: "Unpublished", sr: "changes", states });
const FLAG_NEEDS_YOU = (states) => flag({ tone: "warning", icon: "hand", text: "Needs you", states });
// v1.13: the same essentials in the head's badges, shown only in the phone's peek (the closed bottom sheet has no ribbon)
const PEEK_FLAG = ({ tone, icon, text, states }) => `<span class="oaf-badge oaf-dock__peek-flag" data-tone="${tone}"${vis(states)}>${ic(icon)}${text}</span>`;
// v1.13: the long agent name that exercises the head's two-line clamp (CONTRIBUTING-SCREENS.md fixtures)
const LONG_NAME = "Daily tech news for the Acme leadership team: five stories with sources every weekday, and a summary of the week on Mondays";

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
  conv: "People start a run by sending it a message in Chat.",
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

// a node's read-only details, for use-only viewers: a drill-in of the Chat tab (back to the chat). What it is, its
// account (never the address), what it does; in a run, what it did there.
function nodeViews(data, P, { run, chat } = {}) {
  const one = (n, { kind, value }) => {
    const meta = (n.meta ?? []).join("");
    const notes = (n.notes ?? []).join("");
    return {
      id: detailId(P, n.key),
      icon: n.icon,
      title: n.name,
      titleId: `${detailId(P, n.key)}-title`,
      back: { view: chat, label: "Chat" },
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
                  <p class="oaf-disabled-reason">${ic("lock")}<span>You can use Daily news, not change it: ask <strong>admin</strong> for permission to edit it.</span></p>`,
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

// ---------------------------------------------------------------------------------------------------------------------
// The tabs. `notViewer` / `onlyViewer`: the attributes that hide a thing from use-only viewers (a role on most pages, the
// viewer states on agent-diagram)
const TAB = {
  chat: { key: "chat", label: "Chat", icon: "conversation" },
  edit: { key: "edit", label: "Edit", icon: "pencil" },
  runs: { key: "runs", label: "Runs", icon: "runs" },
  versions: { key: "versions", label: "Versions", icon: "versions" },
};

// Runs (v1.11: viewers see only their own runs)
function runsView(P, { here = false, notViewer = "", onlyViewer = "" } = {}) {
  const runRow = (title, kind, who, when, dur, status, statusIcon, statusText, href, diagramHref, setState, mine) => `
                    <li class="oaf-list__row"${mine ? "" : notViewer}>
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
    title: "Runs",
    titleId: `${P}-runs-title`,
    tools: `
                  <p class="oaf-text-caption oaf-muted"><span${notViewer}>Every run, newest first</span><span${onlyViewer}>Your runs, newest first</span></p>
                  <span class="oaf-menu-anchor"${notViewer}>
                    <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="${P}-runs-filter">All ${ic("chevron-down")}</button>
                    <div class="oaf-menu" id="${P}-runs-filter" role="menu" aria-label="Filter runs" hidden>
                      <button class="oaf-menu__item" role="menuitemradio" aria-checked="true" type="button">All</button>
                      <button class="oaf-menu__item" role="menuitemradio" aria-checked="false" type="button">With problems</button>
                      <button class="oaf-menu__item" role="menuitemradio" aria-checked="false" type="button">Needs you</button>
                      <button class="oaf-menu__item" role="menuitemradio" aria-checked="false" type="button">Mine</button>
                      <button class="oaf-menu__item" role="menuitemradio" aria-checked="false" type="button">Draft runs</button>
                    </div>
                  </span>`,
    body: `
                  <ul class="oaf-list" aria-label="Latest runs">${runRow("“give me today’s news”", "Conversation", "You", '<time datetime="2026-12-12T10:32">Today 10:32 AM</time>', "18 s", "succeeded", "circle-check", "Done", "run.html", "agent-use.html?state=done", "", true)}${runRow("Every day at 8:00 AM", "Schedule", "", '<time datetime="2026-12-12T08:00">Today 8:00 AM</time>', "2 min 55 s · v2", "failed", "circle-x", "Failed", "agent-diagram.html?state=run-trace", "", here ? "run-trace" : "")}${runRow("“Weekly AI summary”", "Conversation", "Marta Gil", "Yesterday", "21 s", "succeeded", "circle-check", "Done", "", "")}${runRow("Weekly newsletter", "Workflow", "", "Mon, Dec 8", "25 s", "succeeded", "circle-check", "Done", "", "")}${runRow("“What happened with the chips?”", "Conversation", "You", "Dec 9", "16 s", "succeeded", "circle-check", "Done", "", "", "", true)}
                  </ul>
                  <p class="oaf-text-caption oaf-muted">A title opens the run (the full run page, or the run drawn on this diagram); ${ic("diagram")}<span class="oaf-sr-only">the diagram button</span> draws it on the diagram.<span${notViewer}> <a class="oaf-link" href="#">View all 48 runs</a></span></p>
                  <p class="oaf-text-caption oaf-muted"${notViewer}>Each run shows the version it ran on. Draft runs (Chat on Draft) show only to people who can edit Daily news.</p>
                  <p class="oaf-text-caption oaf-muted"${onlyViewer}>You see the runs you started. People who can edit Daily news see every run.</p>`,
  };
}
function versionsView(P) {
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
                            <button class="oaf-menu__item" role="menuitem" type="button">${ic("retry")}Restore as draft</button>
                          </div>
                        </span>`}
                      </div>
                    </li>`;
  return {
    id: `${P}-v-versions`,
    title: "Versions",
    titleId: `${P}-versions-title`,
    body: `
                  <ul class="oaf-list" aria-label="Published versions">${verRow(3, true, "Luis Romero", '<time datetime="2026-12-12T08:14" title="Dec 12, 2026, 8:14 AM">2 h ago</time>', "Wording: two sentences per story.")}${verRow(2, false, "Marta Gil", "Dec 3", "Adds Trusted sources and email.send (needs approval). Today’s 8:00 AM run used it.")}${verRow(1, false, "You", "Nov 28", "First version: 5 stories with sources.")}
                  </ul>
                  <p class="oaf-text-caption oaf-muted">Restoring an older version copies it into the draft; nothing changes for others until you publish.</p>`,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// The draft: the Edit form (v3 = no changes yet, agent-diagram / agent-use / agent-anatomy; v4 = agent-edit's draft)
// and the draft conversation (Chat on Draft)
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
  const tryComposer = between(o, '<div class="oaf-composer-dock">', "\n          </section>", { incl: true })
    .replace(/\n          <\/section>$/, "")
    .replaceAll('<span class="oaf-composer__context">Draft</span>', '<span class="oaf-composer__context">To: Draft</span>')
    .replaceAll('<form class="oaf-composer" aria-label="Message the Daily news draft"', '<form class="oaf-composer" data-target="draft" aria-label="Message the Daily news draft"')
    .replaceAll("Write a message to try the draft…", "Write a message to the draft…")
    .replaceAll("Offline: you can try it when the connection is back.", "Offline: you can send it when the connection is back.");
  return { o, form, tryComposer };
}

const DRAFT_STYLE = `    .c4-form { display: flex; flex-direction: column; gap: var(--oaf-space-stack-xl); }
    .c4-section { display: flex; flex-direction: column; gap: var(--oaf-space-stack-lg); }
    .c4-instructions { min-height: calc(var(--oaf-text-ui-line) * 11 + 2 * var(--oaf-space-stack-sm)); }
    .c4-group { display: flex; flex-direction: column; }
    .c4-confirm { display: flex; flex-direction: column; gap: var(--oaf-space-stack-sm); padding-inline-start: calc(var(--oaf-size-icon-sm) + var(--oaf-space-inline-sm)); }
    .c4-sub { padding-inline-start: calc(var(--oaf-size-icon-sm) + var(--oaf-space-inline-sm)); }`;

// Edit: the form (the settings of every node: a node opens this tab on its own field)
const editView = (P, { form, banners = "", viewStates, stateTarget }) => ({
  id: `${P}-v-edit`,
  title: "Edit",
  titleId: `${P}-edit-title`,
  viewStates,
  stateTarget,
  body: `
                  <p class="oaf-text-caption oaf-muted">It saves on its own and shows on the diagram. Select something on the diagram to go to its field.</p>${banners ? `
                  ${banners}` : ""}
                  ${form}`,
});

// Chat (replaces Use and Try draft). Editors: "Published v3 | Draft" radios at its top, each target with its own
// conversation (both mounted) and composer ("To: Published v3" / "To: Draft", the draft one with its own border).
// Viewers: no selector, Published only. checked: { pub, draft } = data-checked-states (a state that picks a target);
// suggest: the Edit tab id when the draft has unpublished changes (entering Chat from Edit suggests Draft)
const pubComposer = (P) => `
                  <div class="oaf-composer-dock">
                    <form class="oaf-composer" aria-label="Message Daily news">
                      <label class="oaf-sr-only" for="${P}-msg-pub">Message</label>
                      <textarea class="oaf-composer__input" id="${P}-msg-pub" rows="2" placeholder="Write a message…" aria-keyshortcuts="Enter Meta+Enter Control+Enter"></textarea>
                      <div class="oaf-composer__bar">
                        <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm" type="button" aria-label="Attach file">${ic("paperclip")}</button>
                        <span class="oaf-composer__context">To: Published v3</span>
                        <span class="oaf-composer__hint"><kbd class="oaf-kbd">⏎</kbd> Send · <kbd class="oaf-kbd">⇧⏎</kbd> New line</span>
                        <button class="oaf-btn oaf-btn--icon oaf-btn--sm oaf-composer__send" type="submit" aria-label="Send" aria-disabled="true" aria-describedby="${P}-msg-pub-why">${ic("arrow-up")}</button>
                        <span class="oaf-sr-only" id="${P}-msg-pub-why">Write a message to send it.</span>
                      </div>
                    </form>
                  </div>`;
const convTools = (extra = "") => `
                  <p class="oaf-text-caption oaf-muted">Doesn’t remember earlier messages: each message stands on its own.</p>${extra}`;
const NEW_CONV = `
                  <button class="oaf-btn oaf-btn--ghost oaf-btn--icon oaf-btn--sm" type="button" aria-label="New conversation">${ic("plus")}</button>`;
const EMPTY_PUB = `
                  <p class="oaf-text-caption oaf-muted">No messages yet. Each message you send is a run of Published v3.</p>`;
const EMPTY_DRAFT = `
                  <p class="oaf-text-caption oaf-muted">Nothing sent to the draft yet. Messages here run the draft as you see it (anything pending is saved first), never what’s published. Only people who can edit Daily news see these runs.</p>`;
function chatView(P, { selector = "", checked = null, suggest = null, pub, draft, emptyNote = "" }) {
  const pane = (key, b, hidden) => `
                <div class="oaf-dock__pane" id="${P}-chat-${key}" data-live-scope${hidden ? " hidden" : ""}>
                  <p class="oaf-sr-only" role="status" data-live></p>
                  <div class="oaf-dock__body">
                  <div class="oaf-dock__tools">${b.tools ?? convTools(NEW_CONV)}
                  </div>${b.body}
                  </div>
                  <div class="oaf-dock__foot">${b.foot}
                  </div>
                </div>`;
  const radio = (val, label, icon, on, st) => `
                    <label class="oaf-segmented__item"><input class="oaf-segmented__input" type="radio" name="${P}-target" value="${val}" data-show="${P}-chat-${val}"${on ? " checked" : ""}${st ? ` data-checked-states="${st}"` : ""}>${ic(icon)}${label}</label>`;
  return {
    id: `${P}-v-chat`,
    title: "Chat",
    titleId: `${P}-chat-title`,
    raw: `
                <div class="oaf-dock__target"${selector}>
                  <div class="oaf-segmented" role="radiogroup" aria-label="Send messages to" data-remember="oaf.chatTarget">${radio("published", "Published v3", "dot", !checked?.draftDefault, checked?.pub)}${radio("draft", "Draft", "dot-empty", !!checked?.draftDefault, checked?.draft)}
                  </div>${suggest ? `
                  <p class="oaf-dock__suggest" data-suggest="${suggest}" hidden>${ic("pencil")}<span>Your changes aren’t published. To try them, send to Draft.</span><button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button" data-target-pick="draft">Send to Draft</button></p>` : ""}
                </div>${emptyNote}${pane("published", pub, !!checked?.draftDefault)}${draft ? pane("draft", draft, !checked?.draftDefault) : ""}`,
  };
}

// =====================================================================================================================
// D1 · agent-diagram.html — what entering an agent opens (the panel closed: the whole diagram)
{
  const states = "default draft-changes problem empty node-selected outline viewer viewer-node run-trace long-name";
  Object.assign(ctx, { def: "default", all: states.split(" "), defRole: "" });
  const o = read(`${ORIG}/agent-diagram.html`);
  const VIEWER = "viewer viewer-node";
  const NOT_VIEWER = vis("-viewer -viewer-node");
  const ONLY_VIEWER = vis(VIEWER);
  // editors: a node opens the Edit tab on its field; viewers (state viewer): its read-only details in Chat
  const pub = diagram(published("diagram"), "d1", { mode: "link", href: toField, label: "Daily news diagram", hint: "Each item opens its settings in the Edit tab." });
  const pubV = diagram(published("diagram"), "d1v", { mode: "link", href: toDetail("d1v"), label: "Daily news diagram", hint: "Each item opens its details." });
  const emp = diagram(EMPTY, "d1e", { mode: "link", href: toField, label: "New draft diagram", hint: "Each item opens its settings in the Edit tab." });
  const runPanel = between(o, '<div class="d1-panel-section">\n                <h3 class="oaf-h3">Next step</h3>', "</section>\n          </div>", { incl: true });
  const runBody = runPanel.slice(0, runPanel.lastIndexOf("</section>")).trim().replace(/d1-panel-section/g, "oaf-dock__section");
  const d3 = draftSource("v3");
  const details = nodeViews(published(null), "d1v", { chat: "d1-v-chat" });
  details.find((v) => v.id === detailId("d1v", "email")).viewStates = "viewer-node";
  const badges = `${PUB("-empty")}
            ${UNPUBLISHED("draft-changes")}
            <span class="oaf-badge"${vis("empty")}>${ic("dot-empty")}Draft</span>
            ${USE_ONLY(VIEWER)}
            ${PEEK_FLAG({ tone: "danger", icon: "alert-circle", text: "1 problem", states: "problem" })}`;
  const save = `
                  <span role="status">
                    <span class="oaf-inline-status" data-tone="success"${vis("draft-changes")}>${ic("check")}Saved · 5 s ago</span>
                    <span class="oaf-inline-status" data-tone="success"${vis("node-selected")}>${ic("check")}Saved · 2 s ago</span>
                    <span class="oaf-inline-status" data-tone="success"${vis("empty")}>${ic("check")}Saved · 3 s ago</span>
                  </span>`;
  const publish = `
                  <a class="oaf-btn oaf-btn--primary" href="agent-edit.html?state=publish"${vis("draft-changes empty")}>${ic("external")}Publish</a>`;
  const more = `
            <div${NOT_VIEWER}>${AGENT_MENU("d1-menu")}
            </div>
            <div${ONLY_VIEWER}>${AGENT_MENU("d1-menu-viewer", { viewer: true })}
            </div>`;

  const PANEL_D1 = panel({
          id: "d1-panel",
          peekOnEntry: true,
          P: "d1",
          label: "Daily news panel",
          closeHref: "agent-diagram.html?drawer=closed",
          openStates: "node-selected run-trace viewer-node",
          identity: { name: `<span${vis("-long-name")}>Daily news</span><span${vis("long-name")}>${LONG_NAME}</span>`, badges, save, publish, more },
          flags: `${FLAG_UNPUBLISHED("draft-changes")}${flag({ tone: "danger", icon: "alert-circle", text: "1 problem", states: "problem" })}`,
          tabs: [
            {
              ...TAB.chat,
              views: [
                chatView("d1", {
                  selector: vis("-viewer -viewer-node -empty"),
                  checked: { pub: "-empty", draft: "empty" },
                  emptyNote: `
                <p class="oaf-text-caption oaf-muted oaf-dock__target"${vis("empty")}>Not published yet: every message runs the draft.</p>`,
                  pub: { body: EMPTY_PUB, foot: pubComposer("d1") },
                  draft: { body: EMPTY_DRAFT, foot: `\n                  ${d3.tryComposer}` },
                }),
                ...details,
              ],
            },
            { ...TAB.edit, attrs: NOT_VIEWER, views: [editView("d1", { form: d3.form, viewStates: "node-selected", stateTarget: "c4-t-email" })] },
            {
              ...TAB.runs,
              views: [
                runsView("d1", { here: true, notViewer: NOT_VIEWER, onlyViewer: ONLY_VIEWER }),
                {
                  id: "d1-v-run",
                  icon: "runs",
                  title: "8:00 AM run",
                  titleId: "d1-run-title",
                  viewStates: "run-trace",
                  back: { view: "d1-v-runs", label: "Runs", state: "default" },
                  body: `
                  <p class="oaf-cluster" data-gap="xs">${rs("failed", "circle-x", "Failed")}<span class="oaf-muted oaf-text-caption">Schedule · today 8:00 AM · <span class="oaf-num">2 min 55 s</span></span></p>
                  <p class="oaf-cluster" data-gap="xs">${badge("info", "versions", "Ran on v2 — current is v3")}<a class="oaf-link" href="agent-anatomy.html?state=versions">View version 2</a></p>
                  <p><a class="oaf-link" href="run.html">Open the full run page</a></p>
                  ${runBody}`,
                },
              ],
            },
            { ...TAB.versions, attrs: NOT_VIEWER, views: [versionsView("d1")] },
          ],
        });
  const html =
    head({
      comment: `  D1 · agent-diagram.html — entering an agent opens its diagram on the whole viewport (agent page round, phase 2a;
  v1.11–v1.12; proposal §4.5 anatomy, §4.7 diagram, §3.4 autosave, §4.6 errors). Immersive shell: no drawer, only the
  floating menu button. v1.12: no chip on the canvas; the identity (h1 name · status/version · save state · Publish · ⋯)
  heads the ONE right panel, above its tabs Chat · Edit · Runs · Versions, and the panel starts OPEN on Chat. × or Esc
  close it; its ribbon on the right edge (named after the last tab, with a flag for Unpublished changes or a problem)
  reopens it; Alt+Shift+C / E / R / V open a tab.
  Selecting a node opens Edit on that node's field (the form IS the settings) and the node stays selected; × or Esc
  close the whole panel from any tab and focus goes back to the node. Use-only viewers have Chat and Runs (their own)
  only; a node opens its read-only details inside Chat.
  States: default (Published v3, panel open on Chat) · draft-changes (vs v3, Publish) · problem (node in error) · empty (a new
  draft: what "Create" lands on) · node-selected (Edit tab, scrolled to email.send's fields) · outline ("View as list",
  the accessible alternative; the default below 600 px) · viewer (use-only) · viewer-node (read-only details of
  email.send) · run-trace (a run drawn on the diagram, its steps in the Runs tab; opened from Runs or from the run page)
  · long-name (v1.13: the default page with a long agent name: the head's h1 stops at two lines with an ellipsis, its
  title and accessible name keep every word, and the badges stay beside ⋯).
  Generated by tools/agent-page/screens.mjs: edit the generator, not this file.`,
      title: "Daily news · OAF",
      state: "default",
      states,
      metas: `\n  <meta name="oaf-levels" content="technical">`,
      style: DRAFT_STYLE,
    }) +
    main(
        `
        <!-- v1.12 the ONE right panel, OPEN on entry on Chat; its head is the page header (identity, Publish, ⋯).
             node-selected = Edit on email.send's fields (autosave §3.4; removing a safeguard waits for confirmation);
             run-trace = the run's steps in Runs; viewer-node = a node's read-only details in Chat. -->` +
        PANEL_D1 +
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
            <p class="oaf-disabled-reason"${vis(VIEWER)}>${ic("lock")}<span>Use only: you see how it works, not account addresses, credentials or the full instructions. Ask <strong>admin</strong> for edit permission.</span></p>
            <p class="oaf-diagram-view__legend"${vis("run-trace")}>${ic("versions")}<span>The diagram shows <strong>v2</strong>, the version this run used.</span></p>`,
          graph: `<div${vis(`-empty -${VIEWER.replace(" ", " -")}`)}>\n${pub.graph}\n</div>\n<div${vis(VIEWER)}>\n${pubV.graph}\n</div>\n<div${vis("empty")}>\n${emp.graph}\n</div>`,
          outline: `<div${vis(`-empty -${VIEWER.replace(" ", " -")}`)}>\n${pub.outline}\n</div>\n<div${vis(VIEWER)}>\n${pubV.outline}\n</div>\n<div${vis("empty")}>\n${emp.outline}\n</div>`,
        }),
    ) +
    foot();
  out("agent-diagram.html", html);
}

// =====================================================================================================================
// R1 · agent-use.html — Chat on Published v3: the conversation in the panel, the run lighting up the nodes
{
  const o = read(`${ORIG}/agent-use.html`);
  const seq = between(o, '<meta name="oaf-sequence" content="', '">', { incl: false });
  const states = "starting slow-start queued working needs-you done failed timed-out cancelled";
  const all = [...states.split(" "), ...seq.split(" ").map((p) => p.split(":")[0])];
  Object.assign(ctx, { def: "starting", all, defRole: "" });
  // editors: a node opens Edit on its field; use-only viewers (?role=viewer): its read-only details inside Chat
  const d = diagram(published("use"), "r1", { mode: "link", href: toField, label: "Daily news diagram, with the run in progress", hint: "Each item opens its settings in the Edit tab." });
  const dv = diagram(published("use"), "r1v", { mode: "link", href: toDetail("r1v"), label: "Daily news diagram, with the run in progress", hint: "Each item opens its details beside the chat." });
  let thread = between(o, '<div class="oaf-conversation r1-thread">', "<!-- ============ Composer (sticky) ============ -->", { incl: true });
  thread = thread.slice(0, thread.lastIndexOf("</div>") + 6);
  thread = thread.replace("<h2>Tech · Saturday, December 12</h2>", "<h3>Tech · Saturday, December 12</h3>").replace("<h3>Why it matters</h3>", "<h4>Why it matters</h4>");
  let composer = between(o, '<div class="oaf-composer-dock">', "</section>\n      </main>", { incl: true });
  composer = composer.slice(0, composer.lastIndexOf("</div>") + 6).replaceAll('<span class="oaf-composer__context">Published v3</span>', '<span class="oaf-composer__context">To: Published v3</span>');
  const details = nodeViews(published("use"), "r1v", { run: true, chat: "r1-v-chat" });
  const d3 = draftSource("v3");

  const PANEL_R1 = panel({
          id: "r1-dock",
          peekOnEntry: true,
          P: "r1",
          label: "Daily news panel",
          closeHref: "agent-use.html?drawer=closed",
          identity: {
            badges: `${PUB()}
                ${USE_ONLY(null, "viewer")}
                ${PEEK_FLAG({ tone: "warning", icon: "hand", text: "Needs you", states: "needs-you" })}`,
            more: `
                  <div${roles("-viewer")}>${AGENT_MENU("r1-menu")}
                  </div>
                  <div${roles("viewer")}>${AGENT_MENU("r1-menu-viewer", { viewer: true })}
                  </div>`,
          },
          flags: FLAG_NEEDS_YOU("needs-you"),
          tabs: [
            {
              ...TAB.chat,
              selected: true,
              views: [
                chatView("r1", {
                  selector: roles("-viewer"),
                  pub: {
                    tools: convTools(`
                  <span class="oaf-menu-anchor">
                    <button class="oaf-btn oaf-btn--ghost oaf-btn--sm" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="conv-menu">Conversations ${ic("chevron-down")}</button>
                    <div class="oaf-menu" id="conv-menu" role="menu" aria-label="Conversations" hidden>
                      <button class="oaf-menu__item" role="menuitem" type="button">${ic("plus")}New conversation</button>
                      <hr class="oaf-menu__sep">
                      <button class="oaf-menu__item" role="menuitem" type="button">give me today’s news<span class="oaf-menu__hint">10:32 AM</span></button>
                      <button class="oaf-menu__item" role="menuitem" type="button">Weekly AI summary<span class="oaf-menu__hint">Yesterday</span></button>
                      <button class="oaf-menu__item" role="menuitem" type="button">What happened with the chips?<span class="oaf-menu__hint">Dec 9</span></button>
                    </div>
                  </span>`),
                    body: `
                  ${thread}`,
                    foot: `
                  ${composer}`,
                  },
                  draft: { body: EMPTY_DRAFT, foot: `\n                  ${d3.tryComposer}` },
                }),
                ...details,
              ],
            },
            { ...TAB.edit, attrs: roles("-viewer"), views: [editView("r1", { form: d3.form })] },
            { ...TAB.runs, views: [runsView("r1", { notViewer: roles("-viewer"), onlyViewer: roles("viewer") })] },
            { ...TAB.versions, attrs: roles("-viewer"), views: [versionsView("r1")] },
          ],
        });
  const html =
    head({
      comment: `  R1 · agent-use.html — Chat on Published v3 (agent page round, phase 2a; v1.5 drawer; v1.11 one panel with tabs;
  proposal §4.1–4.3, §4.5, §4.7): the published agent's diagram on the whole viewport and the unified conversation (one
  message = one run) in the Chat tab of the ONE right panel, which slides in from the right edge. The diagram is centred
  in what it leaves free, so as the run advances the nodes it goes through light up: Conversation → Agent → Trusted
  sources → web_search → output; email.send says "Needs you" while the approval waits above the composer. v1.11: Chat
  replaces Use and Try draft: editors pick "Published v3 | Draft" at its top (remembered; never switched by itself);
  use-only viewers (?role=viewer) have no selector and only the Chat and Runs tabs. Editors' nodes open Edit on their
  field; viewers' nodes open their read-only details inside Chat (what it did in this run). The ribbon is named after
  the last tab. Below 600 px it is a bottom sheet with the same tabs that starts as its peek (v1.13; “Needs you” shows in the peek). ?drawer=closed shows the ribbon, ?drawer=wide the
  wide panel.
  States: ?state=starting|slow-start|queued|working|needs-you|done|failed|timed-out|cancelled · ?demo=timeline plays §4.2
  (internal t-* states) · ?level=technical opens "Technical details" in the failed card. Generated by
  tools/agent-page/screens.mjs.`,
      title: "Daily news · Chat · OAF",
      state: "starting",
      states,
      metas: `\n  <meta name="oaf-sequence" content="${seq}">\n  <meta name="oaf-levels" content="technical">\n  <meta name="oaf-roles" content="viewer">`,
      style: `${DRAFT_STYLE}
    .r1-thread { margin: 0; }
    .r1-empty { align-self: center; text-align: center; padding-block: var(--oaf-space-stack-2xl); max-width: var(--oaf-container-sm); }
    .r1-jump { display: flex; justify-content: center; gap: var(--oaf-space-inline-xs); padding-bottom: var(--oaf-space-stack-sm); }`,
    }) +
    main(
        `
        <!-- Chat (§4.1) in the one right panel, open on entry; its head is the page header. One live region per
             conversation (mounted empty). -->` +
        PANEL_R1 +
        stage({
          P: "r1",
          title: "Daily news diagram, with the run in progress",
          tools: LIST_SWITCH(),
          graph: `<div${roles("-viewer")}>\n${d.graph}\n</div>\n<div${roles("viewer")}>\n${dv.graph}\n</div>`,
          outline: `<div${roles("-viewer")}>\n${d.outline}\n</div>\n<div${roles("viewer")}>\n${dv.outline}\n</div>`,
        }),
    ) +
    foot();
  out("agent-use.html", html);
}

// =====================================================================================================================
// C4 · agent-edit.html — Edit: the draft's form in the panel, its changes visible on the diagram
{
  const states = "saved saving offline conflict lock-lost needs-confirmation publish try";
  Object.assign(ctx, { def: "saved", all: states.split(" "), defRole: "" });
  // the source page told the agent's first day; this round it is the v3 agent's draft of v4 (= agent-diagram
  // ?state=draft-changes): 3 stories, 3 min limit, new webhook, files.list removed
  const d4 = draftSource("v4");
  const o = d4.o;
  // the draft conversation (§3.3, now Chat on Draft): the source page's conversation, on the v4 draft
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
  const d = diagram(v4Draft(), "c4", { mode: "link", href: toField, label: "Diagram of the Daily news v4 draft", hint: "Each item opens its settings in the Edit tab." });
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
  // ?state=try (Chat on Draft) is the saved draft with the other tab: same status and Publish as saved
  const withTry = (h) => h.replaceAll('data-states="saved publish"', 'data-states="saved publish try"').replaceAll('data-states="saved saving publish"', 'data-states="saved saving publish try"');
  const save = `
                  <!-- Autosave indicator (§3.4): one polite region, always mounted; only the words change. -->
                  ${withTry(status.trim())}`;
  const publish = `
                  <!-- Publish: explicit (§3.3). Disabled states name their reason, next to it. -->${withTry(pubBtns).replace(/<div class="c4-publish"([^>]*)>\s*(<button[^\n]*<\/button>)\s*(<span class="oaf-disabled-reason"[^\n]*<\/span>)\s*<\/div>/g, '<div class="c4-publish"$1>\n                $3\n                $2\n              </div>')}`;
  const badges = `${PUB()}
            ${UNPUBLISHED()}`;
  const identity = { badges, save, publish, more: AGENT_MENU("c4-menu") };

  const html =
    head({
      comment: `  C4 · agent-edit.html — Edit (agent page round, phase 2a; v1.11; proposal §3.3–3.4, §4.5, §4.7): the draft's form in
  the Edit tab of the ONE right panel beside its diagram, so what is being edited stays visible: the field in focus marks
  its node (Instructions), every saved change shows on the diagram, and each node opens Edit on its own field (v1.8: the
  form IS the node settings; Esc or × go back to the node). Autosave, no Save/Done (800 ms debounce, offline queue, 412
  conflict, lock lost, a change that needs confirmation). The one primary is Publish (a modal sheet: focus trapped,
  Esc, focus returns to Publish). v1.11: the panel's tabs are Chat · Edit · Runs · Versions (arrow keys, Home/End;
  Alt+Shift+C / E / R / V); all stay mounted, so each keeps what it had. Chat replaces Try draft: "Published v3 | Draft"
  at its top; entering Chat from Edit with these unpublished changes suggests Draft, never switches by itself. The
  ribbon reopens the last tab and is named after it; × or Esc close the whole panel. Below 600 px it is a bottom sheet.
  ?state=try opens Chat on Draft.
  v1.12: the panel head is the page header (h1 name · status/version · save state · Publish · ⋯ above the tabs); closed,
  the ribbon keeps an "Unpublished" flag.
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
        `
        <!-- the ONE right panel: Chat · Edit · Runs · Versions, open on Edit; its head is the page header. -->` +
        panel({
          id: "c4-panel",
          P: "c4",
          label: "Daily news panel",
          closeHref: "agent-edit.html?drawer=closed",
          identity,
          flags: FLAG_UNPUBLISHED(),
          tabs: [
            {
              ...TAB.chat,
              states: "try",
              views: [
                chatView("c4", {
                  checked: { pub: "-try", draft: "try" },
                  suggest: "c4-tab-edit",
                  pub: { body: EMPTY_PUB, foot: pubComposer("c4") },
                  draft: {
                    body: `
                  ${tryConv}`,
                    foot: `\n                  ${d4.tryComposer}`,
                  },
                }),
              ],
            },
            { ...TAB.edit, selected: true, states: "-try", views: [editView("c4", { form: d4.form, banners: banners.trim() })] },
            { ...TAB.runs, views: [runsView("c4")] },
            { ...TAB.versions, views: [versionsView("c4")] },
          ],
        }) +
        stage({ P: "c4", title: "Draft diagram: every saved change shows here", tools: LIST_SWITCH(), graph: d.graph, outline: d.outline }),
    ) +
    foot(`
  <!-- ===================== Publish: modal sheet, explained, with checks (§3.3) ===================== -->
  ${sheetFixed}`);
  out("agent-edit.html", html);
}

// =====================================================================================================================
// R3 · agent-anatomy.html — the agent page anatomy: the panel head (identity, ⋯ menu), the panel's Runs / Versions tabs
{
  const states = "default menu runs versions";
  Object.assign(ctx, { def: "default", all: states.split(" "), defRole: "" });
  const d = diagram(published(null), "r3", { mode: "link", href: toField, label: "Daily news diagram", hint: "Each item opens its settings in the Edit tab." });
  const dv = diagram(published(null), "r3v", { mode: "link", href: toDetail("r3v"), label: "Daily news diagram", hint: "Each item opens its details." });
  const d3 = draftSource("v3");
  const details = nodeViews(published(null), "r3v", { chat: "r3-v-chat" });
  const moreFor = (st, role, id, open, viewer) => `
            <div${vis(st)}${roles(role)}>${AGENT_MENU(id, { open, viewer })}
            </div>`;

  const PANEL_R3 = panel({
          id: "r3-panel",
          peekOnEntry: true,
          P: "r3",
          label: "Daily news panel",
          closeHref: "agent-anatomy.html?drawer=closed",
          openStates: "runs versions",
          identity: {
            badges: `${PUB()}
                ${USE_ONLY(null, "viewer")}`,
            more: moreFor("menu", "-viewer", "r3-menu", true) + moreFor("menu", "viewer", "r3-menu-viewer", true, true) + moreFor("-menu", "-viewer", "r3-menu-2", false) + moreFor("-menu", "viewer", "r3-menu-viewer-2", false, true),
          },
          tabs: [
            {
              ...TAB.chat,
              views: [
                chatView("r3", {
                  selector: roles("-viewer"),
                  pub: { body: EMPTY_PUB, foot: pubComposer("r3") },
                  draft: { body: EMPTY_DRAFT, foot: `\n                  ${d3.tryComposer}` },
                }),
                ...details,
              ],
            },
            { ...TAB.edit, attrs: roles("-viewer"), views: [editView("r3", { form: d3.form })] },
            { ...TAB.runs, views: [{ ...runsView("r3", { notViewer: roles("-viewer"), onlyViewer: roles("viewer") }), viewStates: "runs" }] },
            { ...TAB.versions, attrs: roles("-viewer"), views: [{ ...versionsView("r3"), viewStates: "versions" }] },
          ],
        });
  const html =
    head({
      comment: `  R3 · agent-anatomy.html — the agent page anatomy (agent page round, phase 2a; v1.11–v1.12; proposal §4.5). The page IS
  the diagram (immersive, no drawer) beside the ONE right panel, OPEN on entry (Chat). v1.12: the panel head is the page
  header: h1 name + status/version · save state · the one primary, Publish, only with unpublished changes · ⋯ (Explain,
  Change with the assistant, Copy, Unpublish; Delete set apart); then the tabs Chat · Edit · Runs · Versions (use-only
  viewers: Chat and Runs). Back is the nav drawer and the browser. × / Esc close the panel to its ribbon.
  States: default (entry: panel open on Chat; the mockup notes in the tools island) · menu (⋯ open) · runs (Runs tab: a run
  opens on the diagram or full page) · versions (Versions tab). ?role=viewer: Chat and Runs only, ⋯ keeps only Explain,
  nodes open read-only details. Generated by tools/agent-page/screens.mjs.`,
      title: "Daily news · Anatomy · OAF",
      state: "default",
      states,
      metas: `\n  <meta name="oaf-roles" content="viewer">`,
      style: `${DRAFT_STYLE}
    .r3-notes { display: flex; flex-direction: column; gap: var(--oaf-space-stack-sm); padding-inline-start: var(--oaf-space-stack-lg); margin: 0; color: var(--oaf-color-fg-muted); max-width: var(--oaf-container-sm); }`,
    }) +
    main(
        PANEL_R3 +
        stage({
          P: "r3",
          title: "Daily news diagram",
          tools: `${LIST_SWITCH()}
            <details class="oaf-disclosure"${vis("default")}>
              <summary>${ic("chevron-right")}Mockup notes · §4.5</summary>
              <ol class="r3-notes oaf-text-caption">
                <li>Entering an agent opens its diagram, with no nav drawer, beside the right panel, open on Chat.</li>
                <li>The panel’s head is the page header: name, status and version, save state, Publish only with unpublished changes, ⋯. Nothing floats on the diagram but the nav button and “View as list”. Back is the nav drawer (Agents) and the browser.</li>
                <li>ONE right panel with tabs Chat · Edit · Runs · Versions. × or Esc close it to a ribbon on the right edge, named after the last tab and flagged when something needs attention (Unpublished, Needs you). Alt+Shift+C / E / R / V open a tab.</li>
                <li>Chat replaces Use and Try draft: “Published v3 | Draft” at its top, remembered, never switched by itself.</li>
                <li>A node opens Edit on its field and stays selected; use-only viewers get its read-only details inside Chat.</li>
                <li>Use-only viewers see Chat and Runs (their own runs); Edit and Versions are absent.</li>
              </ol>
            </details>`,
          graph: `<div${roles("-viewer")}>\n${d.graph}\n</div>\n<div${roles("viewer")}>\n${dv.graph}\n</div>`,
          outline: `<div${roles("-viewer")}>\n${d.outline}\n</div>\n<div${roles("viewer")}>\n${dv.outline}\n</div>`,
        }),
    ) +
    foot();
  out("agent-anatomy.html", html);
}
console.log("generated");
