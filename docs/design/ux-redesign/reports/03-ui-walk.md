# 03 · UI walk: creating and running an agent (first-time user)

Walk of `oaf-ui` at `49b499a` (main), driven by Playwright against the in-repo `FakeApi`.
Viewports: 1440×900 light (primary), 1440×900 dark, 390×844 light (mobile). 204 screenshots in `../shots/`, named `NN-short-name[-dark|-mobile].png`; every step exists in all three variants.

> **How to read the numbers.** The fake answers in memory, so "feedback latency" is *render* latency, not network latency. Steps that load a page (`goto`) include ~0.7–1.2 s of Vite dev-server module loading and are not representative of production. Real API latency is not measured anywhere in this report.

---

## 1. Setup used

| Item | What |
|---|---|
| Backend | `FakeApi`, mounted by the development harness `ds-gallery.html?screens&…` (the **real signed-in screens inside the real `AppShell`**, over the fake). Not the production entry (`index.html` + `config.json`), so no sign-in. |
| Server | `node_modules/.bin/vite --port 5391 --strictPort` from `oaf-ui` (default `vite.config.ts`; `vite.dev.config.ts` and `public/config.json` untouched). Started twice, stopped both times by PID; port 5391 verified closed, no node/chromium processes left. |
| State flags (harness query string) | Fresh install: `?screens&agent_builder&workflow_builder`. Ready assistant: `&assistant=ready&onboarded`. Populated: `&run&chat_agent`. Failure `&run_fails`, tools `&run_tools`, cancel `&run_held`, viewer `&role=viewer`, suggestion `&suggestion=agent`. |
| Browser | None was installed. I downloaded Playwright's **Chromium headless shell 156** into `a local Playwright browsers folder (not in git)` (`PLAYWRIGHT_BROWSERS_PATH`), using the repo's own `playwright` binary. Nothing global, no `package.json`/lockfile change. |
| Fonts | The host has **no system fonts**, so text rendered blank. `walk/fonts.conf` points fontconfig at Lato (taken from the qemu docs on this machine). Metrics differ slightly from the real UI font stack; layout conclusions (wrapping, truncation) are therefore approximate. |
| Scripts | `a local walk folder (not in git)`: `lib.mjs` (recorder: clicks, typed fields, latency to first visible feedback, screenshot, active element, axe WCAG 2.2 AA), `journey.mjs` (fresh install → result), `entries.mjs` (entry points, chat, validation, failure, cancel, keyboard), `manual.mjs` (hand-made agent, and the orphan "Try an agent" page), `run.sh` (env wrapper). Raw data: `walk/out-{journey,entries,manual}-{light,dark,mobile}.json`. |
| Repo state | `git status` clean in `oaf-ui` before and after. |

**Method notes.** Clicks = pointer clicks I had to make; "typed" = text fields filled. Latency = ms from my first action in the step to the first expected element being visible. "Focus" = `document.activeElement` after the step. Axe ran after every step except the middle onboarding turns. I looked at ~25 of the 204 images by eye; the rest are covered by the scripted text dump, focus check and axe. I did **not** use a screen reader.

Mobile numbering differs from desktop after the point where mobile needs an extra step: journey steps ≥15 are shifted +1 (the "The agent" tab step), entries steps ≥31 are shifted +2 (the navigation-drawer steps).

---

## 2. Flow tables

Severity: **S1** blocks or misleads a first-timer · **S2** costs time or trust · **S3** polish / accessibility nit. Screenshot links are the light-desktop ones.

### Flow A: fresh install → first result (`journey.mjs`)

Total, light desktop: **17 clicks + 9 text entries** (mobile: 20 clicks). Dark: identical to light.

