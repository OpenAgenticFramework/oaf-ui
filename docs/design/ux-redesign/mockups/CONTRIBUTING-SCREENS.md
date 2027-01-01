# Contributing screens

These are the rules for designers building `screens/*.html` on top of the foundation. Read `BRIEF.md`
first, then this file, then skim `screens/components.html` (in the browser) and
`components/COMPONENTS.md`.

## 0. What you may touch

- **Yours:** your screen files in `screens/`, and **only your rows** in `index.html`.
- **Read-only:** `tokens/`, `components/`, `screens/mock.js`, `screens/_shell.html`,
  `screens/components.html`, `tools/`. Two designers work in parallel, and the foundation must not
  shift under either of you.
- **Need something the foundation lacks?** Build it locally in your screen (rules in §3), and list it in a
  `FOUNDATION-REQUEST` comment at the top of your file. The foundation lead folds requests in afterwards.

```html
<!-- FOUNDATION-REQUEST: .c4-diff — side-by-side diff for the 412 conflict ("View changes"); candidate component "ChangeDiff". -->
```

## 1. File skeleton

Copy `screens/_shell.html` and do not link to it. Keep the `<head>` exactly as it is, apart from the
title and metas:

```html
<!doctype html>
<html lang="en" data-theme="dark" data-state="saved">   <!-- dark = the default theme (v1.5); data-state = your default state -->
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Daily news · Edit · OAF</title>            <!-- <page> · OAF -->
  <meta name="oaf-states" content="saved saving offline conflict lock-lost needs-confirmation">
  <!-- optional: <meta name="oaf-roles" content="viewer"> · <meta name="oaf-levels" content="technical">
       · <meta name="oaf-sequence" content="starting:0 working:3 done:8"> -->
  <link rel="stylesheet" href="../tokens/tokens.css">
  <link rel="stylesheet" href="../components/components.css">
  <script src="mock.js" defer></script>
  <style>/* screen-local layout only, see §3 */</style>
</head>
```

The body keeps `.oaf-skip-link` → `.oaf-app[data-shell]` (`.oaf-shell-float` + the drawer `.oaf-sidebar`, identical;
move `aria-current` to your section) → `.oaf-main` (there is **no top bar**) →
`<main id="main" class="oaf-page oaf-page--form|--content|--list|--split" tabindex="-1">`
→ the page header → your content → `.oaf-toast-region` (mounted empty). Full-screen flows without the app
shell (first use) keep the `<head>` and `<main class="oaf-page oaf-page--form oaf-page--standalone">` and drop
the sidebar.

**Pick a layout, never a width** (COMPONENTS.md, "Page layouts"). In the app the column is centred in the work area
(user request, 2026-12-16, replacing the shared left edge), and the app's widths are `src/ds/LAYOUT.md` "Page widths",
which wins where the two differ: there the runs pages (the runs list, every run page, the pending requests) share
one width, `wide`, the work area up to 2240 px (runs redesign step 1, 2026-12-23), not `content` or `list`.

| Layout | Max width | For |
|---|---|---|
| `oaf-page--form` | 640 px | one-screen forms and step flows (new-agent-blank, first-use) |
| `oaf-page--content` | 760 px | lists, the conversation (agents, agent-use); the run mockup (`run`), which the app now draws `wide` |
| `oaf-page--list` | 1040 px | collection pages whose list is the main component (agents) |
| `oaf-page--split` | 1280 px | editor + panel, with `.oaf-split` inside (agent-edit, builder, agent-anatomy) |

**Shell mode** (`data-shell` on `.oaf-app`, PATTERNS.md "Shell"): leave `expanded` (the user may collapse it to
the rail, persisted); `rail` if your screen wants the compact drawer by default; `immersive` only when one
component is the whole view (diagram): no drawer, the **Menu ribbon** only (v1.13: `button.oaf-shell-ribbon` in place of
`.oaf-shell-float`, markup in COMPONENTS.md "Menu ribbon"; the agent-page generator puts it in for you), your toolbar
starts after `var(--oaf-shell-offset)`. Preview with `?shell=rail|immersive`, and the open overlay drawer with `?nav=open`.

