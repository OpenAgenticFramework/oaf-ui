# Patterns: "what do I use for…?"

Every async moment in OAF maps to exactly one pattern. Pick from this table. Do not invent a new spinner,
message or colour. Principle §1.1: every action is acknowledged within 100 ms, state is visible within
1 s, and no wait goes unexplained.

| Situation | Use | Not |
|---|---|---|
| First load of a page or list | **Skeleton** shaped like the content; container `aria-busy="true"` | a page spinner, an empty screen |
| Load takes > 10 s | Skeleton is replaced by **Banner** (info): what is slow, plus Try again | an endless skeleton |
| Empty list | **Empty**: what will appear, plus one primary action | a blank table, "No data" |
| Submitting a form or action | **Button busy** (spinner + gerund + `aria-busy`), the rest of the form stays visible | disabling the whole page, a modal spinner |
| Sending a message / starting a run | user bubble appears instantly; **RunCard** `starting` with a timer; composer busy until the card shows | a frozen dialog (D1) |
| Long work in progress | **RunCard** `running` + **ActivityList** (current step) + ElapsedTime + Stop | a progress bar with invented % |
| Waiting for capacity | **RunCard** `queued` "Waiting for a free slot" (+ position) | "Starting" forever |
| Slow start (> 5 s without id) | RunCard text "Starting is taking longer than usual." + Cancel, announced once | silence |
| Needs a person | **ApprovalDock** above the composer (desktop and mobile), RunCard keeps one "Needs you" line | a separate tab, a dialog for a reversible action, the approval inside the scrolling conversation |
| The assistant wants to publish (v1.8, team decision) | **always** the ApprovalDock ("Publish Daily news as version N?"), external tools or not: publishing changes what others use and turns on schedules and webhooks. With tools that act outside OAF, the card lists them **one line each** (`.oaf-approval-dock__effects`: "Will be able to send email as Acme mail"). Draft edits never ask (autosave, undoable) | a "Publish without asking" setting, approvals for draft edits, external tools hidden in the closed details |
| Autosave | **InlineStatus** in the page header: Saving… → Saved · 5 s ago | Save/Done buttons, toasts on every save |
| Success you can see | nothing extra: the result is the confirmation (answer, new row, status → Done) | a toast on top of a visible result |
| Success you can't see | **Toast** success ("Version 3 published") | a banner |
| Field error | **Field error** under the field, `aria-invalid`, focus moves to the first invalid field on submit | a toast, red borders without text |
| Run failed | **RunCard** `failed`: human cause → next step → Try again with the same input · "Show technical details" (admins, one line) | "Something went wrong. Reference: run_…" (D6) |
| Action failed (not a run) | Toast danger with Try again if the context is gone; otherwise inline next to the action | an alert dialog |
| Surface-wide problem | **Banner** (offline, conflict 412, lock lost, no model) | several repeated messages (D13) |
| Offline | Banner warning "Offline": changes are kept locally; InlineStatus "Not saved · Retrying…"; warn on leaving | blocking the editor |
| Can't do it (permission, missing setup) | **DisabledReason** next to the control, or in place of the composer, naming who to ask. Read-only viewer (decision 3, to be validated): the Edit view and the ⋯ edit items are hidden, and the DisabledReason line in place of the composer explains it | hiding a control without saying why anywhere |
| Destructive action | **Dialog** `alertdialog` saying exactly what is lost; danger button names the action | a confirm for reversible things |
| How an agent is put together (inputs, parts, capabilities, output) | **AgentDiagram** as the agent page itself (agent page round), with its **outline** one switch away ("View as list"; the default on mobile) | a 5th tab, a diagram as the only way to read or edit, free-form dragging |
| Where a run went | **Run overlay** on the diagram (`run-trace`): step pills, status and duration per node; the failed node says what happened, once | repeating the error in the steps list |
| Technical detail | **Disclosure**: at the technical level (`?level=technical`) "Technical details", open; at the normal level only admins see a one-line "Show technical details", closed; other users see neither | operator language in the main message |

## Shell: where the space goes (shell round)

Principle: on every screen, what is used most sits closest, and the main component gets the main space. The
navigation is a drawer, never a bar above the page.