| Step | Screenshot | Clicks | Feedback latency | Observation | Sev |
|---|---|---|---|---|---|
| 1 Land on `/` | [01](../shots/01-home-fresh-install.png) | 0 | 789 ms (page boot) | Heading says "Home" but the page is an *Add a provider* form: provider select, Name, API key, greyed *Add provider*. No welcome, nothing about what OAF does or what comes next. The sidebar offers Agents, Workflows, Runs, Connections, Templates, People, Settings, none of which can do anything yet. | S2 |
| 2 Fill provider | [02](../shots/02-provider-filled.png) | 0 (+2 typed) | n/a | Helper text is good ("Pasted once and kept in the vault…"). Name is empty with no suggestion. Submit is disabled with no hint of what is missing. Focus ring visible. | S3 |
| 3 Add provider | [03](../shots/03-home-pick-model.png) | 1 | 842 ms | Next step *Choose the assistant's model*. Copy: "New agents use the model for new agents in Settings. Until that is set, they use this one." is circular and jargon-heavy. "Building workflows needs a larger model" appears before the user has chosen to build anything. | S2 |
| 4 Use this model | [04](../shots/04-onboarding-q1.png) | 1 | 52 ms | Lands in onboarding: "Question 1 of at most 5", free-text answer box. The only escape, *Skip for now*, sits under the form and says it "opens Agents". | S2 |
| 5–9 Five onboarding answers | [05](../shots/05-onboarding-a1.png) … [09](../shots/09-onboarding-a5.png) | 1 each (+1 typed) | 59–139 ms | Five free-text turns before the user may build. Questions such as "How comfortable are you with technical settings?" are choice-shaped but have no options. The transcript grows below the form (page 900 → 1088 px). Focus drops to `<body>` after every Send because the textarea is replaced. | S2 |
| 10 Suggestion | [10](../shots/10-home-suggestion-and-choice.png) | 0 | n/a | "Here's something to build first" (*Build this* / *Dismiss*) above "Or start from scratch": *Build an agent* / *Build a workflow*. The suggestion body is the answers glued together with " / " (likely a fake artefact, see §5). | S3 |
| 11 Build an agent | [11](../shots/11-builder-start.png) | 1 | 816 ms | Opens an *empty* three-column builder: "Tell the assistant what you want to build." No example prompts. The message box is at the bottom of the left column, below the fold on 900 px. This is a different start screen from `/agents/build` (see Flow B). | S2 |
| 12 Type request | [12](../shots/12-builder-request-typed.png) | 0 (+1 typed) | n/a | Label "Message the assistant"; fine. | |
| 13 Send | [13](../shots/13-builder-working.png) | 1 | 18 ms echo; reply in <1.5 s | The user's message is echoed at once; the assistant reports "4 steps". | |
| 14 Test approval | [14](../shots/14-builder-test-approval.png) | 0 | 0 ms | The assistant stops: "Waiting for you: Test …". The approval card lives in the **right** pane, under a "Waiting for your approval" tooltip that overlaps the agent title; the page is **3030 px** tall at 1440×900. The card says "This agent has no model, so it cannot answer" although the user just chose the assistant's model. | S1 |
| 15 Approve → confirm | [15](../shots/15-builder-approve-dialog.png) | 1 | 87 ms | A second dialog, "Approve this? … An answer cannot be changed.", with an optional comment. Focus moves into the dialog (good). Heavy wording for a sample test run. | S2 |
| 16 Publish approval | [16](../shots/16-builder-publish-approval.png) | 1 | 102 ms | Same pattern again: card → confirm. | S2 |
| 17 Published | [17](../shots/17-builder-published.png) | 2 | 1131 ms | "Published as version 1." The right pane shows *Model: None chosen* beside a *Published* badge. *Test* / *Run* are small links at the top of the pane. Net cost of the build: **4 clicks** on approvals, two dialogs. | S1 |
| 18 Open the agent | [18](../shots/18-agent-page-from-builder.png) | 1 | 830 ms | Lands on the **Chat** tab. Header has seven actions (Explain, Edit next version, Change with the assistant, Run, Unpublish, Copy, Delete) and eight tabs. | S2 |
| 19 Run | [19](../shots/19-run-dialog.png) | 1 | 32 ms | Clean dialog: "Run <name> · Tell the agent what to work on." Focus in *Message*, helper "Empty, the agent runs with no input." | |
| 20 Type `dame noticias` | [20](../shots/20-run-dialog-filled.png) | 0 (+1 typed) | n/a | | |
| 21 Start the run | [21](../shots/21-run-started.png) | 1 | 39 ms | The dialog closes and a small inline `role=status` line appears: "The run has started. Open the run". The user stays on the agent page, with no spinner and no progress. Focus falls to `<body>`. | S2 |
| 22 Open the run | [22](../shots/22-run-opened.png) | 1 | 78 ms | Title **"Run run_2"** (an id), "Waiting for the first events…", status *Waiting*. | S2 |
| 23 Progress | [23](../shots/23-run-progress.png) | 0 | *Running* at ≈1.3 s | Status badge + *Cancel run*; "What happened" lists Queued → Starting → Running in a sealed box → The engine started. *Steps* says "No steps reported yet." for the whole run. The layout shifts a few px when *Cancel run* disappears. | S2 |
| 24 Result | [24](../shots/24-run-result.png) · [dark](../shots/24-run-result-dark.png) · [mobile](../shots/25-run-result-mobile.png) | 0 | Answer at ≈3.9 s (status still *Running*), *Done* at ≈5.1 s | The **Answer** card sits *below* "About this run" (≈440 px down on desktop, ≈560 px on mobile). Two overlapping timelines (*Steps* and *What happened*). *Usage* is shown ("12 tokens in, 8 out"). | S2 |