**Page header** (COMPONENTS.md, "Page header"): `__row` holds `__title` (heading with h1 + status badge, and
one `__meta` line of plain `<span>`s, no literal "·"), `__actions` (status text, secondary, the one primary)
and `__more` (the ⋯ menu). Do not restyle it per screen; it already wraps cleanly at 390 px.

**One primary per screen.** The composer's send is `.oaf-composer__send` (icon button, "Send"), never
`.oaf-btn--primary`. A pending approval lives in `.oaf-approval-dock`, inside `.oaf-composer-dock`, above
the composer; the RunCard keeps one "Needs you" line.

## 2. Naming

| Thing | Rule | Example |
|---|---|---|
| File | exactly the name in BRIEF.md | `agent-edit.html`, `agent-use.html` |
| States (`?state=`) | exactly the names in BRIEF.md, kebab-case, first = default | `starting slow-start queued working needs-you done failed timed-out cancelled` |
| Roles (`?role=`) | lowercase | `viewer` |
| Local classes | prefixed with the screen id from `index.html` + `-` | `.c4-split`, `.r1-thread`, `.c5-panes` |
| ids | kebab-case, unique per file | `run-3-status`, `name-error` |

Never create classes starting with `oaf-`, because that prefix belongs to the foundation.
`tools/lint.mjs` rejects unknown `oaf-*` classes.

## 3. Classes and tokens

1. **Compose foundation components.** If it is in `components.html`, use that markup as-is, including its
   ARIA. Do not restyle a component from a screen, for example by recolouring `.oaf-btn` or changing
   `.oaf-run-card` padding.
2. **Screen-local CSS is for layout only**: grid and flex placement, widths, sticky regions, ordering at
   breakpoints. It reads **semantic tokens only** (`--oaf-color-*`, `--oaf-space-*`, `--oaf-text-*`,
   `--oaf-radius-*`, `--oaf-container-*`, `--oaf-size-*`, `--oaf-z-*`, `--oaf-motion-*`,
   `--oaf-border-width*`), **never `--oaf-ref-*`** and never a raw value. Structural literals are fine:
   `0`, `auto`, `100%`, `1fr`, `minmax()`, `dvh`.
3. **Breakpoints:** `@media (max-width: 599px)` for mobile and `(max-width: 959px)` for tablet. No others.
4. **Colour:** pick by role from TOKENS.md §3 and stay within its allowed pairs. The accent appears only
   on the primary action, links, focus, the current or selected item, and the "Working" state.
5. **Icons:** `<span class="oaf-icon" data-icon="…" aria-hidden="true"></span>`, from the set in the
   catalogue. A missing icon is a FOUNDATION-REQUEST. Until it is added, use the closest existing icon;
   never use emoji or glyphs.
6. **Inline `style=""`** is allowed only with `var(--oaf-…)` values, and only for one-off placement.
7. **One place for each thing; modals only for forms that need immediate attention** (v1.14, proposal
   decision 20). Use a modal (`oaf-sheet` or `oaf-dialog`) only for a form that must be answered now and needs no other
   context in view: create an agent, confirm publish, confirm delete or discard. **Never** put a run, a
   trace, a step list, a history or anything that benefits from seeing the diagram or the page in a modal;
   show it in the right panel (Chat, Runs, Versions) or on its own page. Testing the draft is Chat on
   **"To: Draft"** (the run in the chat turn, the diagram marking its path), never a "Test" dialog. Before you
   add a dialog, ask: does the person need to see anything else to answer it? If yes, it is not a modal.

## 4. States, roles and timing with mock.js

The page must be **correct without JavaScript**: the default state is visible in the HTML, and every
other state block carries `hidden`. mock.js only switches between them.