| Situation | Use | Not |
|---|---|---|
| Ordinary page (lists, forms, conversation, editor) | `data-shell="expanded"`; the user may collapse it to the **rail** and the choice persists | a top bar, a second header row |
| A page where the work needs width (two panes) | the user's choice; a screen may default to `data-shell="rail"` | forcing the rail below 1024 px |
| One component is the whole view (agent or workflow diagram, canvas) | `data-shell="immersive"`: no drawer, only the floating menu button; the view's own toolbar starts after `--oaf-shell-offset` and carries the way back | a docked drawer next to a full-viewport canvas |
| Below 1024 px | overlay drawer from the one floating menu button; the page header starts beside it | a top bar with brand and search |
| Reaching search, Needs you, help, account, theme | inside the drawer: search under the brand, Needs you in the nav with its count, help/settings/account at the bottom | icons in a page header |
| Collection page | `oaf-page--list`: the list fills the column, one line per item (name, author, activity, status) | a narrow column with wrapping meta |
| Secondary info and actions (any view) | the main component plus only the controls that operate it; the rest goes into a menu (⋯, a filter menu), the right container (agent page) or a disclosure | toolbars of selects and captions, meta that repeats what the drawer or the row already says |
| Creating an agent | "New agent" in the drawer (every screen) and in the agents list header; both open the create modal | a full page for the first step |
| The assistant builds an agent (builder) | the agent page's structure: immersive shell, `.oaf-canvas` with the growing diagram as the main component and the assistant in the **ChatDrawer** (`.oaf-dock--drawer`, v1.5: the same right drawer as Use and Try draft; wide/narrow, closable with a handle, "Assistant" in the bar; bottom sheet below 600 px). Steps: **LastStep** (only the last step done, one line at the top of the chat column) → modal "Step history" (**StepHistory**: status, time, what changed, link to the node). Approval in the ApprovalDock at the dock's foot ("Needs you" only there); secondary actions in ⋯ | a step log panel, a list of steps in the conversation, a "Try" pane next to the diagram |
| Creating an agent: what the modal asks | Name · Short description · How to start (With the assistant → builder · Blank → empty diagram · From a template → diagram); one primary that names the choice | model/tool pickers, a separate "blank" page |
| Any modal (create agent, step history) | `.oaf-sheet` + mock.js `data-dialog-open`: focus in, Tab trapped, background inert, Esc/scrim close, focus back to the opener (COMPONENTS.md § "Modal behaviour") | a modal without a way back by keyboard |

**Drawer a11y contract:** toggle with `aria-expanded` + `aria-controls`; overlay = modal (focus to close button,
Tab trapped, background `inert`, Esc/scrim close, focus back to the opener); rail labels are tooltips that stay
the accessible name and close with Esc; the overlay slides in over `duration-enter` and out over `duration-exit` with its
scrim fading both ways, and rail ↔ expanded glides the page (v1.7); all instant under `prefers-reduced-motion`.

## The run feedback contract (proposal §4.2)

| t | What the user sees | Live region announces |
|---|---|---|
| 0 ms | user bubble, empty composer in busy state ("Sending…") | — |
| 0–1 s | RunCard `starting` "Starting…" + timer | "Run started" |
| > 5 s without id | "Starting is taking longer than usual." + Cancel | that sentence, once |
| id received | real state (Queued / Starting / Working) + "View run" | the new state |
| during | current activity + completed steps | state changes only, never each event |
| answer | markdown answer appears as a block (or streams) | "Answer ready" |
| end | footer: duration · tokens · Copy · Try again · Details | — |

## Live regions: the rules

1. **Mount empty, then fill.** A region rendered with text already inside is not announced.
2. Use **one polite region per async surface** (conversation, editor header, toast region). Use
   `role="alert"` only for blocking banners.
3. Announce **state changes**, never counters or every streamed token.
4. In mockups, `data-announce="…"` on a state block plus `data-live` on the region simulate this
   (`screens/mock.js`).

## Copy rules for feedback

- English is the default language; Spanish is the translation. The Spanish label appears in parentheses
  only where it helps translators, e.g. "Needs you" (es: Te necesita).