### Flow B: every entry point to "create an agent" (`entries.mjs`)

| Entry point | Screenshot | Clicks to a usable start | Feedback | What the user sees | Sev |
|---|---|---|---|---|---|
| Agents list, empty state | [30](../shots/30-agents-empty.png) | n/a | 1.4 s (boot) | "No agents yet. Describe what you want and I'll build it, or start a new agent yourself." Three buttons for the same job: header *Build with the assistant*, header *New agent*, body *Ask the assistant* (+ *Read more*, an external link). | S1 |
| *Ask the assistant* (empty-state button) | [31](../shots/31-agents-ask-assistant-button.png) | 1 + 1 more | 144 ms | Goes **to Home** and its "What would you like to build?" chooser; one more click on *Build an agent* gets an *empty* builder. | S2 |
| *New agent* (header) | [32](../shots/32-agents-new-agent-dialog.png), [33](../shots/33-new-agent-dialog-empty.png) | 2 + 1 typed | dialog 1.2 s (includes boot) | Dialog asks only for a Name ("Give it a name. You can change everything else on its profile") and creates a **blank draft** with no instructions or model. *Create draft* is disabled until a name is typed. | S2 |
| *Build with the assistant* (header) → `/agents/build` | [34](../shots/34-agents-build-start-form.png), [35](../shots/35-agents-build-start-empty.png), [36](../shots/36-agents-build-specialisation.png) | 1 + type + 1 | 1.2 s (boot) | A proper start form: Specialisation (No specialisation / Inbox triage / Research helper, "Optional. A starting point…"), "What should the agent do?", *Start building*, and a checkbox "Build and publish without asking" that the empty builder shows only after the fact. *Start building* is disabled while empty, with no hint. | S2 |
| Home chooser *Build an agent* | [41](../shots/41-home-chooser.png) | 1 | 1.2 s | Two large cards. Axe: `label-content-name-mismatch` ×2 (accessible name "Build an agent" omits the visible description). | S3 |
| Home suggestion *Build this* | [42](../shots/42-home-suggestion-build-this.png) | 1 + Send | 2.0 s | Opens the builder with the suggestion **pre-filled but not sent**; the user must press *Send* again. | S3 |
| Templates | [37](../shots/37-templates-list.png), [38](../shots/38-template-form.png), [39](../shots/39-template-form-submit-empty.png) | 2 | 207 ms | Only one template (*Newsletter*, a **workflow**). Its form needs RSS feeds, recipients and an email connection ("You have no account this template can use. Add one in Connections"). *Create* is disabled with no stated reason. Not a path to a first agent. | S2 |
| Workflows empty state | [40](../shots/40-workflows-empty.png) | n/a | 0.7 s | Mirror of the agents page: *Build with the assistant*, *New workflow*, *Ask the assistant*. | S3 |
| `/agents/new` "Try an agent" | [80](../shots/80-try-agent-orphan-page.png) | **no link anywhere in the UI** (grep of `src/`: reachable only by typing the URL) | 988 ms | The shortest path (name + provider + model → published → ask) exists but is orphaned. It sets no instructions at all. | S1 |
| Mobile navigation | [31](../shots/31-nav-menu-open-mobile.png) | 1 to open, 1 to pick | 28 ms | Drawer titled "Main" with a large empty gap above the list. | S3 |