```html
<html … data-state="done">
<meta name="oaf-states" content="starting slow-start queued working needs-you done failed timed-out cancelled">

<div data-live-scope>
  <p class="oaf-sr-only" role="status" data-live></p>                  <!-- the conversation's live region, empty -->

  <article class="oaf-run-card" data-status="starting" data-states="starting slow-start" hidden data-announce="Run started">…</article>
  <p class="oaf-run-card__text" data-states="slow-start" hidden>Starting is taking longer than usual.</p>
  <article class="oaf-run-card" data-status="succeeded" data-states="done" data-announce="Answer ready">…</article>
</div>

<div class="oaf-composer" data-roles="viewer" hidden aria-disabled="true">…</div>   <!-- ?role=viewer -->
<form class="oaf-composer" data-roles="-viewer">…</form>                            <!-- everyone but viewer -->
```

- `data-states="a b"` shows an element in those states only. Several elements may share a state.
- `data-roles="viewer"` or `"-viewer"` works the same way for `?role=`, and `data-levels="technical"` /
  `"-technical"` for `?level=technical` (the technical detail level). `details[data-open-levels="technical"]`
  starts open at that level.
- `data-status-by-state="queued:queued working:running done:succeeded"` sets `data-status` per state on a
  shared element (a run card that grows in place); unlisted states keep the attribute from the HTML.
- `data-announce` on a block plus `[data-live]` in the nearest `[data-live-scope]` simulates the live
  announcement when the block appears (PATTERNS.md, "Live regions").
- `data-elapsed="6"` on an `.oaf-elapsed` counts up. Use `?freeze=1` for stable screenshots.
- `<meta name="oaf-sequence" content="starting:0 working:3 done:8">` plus `?play=1` (or `?demo=timeline`)
  replays the timeline of §4.2 from the sequence's first state.