- Use the glossary (§2) exactly, in sentence case: Agent, Draft, Published, Conversation, Run, Try draft,
  Checks, Details. Never: "Something went wrong", sealed box, engine, events, turn, attempt, "None chosen",
  "Chat" or "Test" as names of the run features, "needs approval" or "Waiting for approval" as a status.
- "Needs you" (es: Te necesita) is the only status label for waiting for a person. "Try" appears only in
  "Try draft" (es: Probar borrador), "Create and try" (es: Crear y probar) and the retry action "Try again"
  (es: Reintentar).
- Button labels are verb + object: "Create and try", "Try again with the same input", "Copy my changes".
- An error message names the problem in human terms, then gives the next step: "The model provider could
  not be reached." → [Try again] · "If it keeps failing, tell whoever runs OAF".
- Busy labels are "-ing" verbs with an ellipsis character (…): "Saving…", "Sending…", "Publishing…".
- A wait states what is happening, not "Loading…". "Waiting for a free slot", "Using *web_search*…".
- Times are relative and short: "5 s ago", "2 h ago", with the absolute time on hover/title; clock times
  are 12-hour ("10:32 AM"). Durations look like "18 s" or "1 min 05 s".

## Agent page (agent page round, phase 2a)

Entering an agent opens its diagram on the whole viewport (`.oaf-canvas`, immersive shell). Everything else opens beside
it, so the agent stays in view while it is used, edited or inspected: **in ONE right container** (v1.8; right edge, over
the canvas, the ribbon on the edge when closed). Its views are Use, the draft (Edit | Try draft), Runs, Versions, a run
and a node's read-only details; the floating bar picks the view. There is no other panel (the side dock is retired). The diagram is always a
compact left-to-right diagram, centred in the space left (nodes as wide as their content, PATTERNS for the list below).