### Flow C: populated workspace, chat and run (`entries.mjs`)

| Step | Screenshot | Clicks | Latency | Observation | Sev |
|---|---|---|---|---|---|
| Agents list | [43](../shots/43-agents-list-populated.png) | 0 | 1.2 s (boot) | Table Name / State / Updated; no *Run* shortcut per row, no last-run info. | S3 |
| Open published agent | [44](../shots/44-agent-page-chat-tab.png) | 1 | 877 ms | Default tab **Chat**; a draft defaults to *Configuration*. | S3 |
| Chat: send `dame noticias` | [45](../shots/45-agent-chat-ask.png) | 1 (+1 typed) | **4.4 s** to the reply | A separate way to "run" the agent: conversation view, no run page, no steps. | S2 |
| Run dialog (no declared input) | [46](../shots/46-agent-run-dialog-no-input.png) | 2 | 1.8 s incl. boot | Free-text *Message*. | |
| Esc closes the dialog | [47](../shots/47-agent-run-dialog-esc.png) | 0 (1 key) | 15 ms | Works; **focus lands on `<body>`**, not on *Run*. | S2 |
| Run form with a required field | [48](../shots/48-agent-run-form-required.png) | 3 | 2.2 s incl. boot | "Fill this in to start." Inline, field-level. | |
| Runs list | [49](../shots/49-runs-list.png) | 0 | 0.8 s | Filters (status, started, agent) plus a "Pending actions" link; rows are run ids. | S3 |
| Viewer role | [50](../shots/50-viewer-no-run-button.png) | 1 | 1.9 s | No *Run* button (correct), but also no explanation of why a viewer cannot run. | S3 |

### Flow D: failure, cancel, keyboard (`entries.mjs`)

| Step | Screenshot | Clicks | Latency | Observation | Sev |
|---|---|---|---|---|---|
| Failed run | [51](../shots/51-run-failed.png) | 4 + 1 typed (to start) | *Failed* at 5.6 s | Red banner: "The provider could not be reached. Check its address, and check the **egress allowlist**: a provider on a private address, or one whose name resolves to an IPv6 address … needs an entry for **route kinds key_test and provider**." The same sentence repeats in "The engine stopped" and "Failed". Only *Explain* and *Ask another question* are offered. | S1 |
| Run with tool calls | [52](../shots/52-run-with-tools.png) | 4 + 1 | 5.7 s | Steps show a model call, `files.list` *Done*, an "Outside content" badge (good), duplicated in "What happened". | S3 |
| Queued run | [53](../shots/53-run-held-queued.png) | 4 + 1 | 2.2 s | Status *Waiting*, "Waiting for the first events…", *Cancel run* available. | |
| Cancel dialog | [54](../shots/54-run-cancel-dialog.png) | 1 | 62 ms | "Cancel this run? The run stops and its sealed box is removed. A cancelled run cannot be resumed." Default focus is the safe *Keep running*. The confirm button is also labelled "Cancel run", the same as the trigger. | S3 |
| After cancelling | [55](../shots/55-run-cancelled.png) | 1 | 821 ms | Status badge reads **"Skipped"**; only the timeline says "Cancelled". | S2 |
| Keyboard to *Run* | [56](../shots/56-keyboard-tab-to-run.png) | 4 Tab presses | n/a | `Skip to content` first, then All agents → Explain → Edit next version → **Run**. Focus ring visible on every stop. | ✓ |

### Flow M: making an agent by hand, and the orphan page (`manual.mjs`)

Hand-made: **13 clicks + 3 typed** from *New agent* to "run started". Try-an-agent: 6 clicks + 2 typed (but unreachable from the UI).

