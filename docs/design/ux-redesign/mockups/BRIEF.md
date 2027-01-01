# Mockup brief — OAF redesign, flows "create an agent" and "run an agent"

Source of truth: `../proposal/v1.md` (Spanish, v1.2). Evidence: `../reports/01-code-audit.md`, `02-api-runs.md`, `03-ui-walk.md`; current UI screenshots in `../shots/` (what we are replacing, not what to copy).

## Product and audience
OAF (OpenAgenticFramework) is a self-hosted platform to build, run and govern AI agents and workflows, installed by individuals and companies on their own infrastructure. Users range from non-technical staff to platform engineers (a "technical level" setting shows raw detail on demand).

## Direction (decided)
- Simple, elegant, neutral, minimalist, accessible (WCAG 2.2 AA), first-class UX, succinct copy.
- Neutral grey base (no blue tint), flat surfaces, 1px borders, shadows only on floating layers, ONE restrained ink-blue accent used only for the primary action, focus and selection.
- System font stack (no web fonts, no CDN, no external requests at all — strict CSP product). Type scale 12 · 14 · 16 · 18 · 22 · 28.
- Comfortable density by default. Motion 120–200 ms, only for state changes, disabled under `prefers-reduced-motion`.
- One line-icon set, inline SVG, sizes 16/20 via tokens. No emoji in UI.
- Light and dark themes, **dark by default** (v1.5; light via `?theme=light` and the account menu); mobile at 390 px wide.
- UI copy in **English** (the default; Spanish is the translation, product ships en/es), using the English column of the proposal §2 glossary exactly: Agent, Draft, Published, Conversation, Run, Try draft, Tests, Details; "Needs you" is the only label for a run waiting for a person. Never: "Something went wrong", sealed box, engine, events, turn, attempt, "None chosen", "Chat"/"Test" as feature names.
- v1.6: English by default.

## Decisions to reflect
1. Run + Chat + Try unified: one conversation, one message = one run (§4.1). Same component for the draft ("Try draft") and the published agent ("Use").
2. First run is on the draft, no publish needed (§3.3).
3. Autosave with status indicator; no Save/Done buttons; edit lock taken on first change (§3.4).
4. Branding is later, but brand tokens exist now (§6.5): `--oaf-brand-*` feeds the accent family.
5. One place for each thing (v1.14, decision 20). A **modal is only for a form that needs immediate attention and needs no other context in view** (create an agent, confirm publish, confirm delete). **Never** show runs, traces, step histories or anything that reads better next to the diagram or the page in a modal: they go in the right panel (Chat, Runs) or on their own page. Testing the draft is **Chat with the Draft target**: Test opens Chat on "To: Draft" with the message ready, the run streams in the chat turn and the diagram marks where it is.
Open questions — use these defaults: system fonts; comfortable density only; `/agents/new` retired; assistant approvals only for publish and external effects.

## Token system (must be used by every component; no raw values outside token files)
Three layers (§6.1): `--oaf-ref-*` primitives → `--oaf-*` semantic → `--oaf-<component>-*`. Families: color (incl. success/warning/info/disabled and the run-status set of §2), space (4 px base), font-size + line-height, weight, radius, shadow/elevation, z-index, duration + easing, control heights, icon sizes, container widths, focus ring, brand (§6.5). Screens use only semantic and component tokens.

## Files and layout (all under `this folder (docs/design/ux-redesign/mockups/)`)
- `tokens/tokens.json` (W3C DTCG format) and `tokens/tokens.css` (the same values; light + `[data-theme=dark]`).
- `tokens/TOKENS.md` — per token: role, when NOT to use it, allowed pairings. Written for humans and LLMs.
- `components/components.css` + `components/COMPONENTS.md` — each component: variants, states (rest/hover/focus/busy/disabled-with-reason/error), a11y contract (role, focus, live announcement).
- `components/PATTERNS.md` — which pattern for: loading, empty, submitting, progress, success, error, offline.
- `screens/*.html` — static HTML, no build step, no frameworks, no external requests. A tiny shared `screens/mock.js` may switch theme (`?theme=light`; dark is the default), viewport-independent states (`?state=…`) and simulate timing; screens must still render meaningfully without JS.
- `index.html` — gallery: every screen and state, with one line linking it to the proposal section it illustrates.

## Screen list
Foundation (shared shell): app shell (sidebar + header), page header, buttons, inputs, tabs, menu, dialog/sheet, toast, inline status (live region), skeleton, badge/run-status, run card, composer, markdown answer, activity list, banner, disabled-reason.

Create flow:
- C1 `agents.html` — agents list populated + `?state=empty`; single "New agent" entry.
- C2 `new-agent.html` — "New agent" sheet: "With the assistant" (primary) / "Blank" / "From a template" / "Copy an agent" (§3.1).
- C3 `new-agent-blank.html`: one-screen form with defaults and "Create draft" (§3.2).
- C4 `agent-edit.html` — editor (draft) with "Try draft" conversation panel; states: `saving`, `saved`, `offline`, `conflict` (412), `lock-lost`, `needs-confirmation` (§3.3–3.4).
- C5 `builder.html` — build with the assistant, two panes, inline one-step approval (§3.5).
- C6 `first-use.html` — fresh install: provider → default model → new agent with one-click examples (§3.6).

Run flow:
- R1 `agent-use.html` — published agent, "Use" tab, conversation with the run card in each state via `?state=`: starting, slow-start (>5 s), queued, working, needs-you, done, failed, timed-out, cancelled (§4.2–4.3). Answer rendered as markdown.
- R2 `run.html` — run page reordered (§4.4); `?state=done|failed`; failure shows the two-layer error (§4.6) with "Technical details" collapsed.
- R3 `agent-anatomy.html` — header, 4 tabs, ⋯ menu open, `?role=viewer` explanation (§4.5).
- R4 mobile: R1 and C5 must work at 390 px (pending approval pinned above the composer).

## Accessibility contract (§7)
One h1 per view; focus visible; live regions mounted empty then updated; disabled controls state their reason (`aria-describedby`); required fields marked; targets ≥ 24 px (44 px on mobile); keyboard shortcuts ⌘K, ⌘/Ctrl+Enter on a main action, Enter to send in a chat box on desktop (Shift+Enter adds a line; on a phone Return adds a line), Esc shown where relevant; never colour alone for status.