- Others: `?theme=light` (dark is the default since v1.5), `?drawer=closed|wide|open` (the right panel; closed = its ribbon; v1.13 `open`: open from the start, i.e. on a phone the expanded sheet instead of the entry peek), `?variant=<name>` (v1.11: a design option listed in `<meta name="oaf-variants">`; `data-variants="a -b"` shows an element only in, or except in, those options; v1.12: no screen has options now, the agent page's were settled, and an old `?variant=` URL loads the same page), `?chrome=0` (hides the mockup bar, for clean screenshots), `?accent=%23RRGGBB`
  (brand preview).
- Diagram edges (v1.9) are drawn by mock.js: give each `.oaf-diagram__slot` a `data-node="key"` and, for a run on
  the diagram, put `data-flow-by-state="state|state:a>b,b>c* other:a>b!"` on the `.oaf-diagram` (taken · `*` the run is
  on it now · `!` failed at its end; step order). v1.10: the edges are input>agent, agent>capability and agent>output (the
  answer step is `agent>format`, never from a capability). Only a person or a run moves a line: a state's
  `data-status="selected"` keeps the look, not the flow. Never draw connectors in a screen (COMPONENTS.md "Diagram edges"). v1.15: a workflow canvas names its edges instead, `data-graph="a>b,b>c"` on the `.oaf-diagram` (each from a node to one in the next column).
- Interactive bits (menus, in-page tabs, mobile nav, dismiss) already work if you use the foundation
  markup. Do not add your own `<script>`. If a screen truly needs behaviour, write a FOUNDATION-REQUEST.

## 5. Copy and data

- **English** (the default language since v1.6), using the **English column** of the proposal §2 glossary,
  exactly: Agent, Draft, Published, Conversation, Run, Chat, Tests, Details. Sentence case everywhere.
  **Never:** "Something went wrong", sealed box, engine, events, turn, attempt, "None chosen", Test as the
  name of a run feature. v1.11: **Chat** is the agent page's tab for talking to the agent; its target is
  "Published vN" or "Draft" and the composer repeats it ("To: Draft"). "Use" and "Try draft" are no longer
  names of tabs or panels.
- **"Needs you"** is the only status label for "waiting for a person" (run card, approval dock, autosave
  indicator); never "Waiting for approval" or "needs approval" as a *run status* ("Needs your approval" is fine as
  supporting text). **"Needs approval"** (v1.7, team decision) is the *badge of a tool* with external effects (an
  attribute, outline badge + hand icon), never a status.
- **Run statuses** (v1.7): Queued · Starting · **Working** · **Needs you** · **Done** · Failed · Cancelled · Timed out.
  Never "Running", "Succeeded", "Waiting", "In progress" or "Completed" as labels.
- **"Try"** appears only on the agent page's button **Try** (es: Probar), which opens **Chat** with the target set
  to **Draft** and shows only while the agent is not published, and in the retry action "Try again". No tab is
  called "Try", and no other button is (v1.11: Chat on Draft replaces "Try draft").
- Spanish is the translation (the product ships en/es): Spanish copy and the Spanish fixture values live in
  the proposal §2 glossary, not in the screens.
- Formats are en-US: 12-hour times ("10:32 AM"), a decimal point ("1.1 s"), a thousands comma ("2,140
  tokens"), dates like "Saturday, December 12", relative times like "5 min ago", "1 of 4"; durations stay
  "18 s", "2 min 55 s". Typographic quotes “ ” in visible copy.
- No emoji anywhere in the UI.
- Use the shared fixtures so screens tell one story. **This table is the single source**; when a screen
  needs a value that is not here, add it here first.

| Fixture | Value |
|---|---|
| Workspace | **Acme** (organisation), fresh install in first use |
| User | **Ana Pérez** (AP) · editor and **admin** (so she sees "Show technical details"); viewer case (`?role=viewer`): asks *admin* |
| Other editor (lock lost, 412) | Luis Romero |
| Agent authors (agents list) | Daily news, Email replies: **Ana Pérez** (shown as "You") · Research a topic, Meeting notes: **Marta Gil** (MG) · Ticket triage: **Luis Romero** (LR). Mirrored in `mock.js` (`FIXTURES`) |
| Shell | Instance **Acme** under the brand · account menu: Dark theme, Technical details, Profile, Sign out |
| Agent | **Daily news** · description "Summarizes the tech news every morning" · gpt-x (default model) · no memory · `web_search` |
| Long agent name (v1.13, agent-diagram `?state=long-name` only) | “Daily tech news for the Acme leadership team: five stories with sources every weekday, and a summary of the week on Mondays” (exercises the panel head's two-line clamp; the rest of the page keeps “Daily news”) |
| Agent version | **"Published v3"** on every screen that shows the published agent today (agents, agent-use, run, agent-anatomy, copy list). The builder is the same agent on its first day: "Draft", and its first publish creates **version 1** ("Published v1" appears only in builder `published`). agent-edit is the v3 agent's **draft of v4** (the "Diagram draft changes" row): its Publish sheet creates **version 4**. |
| Other agents | Email replies (Draft) · Research a topic (Published v1, Unpublished changes) · Meeting notes (Published v4, gpt-x-mini) · Ticket triage (Draft, Luis Romero) |
| Default model | gpt-x (Acme default); alternative gpt-x-mini |
| First message | “give me today’s news” (run page h1, conversation list, every user bubble) |
| Instructions | "You are a tech editor. Every morning, find the tech news from the last 24 hours." + 5 rules (5 stories, two sentences each, link to the source, in English, flag rumors) |
| Answer (same everywhere: agent-use, run, agent-edit, builder, catalogue) | Title "Tech · Saturday, December 12"; intro "Five stories from the last 24 hours, from 11 sources. What matters most to **Acme** comes first."; 5 items **AI regulation · Cybersecurity · Semiconductors · Mobile · Investment**, each ending with a link labelled **"Source"** (sr-only suffix ": <topic>" for a unique name); "Why it matters" table (Topic · Impact for Acme, 3 rows); blockquote "Sources checked with `web_search`. The figures come from the stories themselves and were not checked separately." Copy the markup from `screens/agent-use.html` (`#run-answer`). |
| Approval (run) | “Email the summary to team@acme.com?” · 14 people |
| Approval (builder) | “Publish Daily news as version 1?” |
| Tool in use | `web_search` (6 searches), `files.list`, `email.send` |
| Run | `run_01HZX4` · started 10:32 AM · 18 s · 2,140 tokens (1,020 input · 1,120 output) |
| Error | `provider.unreachable` → "The model provider could not be reached." (§4.6), 4 s; next step "If it keeps failing, tell whoever runs OAF" |
| Time-out | "Reached the 5-minute limit per run." |
| Slow start | "Starting is taking longer than usual." |
| Diagram (D1, Published v3) | **Inputs:** Conversation · Schedule "Every day at 8:00 AM" (Europe/Madrid) · API "From code" (`startRun`) · workflow "Weekly newsletter" (on Mondays). **Agent:** Instructions "Tech editor · 5 rules" · gpt-x (Acme default) · No memory · Limits "5 min · 20 steps per run". **Capabilities:** `web_search` · knowledge "Trusted sources" (11 outlets) · `files.list` (Acme files) · `email.send` (Needs approval · Acme mail · team@acme.com; viewers see “Email · Acme account”) · sub-agent "Research a topic" (Published v1). **Output:** Formatted text (markdown) · Replies to the sender |
| Diagram draft changes | vs Published v3: new Webhook · Instructions “5 stories” → “3 stories” · Limits 5 → 3 min · removed `files.list` |
| Diagram problem | `email.send`: "The team@acme.com account no longer gives OAF access" → Reconnect |
| Run links | Only two runs have a view, and every link goes to that same run: `run_01HZX4` (10:32 AM, “give me today’s news”) = `run.html`, and on the diagram `agent-use.html?state=done` (`?state=failed` for its failed variant); `run_01HZX7` (8:00 AM) = `agent-diagram.html?state=run-trace` (no full page). Other runs in lists are plain text. |
| Diagram run (run-trace) | `run_01HZX7` · Schedule today 8:00 AM · **ran on v2** (v3 was published at 8:14 AM: “Ran on v2 — current is v3”, View version 2) · Failed · 2 min 55 s · steps 1 Schedule ("Started this run at 8:00 AM.") · 2 Starting 1.1 s · 3 Thinking 2.0 s · 4 `web_search` 8.7 s · 5 Wrote 1.6 s · 6 `email.send` needed you, approved by Ana Pérez 2 min 41 s · 7 `email.send` failed 0.6 s (`connection.unauthorized`) |
| Versions (v1.7) | v3 · Luis Romero · today 8:14 AM · “Wording: two sentences per story.” · v2 · Marta Gil · Dec 3 · “Adds Trusted sources and email.send (needs approval).” · v1 · You · Nov 28 · “First version: 5 stories with sources.” Same structure in v2 and v3, so the v2 run draws on today's diagram |
| External effects (v1.7) | A tool that sends, writes, deletes, pays or publishes outside OAF declares `side_effect: external` and shows **Needs approval** (`email.send`); read-only tools (`web_search`, `files.list`) don't. Admins can only make it stricter; a sub-agent with such a tool inherits the mark. The safeguard an editor can remove (and must confirm) is `email.send`'s recipient limit “Only send to team@acme.com” |
| Viewer (v1.7) | `?role=viewer` / agent-diagram `?state=viewer`: full structure, tool and connection names; accounts as “Email · Acme account”; no credentials; instructions only as their summary (“Tech editor · 5 rules”) |
| Workflow (v1.15, W1–W7) | **Weekly newsletter** · “Sends the week’s tech news to the team every Monday” · **Published v3**, by Ana Pérez (“You”); the workflow that calls Daily news on Mondays. Builder (W6) = its first day: Draft, its first publish creates **version 1** |
| Workflow steps | Triggers: Schedule **“Every Monday at 9:00 AM”** (Europe/Madrid) · Form **“Run with a form”** (Week of, required · Send to: team@acme.com (14) or Only me · Focus, optional). Then **“Summarize the week”** (Agent · Daily news, Published v3) → **“3 or more stories?”** (Condition) → Yes: **“Email the newsletter”** (Email · Acme mail · team@acme.com · Needs approval) · No: **“Tell Ana”** (Notification). Edges: `sched>news, form>news, news>check, check>send, check>notify` |
| Workflow run | Today **10:41 AM**, form by You, To: Published v3, week of Dec 7, send to team@acme.com · steps: form → Summarize the week (5 stories, 16 s) → 3 or more stories? (5, so Yes) → Email the newsletter (Needs you; approved by Ana Pérez after 1 min 50 s; sent to 14 people) · Done · 2 min 12 s · 2,480 tokens · approval “Email “Tech this week” to team@acme.com?” · failed variant: Summarize the week, `provider.unreachable`, 4 s. Its only view: `workflow-runs.html?state=run` |
| Workflow runs, versions, tests, memory | Runs: Today 10:41 AM (Done) · Mon, Dec 7 9:00 AM (v3, Done) · Today 10:20 AM (Draft, test “Quiet week”, Failed) · Mon, Nov 30 (v2, Done, told Ana) · Mon, Nov 23 (v1, Failed). Versions: v3 You Dec 4 · v2 Marta Gil Nov 27 · v1 You Nov 20. Tests: Busy week, Two stories (Passed), Quiet week (Failed: “Reached “Email the newsletter”, expected “Tell Ana”.”). Memory: `last_sent_week`, `subscribers`, `last_topics`, `quiet_weeks`. Lock holder: Luis Romero, since 10:12 AM |

## 6. Accessibility checklist (proposal §7), per screen

- [ ] Exactly one `h1`, and it is the page title. Each section has its `h2`.
- [ ] Landmarks: `aside` nav, `main#main`, and the skip link works.
- [ ] Every async surface has one polite live region, mounted empty.
- [ ] Every disabled control uses `aria-disabled` + `aria-describedby` → a visible reason.
- [ ] Required fields have `required` + "(required)"; errors use `aria-invalid` + described text.
- [ ] Links have unique names ("Open *Daily news*"); icon buttons have `aria-label`.
- [ ] Status is never shown by colour alone (icon + word).
- [ ] Targets are ≥ 24 px (44 px on mobile, handled by the tokens if you use the components). Checkboxes,
      radios and switches are wrapped in their row label (`.oaf-check`, `.oaf-switch-row`), so the row is the
      hit area.
- [ ] Shortcuts are shown where relevant (⌘K, ⌘⏎ on a page's main action, ⏎ to send in a chat box on desktop with ⇧⏎ for a new line (on a phone Return adds a line), Esc), with `aria-keyshortcuts`.
- [ ] The page works at **390 px** with no horizontal overflow. R1 (`agent-use.html`) and C5 (`builder.html`)
      must be fully usable there, with a pending approval in the approval dock above the composer
      (`.oaf-approval-dock`). On the phone's sheet the request comes first (oaf-ui#326): its title, first lines
      and Approve and Reject are on screen, and the conversation may step away behind a visible "Show
      conversation" line until the person answers. Shown again, the conversation never squeezes the request:
      the sheet scrolls. Wider panels keep the conversation's own height.
- [ ] The page is correct in dark (the default), in `?theme=light`, and with JS disabled (the default state).

## 7. Register the screen in index.html

Edit only your row. Set `data-ready="true"`, turn the title into a link, add one link per state, and
switch the badge:

```html
<li class="oaf-list__row gal-row" data-ready="true">
  <span class="gal-id">C4</span>
  <div class="oaf-list__main">
    <h3 class="oaf-h3"><a class="oaf-link oaf-link--quiet" href="screens/agent-edit.html">Draft editor</a></h3>
    <p class="oaf-muted">Edit tab of the right panel; autosave and lock · §3.3–3.4</p>
    <div class="gal-states">
      <a class="oaf-btn oaf-btn--ghost oaf-btn--sm" href="screens/agent-edit.html?state=saving">saving</a>
      <!-- one per state; the default state is the title link -->
      <a class="oaf-btn oaf-btn--ghost oaf-btn--sm" href="screens/agent-edit.html?theme=light">light</a>
    </div>
  </div>
  <div class="oaf-list__side"><span class="oaf-badge" data-tone="success">Ready</span></div>
</li>
```

The one-line description must keep its proposal reference (§…).

## 8. Before you hand off

```sh
node tools/lint.mjs screens/<your-file>.html index.html   # must print "lint ok"
```

Then open the screen at 1440 and 390 px, in dark and light, in every state, and once with JavaScript
disabled. The browser tools (capture, check-motion, agent-page/check, record-flow) find Playwright, Chromium and fonts through
`tools/env.mjs`: set `PW_BROWSERS` (Playwright's browsers folder) and `FONTCONFIG_FILE` (a fontconfig file, or
`system` for the host's fonts); `OAF_UI_MODULES` (a folder with `node_modules/@playwright/test` and
`@axe-core/playwright`) defaults to the nearest such `node_modules` above the mockups (oaf-ui's own). A missing one stops
the tool with a message saying what to set; no host path is written in the repo.
`node tools/capture.mjs [--only=<screen>]` re-shoots every state linked from `index.html`
(`?chrome=0`, 1440×900 dark — `<name>.png` —, 1440×900 light — `<name>-light.png` — and 390×844 dark — `<name>-mobile.png`; `--wide` adds 1920×1080 dark, shots only) into `shots/` and runs axe (WCAG 2.2 AA) plus the 390 px
overflow check; results in `qa/capture.md`. The six workflow screens (workflow, workflow-run, workflow-edit, workflow-runs, workflow-versions, workflow-builder; v1.15) are generated too, from `tools/workflow-page/` (`node tools/workflow-page/screens.mjs`, then `node tools/workflow-page/check.mjs`); they reuse the agent page's panel, head and ribbons from `tools/agent-page/lib.mjs`. The four agent-page screens (agent-diagram, agent-use, agent-edit, agent-anatomy) are generated: edit `tools/agent-page/` and run `node tools/agent-page/screens.mjs` (then `node tools/agent-page/check.mjs` for the one right panel — tabs (ARIA, arrows, shortcuts), permissions, the Chat target, node → field, Esc → node, the ribbon and its flags, v1.12 open on entry with the page header in its head (no chip) and the mobile peek; v1.13 the badges on the head's first row, the name clamped to two lines with its title, Publish on the draft row, the Menu ribbon, and each ribbon level with its container's × (and with each other) within 1 px —, compact diagram, modal and sheet interactions), not the HTML. `node tools/check-motion.mjs` checks every open/close animation, its direction (v1.11: start and end position of the panel, nav drawer, bottom sheet, ribbon and menus; v1.13 the Menu ribbon travelling with the nav drawer) and the reduced-motion fallback (v1.7). `capture.mjs` (v1.11) also shoots every link at 1440×700 and 1280×800 and checks that the composer, panel head (v1.12: its identity and Publish) and approval actions fit the viewport height. `node tools/record-flow.mjs` (v1.10) re-records the diagram flow demo, `shots/agent-diagram-run-trace-flow.webm` and its frame strip `shots/agent-diagram-run-trace-flow-strip.png`; run it after any change to the edges or the run-trace state. `capture.mjs` never deletes or re-makes these two. Make no external requests: no CDNs, fonts, images or analytics, and no URL starting with
`http`.