| Step | Screenshot | Clicks | Latency | Observation | Sev |
|---|---|---|---|---|---|
| Name → *Create draft* | [70](../shots/70-manual-draft-created.png) | 2 | 2.6 s incl. boot | Draft opens read-only with "This agent has no model…" and **Publish already styled as the primary button**. Page is 2254 px tall. | S2 |
| *Edit* | [71](../shots/71-manual-edit-mode.png) | 1 | 109 ms | Fields are read-only until *Edit*; then *Done*, *Save changes* and "Save your changes before publishing." appear. | S2 |
| Instructions | [72](../shots/72-manual-instructions.png) | 0 (+1 typed) | n/a | | |
| Model: tab, provider, model | [73](../shots/73-manual-model-picker.png), [74](../shots/74-manual-model-chosen.png) | 5 | 166 ms | The model lives on the **AI & Tools** tab, not beside the instructions. Provider then model are two separate dropdowns. Axe: `aria-hidden-focus` on `#root` while the select is open. | S2 |
| Save → Publish | [75](../shots/75-manual-saved.png), [76](../shots/76-manual-publish-click.png) | 2 | immediate | No confirmation toast on save; the header's *Model* changes from "None chosen" to the model. | S3 |
| Run | [78](../shots/78-manual-run-dialog.png), [79](../shots/79-manual-run-started.png) | 2 + 1 typed | 42–66 ms | Same dialog/inline notice as Flow A. | S2 |
| Try-an-agent page | [82](../shots/82-try-agent-filled.png), [83](../shots/83-try-agent-published-ask.png), [84](../shots/84-try-agent-asked-run.png) | 6 + 2 | reply page ≈4.4 s | After *Create and publish* the form stays on screen with its fields greyed out and the "Your question" box beneath. | S2 |

### Cross-cutting checks

