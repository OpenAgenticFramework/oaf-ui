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
| Slow start (> 5 s without id) | RunCard text "Starting is taking longer than usual." + Cancel run (one press, no question: nothing is lost yet), announced once; then Cancelling until the id comes back and the cancel is sent (oaf-ui#99) | silence; a confirmation for a run nobody has seen |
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
| Destructive action | **Dialog** `alertdialog` saying exactly what is lost; the confirm names the action and is the normal primary when the person chose it, red only for a destructive side effect they did not pick (COMPONENTS.md, "Destructive button rule", HIG `alerts.md`); it opens on the dialog, never on Cancel | a confirm for reversible things; a red confirm for a deletion the person just chose |
| Closing a dialog with unsaved changes | the question in the dialog's footer place, naming what would be lost: **Keep editing** / **Discard changes** (normal primary); asked by every way out (Cancel, Esc, ×, a click outside, a link that leaves), never when nothing changed (COMPONENTS.md, Dialog, "Unsaved changes") | closing silently; a second dialog on top; asking when nothing changed |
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
| One component is the whole view (agent or workflow diagram, canvas) | `data-shell="immersive"`: no drawer, only the **Menu ribbon** on the left edge (v1.13; was the floating menu button), level with the drawer's ×; the view's own toolbar starts after `--oaf-shell-offset` and carries the way back | a docked drawer next to a full-viewport canvas; a floating icon button on the canvas |
| Below 1024 px | overlay drawer from the one floating menu button; the page header starts beside it | a top bar with brand and search |
| Reaching search, help, account, theme | inside the drawer: search under the brand, help/settings/account at the bottom | icons in a page header |
| Reaching Needs you (what waits for a person) | in Runs: the link "Needs you" above the list with the count in a solid pill (decision 28, oaf-ui#95), plus the flag on the ribbon and the peek | a drawer entry of its own |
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
| > 5 s without id | "Starting is taking longer than usual." + Cancel run | that sentence and "You can cancel it.", once |
| Cancel run pressed | Cancelling + "It stops as soon as it starts. Keep this page open until then."; focus on that line; the composer stays held, "Wait until this run has stopped." under it; the Run dialog's busy button says Cancelling | "Cancelling. It stops as soon as it starts." |
| id received after Cancel run | the cancel is sent at once; the run card says Cancelling, then "It stopped as soon as it started." (the message is back in the box: "Your message is back in the box, ready to send again.") or, for a run that answered first, "It finished before it could be cancelled."; a cancel the service did not take says so on the card | the new state with that line |
| no answer 1 min after Cancel run (or a failure that is not the service's answer) | "No answer from the service after 1 min, so it is unclear whether the run started." (or "The start failed without an answer...") + Check again (the same request and `Idempotency-Key`: a run that exists is found and cancelled, no second run; the same 1 min limit) + Open Runs; the composer or the dialog is free again with the words in the box. With no key (a draft's test run): "Look in Runs to see whether it started." and no Check again. A refusal that arrives later (or answers Check again) replaces the card with the refusal, the words still in the box; sending the same words again takes over the same run (same key) and is not cancelled | that sentence, once; focus stays on the card's line |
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
- Use the glossary (§2) exactly, in sentence case: Agent, Draft, Published, Conversation, Run, Chat,
  Tests, Details. Never: "Something went wrong", sealed box, engine, events, turn, attempt, "None chosen",
  "Test" as the name of a run feature, "needs approval" or "Waiting for approval" as a status.
- v1.11: **Chat** (es: Chat) is the agent page's tab where you talk to the agent; its target says where a message goes:
  "Published v3" or "Draft", and the composer repeats it ("To: Published v3", "To: Draft"). "Use" and "Try draft" are
  retired as names of tabs or panels (the target selector does both jobs).
- "Needs you" (es: Te necesita) is the only status label for waiting for a person. "Try" appears only on the
  agent page's button "Try" (es: Probar), which opens Chat with the Draft target, and in the retry action
  "Try again" (es: Reintentar).
- Button labels are verb + object: "Create draft" (es: Crear borrador), "Try again with the same input", "Copy my changes".
- An error message names the problem in human terms, then gives the next step: "The model provider could
  not be reached." → [Try again] · "If it keeps failing, tell whoever runs OAF".
- Busy labels are "-ing" verbs with an ellipsis character (…): "Saving…", "Sending…", "Publishing…".
- A wait states what is happening, not "Loading…". "Waiting for a free slot", "Using *web_search*…".
- Times are relative and short: "5 s ago", "2 h ago", with the absolute time on hover/title; clock times
  are 12-hour ("10:32 AM"). Durations look like "18 s" or "1 min 05 s".

## Agent page (agent page round, phase 2a; v1.11 one panel with tabs; v1.12 identity in the panel, open on entry; v1.13 badges beside ⋯, Menu ribbon)

Entering an agent opens its diagram (`.oaf-canvas`, immersive shell) beside **ONE right panel with tabs Chat · Edit ·
Runs · Versions**, **open on Chat** (v1.12, team decision; Edit when the page or URL says so). The panel's head is the
page header: the agent's name (the h1, at most two lines) with the status badges and ⋯ beside it, then (only with a
draft) the save state and Publish, then the tabs (v1.13). On the canvas there is only the Menu ribbon (left edge), "View
as list" and, once a person closes the panel, its ribbon (right edge); each ribbon sits where the × of what it opens is.
Everything opens beside the diagram, so the agent stays in view while it is used, edited or inspected. The diagram is
always a compact left-to-right diagram, centred in the space left.

| Situation | Use | Not |
|---|---|---|
| Opening an agent | the diagram beside the panel, **open on Chat** (v1.12); below 600 px the sheet starts as its **peek** (name, status, Publish), expandable; v1.13 also the conversation page (agent-use), with “Needs you” in the peek | a closed panel whose page header is hidden; a floating chip or bar over the diagram; a peek that hides a pending approval |
| The page's chrome (v1.12 team decision: the panel variant; v1.13 a row saved) | **the panel head is the page header** (`.oaf-dock__identity`): row 1 the h1 (the agent's name), the status and version badges (Published v3, Unpublished, Draft, Use only), ⋯, wide, ×; row 2, only while there is a draft, the save state and Publish (only with something to publish); then the tabs. A published agent: one row. The name takes what is left, wraps and **stops at two lines with an ellipsis**, its full words in its title and in the h1's text; the badges and × never move for it (stacked in the narrow panels, side by side at 640). Back = the nav drawer (Agents) and the browser | a chip on the canvas (v1.11, removed with its `?variant=` options); a name that pushes the badges to a row of their own (v1.12); a third line of name; a second Publish |
| The panel is closed (× / Esc) | the ribbon at the top of the right edge, **where the × was** (v1.13: `--oaf-shell-ribbon-top`, level with the Menu ribbon), named after the last tab, with **flags** for what must not hide: "Unpublished" (pencil), "Needs you" (hand), "1 problem" (alert); icon + word, the full words in its name ("Chat (Unpublished changes)"); the h1 stays for screen readers. Below 600 px: the peek, never fully gone | a ribbon that hides unpublished changes or a pending approval; colour alone (a bare dot) |
| Talking to it (Chat) | the **Chat tab**: the conversation (§4.1), one message = one run; editors pick **"Published v3 \| Draft"** at its top (a radio group, remembered); each target keeps its own conversation; the composer says "To: Published v3" or "To: Draft", and the Draft one has its own border (`--oaf-composer-border-draft`). Entering Chat from Edit with unpublished changes shows a line that **suggests** Draft; it never switches by itself. Use-only viewers: no selector, always Published | separate Use and Try draft panels; a target that changes by itself; colour alone telling the target |
| Editing it (Edit) | the **Edit tab**: the whole form (the field in focus marks its node, each saved change shows on the diagram; autosave §3.4) | a full-page form that hides the diagram, a Save button, a second settings panel |
| Changing one part | select the node: the panel opens on **Edit, focused on that node's field** (its block is marked; a field in a closed disclosure opens it); the node **stays highlighted**. × or Esc (also from that field, not from a composer) close it and focus returns to the node | editing on the canvas, a modal |
| Reading one part (use-only viewers) | the node's **read-only details** as a drill-in of **Chat** (back to the conversation): kind, account ("Email · Acme account"), what it does, in a run what it did there | the form in read-only mode, a tooltip |
| Its runs, its versions | the **Runs** tab (viewers: only their own runs): opening a run lights its path on the diagram and shows its steps as a drill-in of Runs, with a link to the full run page; the **Versions** tab: history + restore as draft | leaving the canvas for a list page |
| Permissions | use-only viewers see **only Chat and Runs**: Edit and Versions are absent (not disabled); arrow keys and shortcuts skip them | disabled tabs that explain nothing, a viewer landing on an empty Edit |
| Moving between tabs | a real tablist: ←/→ (wrap), Home/End, roving tabindex; each tab keeps its state (all mounted). **Shortcuts: Alt+Shift+C / E / R / V** (Option+Shift on a Mac) open the panel on Chat / Edit / Runs / Versions (the builder: Alt+Shift+A Assistant), never inside a text field; `aria-keyshortcuts` says them | Alt+digit (Firefox on Linux switches browser tabs), Ctrl/Cmd+letter (browser commands), single letters (screen-reader quick keys) |
| Closing | × or **Esc** close the **whole panel** from any tab (never switch tabs); focus to the node that opened it, else the ribbon | × that only switches tabs |
| The ribbon | named after the **last tab** ("Chat", "Edit", "Runs", "Versions"; the builder "Assistant") and reopens it, focus to that tab; shown whenever the panel is closed, with its flags (v1.12). 960–1279 px: icon-only, flags too (the words stay in its name) | a ribbon named after a drill-in, no way to reopen the panel |
| Width | narrow 440 px (tabs: icon + label) or wide 640 px (remembered); 960–1279 px one 336 px width (v1.12, was 320: the head's two rows) with **icon-only tabs** (tooltip on hover and focus, the label stays the accessible name); the diagram's tight gap 24 px pays for it | a resizable second panel, unlabeled icon tabs, a header that wraps to three rows |
| Publishing | the one primary in the panel head; a modal sheet with the checks (focus trapped, Esc, focus back to Publish). The builder's Publish asks through the assistant's approval card and steps aside while that card is up (its Approve is then the one primary) | a primary on the canvas, several primaries |
| The builder | the same panel with **Assistant · Edit**, open on Assistant (the reason for that page), the same head (name, Draft, save state, Publish, ⋯). No Runs or Versions (a draft never published has none; its tries are in the assistant's thread) and no Chat (it would duplicate the assistant's try); Edit is the same settings by hand, nodes open it on their field | a separate assistant drawer, empty Runs/Versions tabs |
| Narrow screens (< 600 px) | the outline first, "View diagram" beside the Menu ribbon; the panel is a **bottom sheet with the same tabs** that closes to its **peek** (v1.12: the head's identity at the bottom edge: name, badges, ⋯, expand "Open Chat"; with a draft the save state and Publish; v1.13: "Needs you" / "1 problem" as badges, since there is no ribbon); entering an agent starts there, and v1.13 the conversation page (agent-use) too (decided); a page that names a tab (agent-edit, the builder, node-selected, run-trace) opens it expanded | a horizontally scrolling diagram, a full-screen modal, a sheet that hides the agent's name and Publish |
| How the parts connect (v1.9; v1.10 topology) | **edges**: one SVG path per edge, an arrowhead into every node, left to right: inputs → agent → capabilities, and **agent → output**, straight when no capability box is in the way, else around the capabilities column; pointing at, focusing or choosing a node flows its edges and steps the others back; the outline says the order in words | connectors as decoration only, double-headed arrows, edges that move while nobody points at anything |
| A node is chosen (v1.9) | it **stays selected** (`aria-current="true"`, the selected look) while its field or details show; clears when the panel closes, another tab is chosen or another node is chosen | marking only the field |
| A big diagram on a wide screen | nodes keep their content width (160–264 px, Agent 304 px), columns as wide as their widest node, the whole diagram centred; while the panel is closed the stage keeps `--oaf-canvas-ribbon-room` at both ends so the ribbon never covers a node | nodes stretched to fill each column |

**Changed in v1.13:** v1.12's "row 2 the status badges" and "the name wraps, never an ellipsis": the badges moved up
beside ⋯ (one row for a published agent) and a long name stops at two lines (title = the full name), so the head never
grows with the name (QA v1.12 open items 3 and 4). The floating nav button on the canvas is the Menu ribbon.

**Reversed in v1.12:** v1.11's "the panel starts closed" and its identity chip (team decision after comparing
`?variant=chip|panel|none`): with the identity, save state and Publish in the panel head, a closed panel would hide the
page header, so the panel opens on entry and, once closed, its ribbon keeps the essential state as flags.

**Reversed in v1.11:** v1.7's "Use stays separate (a one-tab container, no Edit or Try draft next to it)". The worry
was a tab bar mixing the published agent and the draft; the target selector at the top of Chat (and "To: …" on the
composer, with its own border for Draft) now says which version a message goes to, so one Chat tab covers both.

## Motion (v1.7)

Motion says where something came from and where it went; it never carries meaning on its own and never makes anyone
wait. Tokens and the per-surface table: TOKENS.md §6f; live demo: `screens/components.html#movimiento`.

| Situation | Use | Not |
|---|---|---|
| A menu, popover or select list opens | scale from `scale-from` + fade from the trigger's side, `duration-normal`; closes back to it in `duration-fast` | a slide across the screen, a bounce |
| A panel, the right panel or a sheet opens | slide + fade in `duration-enter` (`ease-out`); out in `duration-exit` (`ease-in`, faster) | the same speed both ways, an exit that keeps focus or blocks clicks |
| **Direction (v1.11): the movement matches the action** | the right panel enters from the right edge moving left and leaves moving right; the nav drawer enters from the left moving right and leaves moving left (v1.13: its Menu ribbon travels with it, the mirror of the panel's ribbon: leaves moving right as the drawer arrives, comes back moving left as it leaves); a bottom sheet rises and falls (v1.12: falls to its peek, rises from it; its ⋯ menu in the peek grows upward); the ribbon travels **with** its panel (arrives moving right as the panel leaves, leaves moving left as the panel arrives; no ribbon below 600 px); a menu or popover grows out of its trigger (below it: from slightly above; `--up`: from below; in the rail, to the right: from the left) and closes back toward it. `tools/check-motion.mjs` asserts the start and end of each | a ribbon sliding against its panel, a menu above its trigger dropping down |
| The right panel closes | it slides out, then the ribbon slides in on the edge | the ribbon appearing before the panel has left |
| Another tab replaces the current one (v1.11) | the indicator slides, the content crossfades in `duration-swap`; the panel stays put | sliding the panel out and in again |
| Opening a panel moves the diagram | the layout changes at once, the diagram **glides** to its new centre (transform) | animating padding, width or grid columns (text reflows every frame) |
| Switching tabs | the indicator slides to the new tab; the content crossfades in `duration-swap` | sliding whole panels sideways |
| A value updates in place (the last-step line, a status) | a short rise + fade (`duration-swap`), announced once by the live region | counting or typewriter effects, motion on every streamed token |
| A run moves along the diagram (v1.9: run-trace, Use, the builder's test) | the edges it takes **draw themselves in step order** (`edge-draw-duration`, `edge-draw-stagger`); the edge it is on now carries a slow moving flow; the edge into a failed node turns red **without motion**; finished paths stay highlighted and still | a flow on every edge, motion on idle edges, a flow that runs in a hidden tab, animating the failure |
| A node is pointed at, focused or chosen (v1.9) | its incoming and outgoing edges flow slowly in the data direction (dashes, `edge-flow-duration` ≈ 13 px/s), the others dim slightly | moving the nodes, thick or bright glows, flow against the data direction |
| A state pre-selects a node (v1.10: agent-edit's Instructions, `node-selected`) | the node shows the selected look; its edges stay idle and still until a person points, focuses or clicks; on load only a live run moves a line | edges flowing from page load, a fade as the state first paints |
| `prefers-reduced-motion: reduce` | instant (opacity-only is allowed, nothing moves) | partial fallbacks that still slide or scale |
| Edges under reduced motion (v1.9) | a static 2 px highlighted stroke + arrowheads; nothing draws in or flows | hiding the highlight with the motion |