| Situation | Use | Not |
|---|---|---|
| Opening an agent | the diagram, full viewport, no drawer; compact floating bar: back · name + status/version · views · one primary · ⋯ | a page header with tabs and a meta line above a list |
| Using it (Use) | **ChatDrawer** with the conversation (§4.1), sliding over the canvas from the right edge, opened by "Use" in the bar or the handle; the run lights up the nodes it goes through, live, beside the drawer (run-trace statuses on nodes and outline rows) | a separate "How it works" view, the trace only after the run, a drawer that covers the diagram on desktop |
| Editing it (Edit) | **The one right container** with tabs **"Edit \| Try draft"** at its top: Edit = the whole form (the field in focus marks its node, each saved change shows on the diagram, each node opens its field; autosave §3.4), Try draft = the conversation on the draft. Each tab keeps its state; × / Esc close the whole container (never switch tabs) | a full-page form that hides the diagram, a Save button, two right containers, a "Try draft" button that opens another panel, × that only switches tabs |
| Everything beside the diagram | **the one right container** (v1.8): Use (one view, no tabs), the draft (Edit \| Try draft), Runs, Versions, a run, a node's details. **One view per bar choice**: the bar's Use / Edit / Runs / Versions open their own view (and close it when it already shows); only the draft has tabs, because the bar already is the view switch and tabs for Runs and Versions would show the same choice twice | a side panel next to the container, Runs and Versions as more tabs of the draft, Use / Edit / Try draft as three tabs (mixes published and draft) |
| Changing one part | select the node: the container opens on the **Edit tab, focused on that node's field** (the form is the settings; its block is marked; a field in a closed disclosure opens it). × or **Esc** (also from that field, not from a composer) close it and focus returns to **the node** | a second "node settings" panel, editing on the canvas, a modal |
| Reading one part (Use, viewers) | the node's **read-only details** in the container: kind, account (viewers: "Email · Acme account"), what it does, in Use what it did in this run; in Use a back button returns to the conversation; Esc → the node | the form in read-only mode, a tooltip, hiding the node |
| Its runs, its versions | the **Runs / Versions views** of the container; a run draws itself on the diagram with its steps in a **run view** (back to Runs), or opens as the full run page (`run.html`) | leaving the canvas for a list page, a separate runs panel |
| The ribbon | names **what the container last showed** (the view, or the draft's tab: "Edit", "Try draft", "Runs", "email.send") and reopens it there; it appears only once the container has shown something | a ribbon named after a fixed panel, a ribbon on entry when nothing was open |
| Publishing | the one primary in the bar; a modal sheet with the checks (focus trapped, Esc, focus back to Publish) | a primary inside a dock, several primaries |
| Narrow screens (< 600 px) | the outline first, "View diagram" at hand; the container is a bottom sheet with the same views that closes to a handle bar (named like the ribbon) | a horizontally scrolling diagram, a full-screen modal for the conversation |
| More room for the diagram | close the container (the ribbon stays on the right edge) or switch it to narrow; the width is remembered | a resizable or collapsible second panel |
| How the parts connect (v1.9; v1.10 topology) | **edges**: one SVG path per edge, an arrowhead into every node, left to right (data direction; no return arrows): inputs → agent → capabilities, and **agent → output**, straight when no capability box is in the way, else around the capabilities column (capabilities connect only to the agent); pointing at, focusing or choosing a node flows its edges and steps the others back (a capability: only agent → it; an output: only agent → it); the outline says the order in words | connectors as decoration only, double-headed arrows, capability → output lines, an output line crossing a node or riding a capability line, edges that move while nobody points at anything |
| A node is chosen (v1.9) | it **stays selected** (`aria-current="true"`, the selected look) while its field (Edit) or details show; clears when the container closes, changes view or another node is chosen | marking only the field, a selection that outlives the container |
| A big diagram on a wide screen | nodes keep their content width (160–264 px, Agent 304 px), columns as wide as their widest node, the whole diagram centred | nodes stretched to fill each column |


## Motion (v1.7)

Motion says where something came from and where it went; it never carries meaning on its own and never makes anyone
wait. Tokens and the per-surface table: TOKENS.md §6f; live demo: `screens/components.html#movimiento`.

| Situation | Use | Not |
|---|---|---|
| A menu, popover or select list opens | scale from `scale-from` + fade from the trigger's side, `duration-normal`; closes back to it in `duration-fast` | a slide across the screen, a bounce |
| A panel, the right container or a sheet opens | slide + fade in `duration-enter` (`ease-out`); out in `duration-exit` (`ease-in`, faster) | the same speed both ways, an exit that keeps focus or blocks clicks |
| The right container closes | it slides out, then the ribbon slides in on the edge | the ribbon appearing before the container has left |
| Another view replaces the current one inside the container (v1.8) | the content crossfades in `duration-swap`; the container stays put | sliding the container out and in again |
| Opening a panel moves the diagram | the layout changes at once, the diagram **glides** to its new centre (transform) | animating padding, width or grid columns (text reflows every frame) |
| Switching tabs | the indicator slides to the new tab; the content crossfades in `duration-swap` | sliding whole panels sideways |
| A value updates in place (the last-step line, a status) | a short rise + fade (`duration-swap`), announced once by the live region | counting or typewriter effects, motion on every streamed token |
| A run moves along the diagram (v1.9: run-trace, Use, the builder's test) | the edges it takes **draw themselves in step order** (`edge-draw-duration`, `edge-draw-stagger`); the edge it is on now carries a slow moving flow; the edge into a failed node turns red **without motion**; finished paths stay highlighted and still | a flow on every edge, motion on idle edges, a flow that runs in a hidden tab, animating the failure |
| A node is pointed at, focused or chosen (v1.9) | its incoming and outgoing edges flow slowly in the data direction (dashes, `edge-flow-duration` ≈ 13 px/s), the others dim slightly | moving the nodes, thick or bright glows, flow against the data direction |
| A state pre-selects a node (v1.10: agent-edit's Instructions, `node-selected`) | the node shows the selected look; its edges stay idle and still until a person points, focuses or clicks; on load only a live run moves a line | edges flowing from page load, a fade as the state first paints |
| `prefers-reduced-motion: reduce` | instant (opacity-only is allowed, nothing moves) | partial fallbacks that still slide or scale |
| Edges under reduced motion (v1.9) | a static 2 px highlighted stroke + arrowheads; nothing draws in or flows | hiding the highlight with the motion |