| Check | Result |
|---|---|
| Axe (WCAG 2.2 AA) across all three variants, all steps | `color-contrast`: **0 violations** in light, dark and mobile in the final runs. `label-content-name-mismatch` (Home chooser cards, 2 nodes), `aria-hidden-focus` (open model select). Nothing else. A first, mis-sequenced run once measured 1.61:1 (#c5c8ce on #fafbfd) on faded text in the builder's pending-approval pane; the image [14](../shots/14-builder-test-approval.png) shows that title dimmed. Later scans did not reproduce it, so treat as intermittent. |
| Focus after a state change | Active element is `<body>` after almost every click that swaps content (provider submit, each onboarding Send, run start, dialog close, publish). Dialogs do move focus in. |
| Keyboard | Skip link present. Four Tab stops to *Run*. Rings visible. Esc closes dialogs. |
| Dark mode | Same layout; text and status badges stay legible in the images I reviewed ([10](../shots/10-home-suggestion-and-choice-dark.png), [24](../shots/24-run-result-dark.png)). |
| Mobile 390×844 | No horizontal overflow in any step. Header truncates the product name ("OpenAgenticFrame…") and the workspace switcher to "A…". Builder splits into three tabs, and the approval is only on **"The agent"** (badge "1"). Documents reach 3667 px in the builder. The agent page wraps tabs to two rows and puts *Run* in the middle of a cluster that ends in *Delete* ([19](../shots/19-agent-page-from-builder-mobile.png)). Run dialog is fine ([20](../shots/20-run-dialog-mobile.png)). Touch-target sizes were not measured. |

---

## 3. The 15 worst friction points, ranked

1. **Seven different "ways in" to create an agent, with different start screens and no obvious primary.** Header *Build with the assistant* (a form with Specialisation) · header *New agent* (name-only dialog → blank draft) · empty-state *Ask the assistant* (→ Home → chooser → empty builder) · Home *Build an agent* (empty builder) · *Build this* (pre-filled, unsent) · Templates (workflows only) · `/agents/new` (no link). Shots 30–42, 80.
2. **The simplest path is unreachable.** `/agents/new` ("Try an agent") is not linked from anywhere in `src/`, while the linked paths cost 17 (assistant) or 13 (hand-made) clicks to a first run.
3. **Assistant build = two approval round trips, each a card + a confirm dialog (4 clicks), in the most crowded screen.** Three panes, 3030 px tall at 900 px, a tooltip overlapping the title, and on mobile the approval is on a tab you must notice from a "1" badge. Shots 14–17, mobile 15.
4. **Contradictory model messaging.** The provider/model steps say new agents "use this one", but the draft, the approval card and even the *Published* agent show "None chosen" / "This agent has no model, so it cannot answer". Shots 14, 17, 18. (Fresh-install state only; see §5.)
5. **Mandatory-feeling five-question onboarding before the first build**, free text for choice-shaped questions, skip hidden under the form, focus lost each turn. Shots 04–09.
6. **Failure message is operator language shown to every user** ("egress allowlist", "route kinds key_test and provider"), repeated three times on the page, with no "fix it" action. Shot 51.
7. **After *Start the run* the user stays put** with only a small inline line and must click *Open the run*; no auto-navigation, no progress where they are. Shot 21.
8. **The result is not the first thing on the run page.** The title is an id ("Run run_2"), the Answer sits under a metadata card, *Steps* says "No steps reported yet" while *What happened* repeats the story, and the Answer appears ~1 s before the status says *Done*. Shots 22–24.
9. **Agent page overload and three run-like verbs.** Seven header actions, eight tabs, *Run* vs the *Chat* tab (default for published agents) vs *Test* (drafts and builder links). Delete sits beside Copy/Unpublish. Shot 18 + mobile 19.
10. **Hand-made agent is a maze.** Read-only until *Edit*, model on another tab (5 clicks), *Save* before *Publish*, and *Publish* is the primary button on a draft that has neither instructions nor a model. Shots 70–76.
11. **Focus is dropped to `<body>` after nearly every transition** (including after closing the Run dialog with Esc). Keyboard and screen-reader users lose their place. Steps 03–09, 21, 47.
12. **Cancel ends as "Skipped".** The status badge contradicts the timeline's "Cancelled", and the confirm button repeats the trigger's label. Shots 54–55.
13. **Mobile chrome and the builder.** Truncated product name and workspace switcher, a drawer with a large blank gap, the builder in three tabs with the key action hidden, 3.6k-px pages. Mobile 31, 14–15.
14. **Disabled submit buttons give no reason** (*Add provider*, *Start building*, *Create draft*, *Create and publish*, template *Create*). The template form also demands an email connection the user does not have, with the only hint below the field. Shots 02, 35, 39.
15. **Accessibility nits.** Home cards: accessible name omits the visible description (`label-content-name-mismatch`, voice-control risk); the open model select hides `#root` while holding focus (`aria-hidden-focus`); dimmed pending-approval title with intermittent low contrast. Shots 41, 73, 14.

---

## 4. What the walk did not cover, or could not

**Because it is the fake**
- **Real answers.** The fake always answers "Lima is the capital of Peru." (or "Re: <question>" in chat), so nothing here says whether `dame noticias` would produce news, use tools, or be good. The run page's real handling of a long, structured or streamed answer is unseen.
- **Real latency and streaming.** Latencies above are in-memory render times. The run page's ~1.3/3.9/5.1 s cadence is the fake's polling script, not the platform's.
- **Real failures.** `?run_fails` shows one canned message key; other failure causes, budget/limit stops, step limits and approval waits mid-run were not walked (the harness has `?agent_trace`, I did not use it).
- **Provider key problems** (`?reject=`), the Gmail OAuth pause of the *Inbox triage* specialisation, connections, MCP, knowledge, tests, triggers, schedules and webhooks.
- **Other people.** Two members editing, draft locks, "Act without asking", someone else approving.

**Fake artefacts to ignore when judging the UI:** "Took 733 hours" (the fake clock starts on Nov 12; run times are Dec 12); run ids as titles are real but `run_1` numbering is fake; the onboarding assistant repeats the first answer and builds the suggestion by concatenation; "Model: None chosen" in the fresh path may simply be the fake not applying the "model for new agents" default (with `?model_defaults` the model shows `model-1`), though the contradicting copy on screen is the UI's.

**Because of how I ran it**
- Not the production entry point: **sign-in, sign-up, e-mail verification, setup wizard** were not walked (the harness supports `?signedout`; excluded by the task's "no login" constraint and scope).
- **Spanish UI** (`?lang=es`) not walked, although the user typed Spanish into an English UI.
- **Chromium only**, with substitute fonts and a Vite dev server (unminified, slow first loads). No Firefox/WebKit, no real device, no touch-target measurement, no pinch/zoom or 200 % text-size check, no `prefers-reduced-motion` run.
- **No assistive technology.** "Accessibility" here means axe, focus order, focus rings and role/label reading from the DOM.
- I eyeballed about 25 of the 204 screenshots; the dark and mobile sets were checked mainly through the same scripted assertions plus axe.

---

Report path: `reports/03-ui-walk.md`
