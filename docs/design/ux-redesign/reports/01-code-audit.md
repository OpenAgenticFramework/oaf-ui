# 01 — Code audit: create an agent and run it (oaf-ui)

Read-only audit of `oaf-ui` as of 2026-12-12. All paths are relative to `oaf-ui/src/` unless stated otherwise. Nothing was edited except this report.

**Scope:** creating an agent and running it. That covers screens m06, m09 and m15, the starters, Home, the design system in `src/ds` and i18n.

**Method:**
- Static reading of the code and grep counts.
- The claims marked ✔ were re-checked by hand after the first pass.
- No runtime measurement was taken. Server latency in particular was not measured.

---

## 1. Route map

The routes are declared in `App.tsx:357-450`. Routing is a hand-written `if`/regex chain over `usePath()` in `shell/router.tsx`; the router does no focus or scroll handling.

### Creating an agent

| # | Route / place | Screen (file) | What it is |
|---|---|---|---|
| C1 | `/agents` | `screens/m06/AgentsList.tsx` | The agent list. It holds "New agent" (name dialog, `:183-212`), "Build with the assistant" (`:77-82`), and an empty state offering "Ask the assistant" (`:98` → `ds/patterns/EmptyState.tsx:38-61`, which just goes to `/`). |
| C2 | `/agents/build` | `m15/AgentBuilder.tsx` → `AgentBuildStart` | Start form for the assistant: a specialisation and "What should the agent do?" |
| C3 | `/agents/build/:conversationId` | `m15/AgentBuilder.tsx` (split view: chat · log · profile, `ds/patterns/SplitPanes.tsx`) | The assistant builds the draft, with approval cards (`m15/ApprovalCard.tsx`) and a busy panel (`m15/BusyPanel.tsx`). |
| C4 | `/` (Home) | `screens/home/Home.tsx` → `m15/AssistantPlace.tsx` → `m15/OnboardingWizard.tsx` (BuildChoice `:402-464`, suggestions `:541-578`) | "Build an agent" opens an **empty** builder conversation and skips C2 (`OnboardingWizard.tsx:366`). It also offers "Continue building" and "Build something new" (`AssistantPlace.tsx:166-177`). |
| C5 | `/templates`, `/templates/:id` | `screens/starters/Templates.tsx`, `UseStarter.tsx` | Starter templates. They create agent **drafts** plus a workflow. |
| C6 | `/agents/:id` → **Copy** | `m06/AgentActions.tsx:138-170` | Duplicates an agent. Only shown for **published** agents (`AgentProfile.tsx:486`). |
| C7 | `/agents/new` ✔ | `m06/TryAgent.tsx` | One screen that creates, publishes and asks. **Nothing links to it** (`App.tsx:388` only). |
| — | `/agents/:id` | `m06/AgentProfile.tsx` (tabs, `DraftActions.tsx`, `PublishDialog.tsx`, `editLock.ts`) | Where every creation path lands: edit, save, test, publish. |

### Running an agent

| # | Route / place | Screen (file) | What it runs | After it starts |
|---|---|---|---|---|
| R1 | `/agents/:id` → **Run** | `m06/RunAgent.tsx`, mounted at `AgentProfile.tsx:472-481` | The live version, `test:false` | Stays on the profile and shows a status line with a link (`RunAgent.tsx:126-133`). |
| R2 | `/agents/:id` → **Chat** tab (the default when published, `AgentProfile.tsx:323,494`) | `m06/Chat.tsx` | The live version with a `thread_key` (`:437-447`) | Inline: the run is polled until the answer appears. |
| R3 | `/agents/:id` → **Tests** tab → Test / Run tests | `m06/TestsPanel.tsx:93-103`, `TestRunPanel.tsx` (dialog) | A draft snapshot via `/agents/{id}/test-runs` (`TestRunPanel.tsx:88`) | Status, trace and output inside the dialog. |
| R4 | `/agents/new` | `m06/TryAgent.tsx` | A new trial agent | `navigate('/runs/:id')` (`:200`) |
| R5 | `/runs/:id` | `m09/RunPage.tsx` (+ `RunDetails`, `AgentTrace`, `RunTimeline`, `RunArtifacts`, `CancelRun`, `RunFailureCause`, `runStatus.tsx`) | — | The run view. |
| R6 | `/runs`, profile **Runs** tab | `m09/RunsList.tsx`, `m06/AgentRunsTab.tsx:17` | — | A table of links. |
| R7 | `/runs/pending`, `/runs/pending/:id` | `m09/PendingActions.tsx` | — | Runs waiting for a person. |
| R8 | Profile **Memory** tab | `m06/ThreadsPanel.tsx` | — | Read-only list of conversations. |

---

## 2. Flows as experienced today

### (a) Create an agent

**Path A: "New agent"** (C1)

| Step | What the user does or sees | Ref |
|---|---|---|
| 1 | Clicks "New agent". A dialog opens with one field, **Name**. It is required only implicitly: the button stays disabled, there is no marker, and the limit is 120 characters. | `AgentsList.tsx:183-212` |
| 2 | Clicks "Create draft". The request goes out with no busy label. | `:170-174` |
| 3 | Lands on `/agents/:id` **read-only**: "Nobody is editing… Choose Edit". | `editLock.ts:257-262`, `AgentProfile.tsx:393-400` |
| 4 | Clicks Edit, goes to the AI & Tools tab, picks a model. A no-model warning shows until then. | `AgentProfile.tsx:378-383,431` |
| 5 | Clicks "Save changes". There is no "Saving…" and no success message. | `:444` |
| 6 | Clicks Publish (disabled while there are unsaved changes), possibly through PublishDialog. Nothing confirms success. | `DraftActions.tsx:124`, `PublishDialog.tsx:89` |
| 7 | Only now do Run and Chat work. Before this, Chat says "Publish this agent before chatting with it". | `AgentProfile.tsx:472` |

That is at least 6 clicks across 2 or more tabs. **Publishing is mandatory before the first run.**

**Path B: "Build with the assistant"** (C2 → C3)
1. Fill **Specialisation** (optional) and **"What should the agent do?"** (required; the button stays disabled until it is filled). There is also a build-without-asking switch. Ref: `AgentBuilder.tsx:131-152`.
2. Click "Start building". The label changes to "Starting…", then the split view opens.
3. While the assistant works, the profile pane is inert (`BusyPanel.tsx:49`). Approval cards appear for test, run and publish (`AgentBuilder.tsx:273-275`).
4. When it is done, NextSteps shows **Test / Run / Publish**. All three link to the same `/agents/:id` (`AgentBuilder.tsx:312-338` ✔), and Run is shown even for an unpublished draft.

**Path C: Home "Build an agent"** (C4)
- Lands in an empty builder chat: "Tell the assistant what you want to build" (`AgentBuilder.tsx:286`).
- No specialisation is offered. It is a different flow from Path B under almost the same label.

**Path D: Templates** (C5)
1. Fill the starter form and click "Create" (no busy label, `UseStarter.tsx:105`).
2. A "Made" panel says "Open the agent and publish it" for each agent (`:214-227`). Every draft still has to be published.

**Path E: Copy** (C6)
- Name dialog → new draft → navigates to it.
- Drafts cannot be copied.

**Path F: Try** (C7, orphaned)
1. Fill Name, Provider and Model. "Create and publish" runs three sequential writes behind one label (`TryAgent.tsx:156-206`).
2. Fill "Your question" and click "Ask". The page navigates to `/runs/:id`.

This is the **only** path that publishes for the user and the only one that shows a run immediately.

### (b) First run (R1, the known pain)

| Step | UI | Ref |
|---|---|---|
| 1 | The Run button is disabled until the version's declaration loads (`ready`), with no reason given. | `RunAgent.tsx:113`, `AgentProfile.tsx:478` |
| 2 | A dialog opens: "Run {name}", "Tell the agent what to work on." There is one **Message** textarea, which is optional (empty means no input), or a schema form when the agent declares one. | `RunAgent.tsx:139-158` |
| 3 | The user types "dame noticias" and clicks **Start the run**. `busy=true` disables every control. **The label does not change, there is no spinner, and nothing announces the wait.** The dialog cannot be closed. | `:70,140,153,161-167` |
| 4 | **The UI awaits `client.POST("/v1/runs")` to completion** before doing anything else. That request is forwarded by oaf-api to the orchestrator (`oaf-api/src/oaf_api/m12_outside_doors/forwarded_orchestrator.py:104`). The ~20 s is the time until `startRun` returns, which is server-side and was not measured here. There is **no polling and no streaming** during this wait, and no optimistic run id. | `RunAgent.tsx:73-81` ✔ |
| 5 | The dialog closes and a `<p role="status">` appears at the end of the action row: "The run has started. **Open the run**". | `:100,126-133` ✔ |
| 6 | There is **no navigation**, no progress and no answer on the profile, and the Runs tab is not refreshed. Only `CancelRun` invalidates `["runs"]` (`CancelRun.tsx:48`). | — |
| 7 | The user has to click the link to see anything (flow c). | — |

**Comparison:**
- Try (R4) navigates to the run page.
- Chat (R2) shows the question and a "working" line.
- Run is the only entry point that leaves the user with neither.

### (c) Watching progress and reading the result

**Run page** (`/runs/:id`, `RunPage.tsx`)
- It **polls** `getRun` and the run's events every **1 s** (`api/poll.ts:67` ✔, `RunPage.tsx:157`) until a terminal status.
  - On errors the interval backs off to 30 s, and polling gives up after 120 s (`poll.ts:77,80,368`).
  - An SSE hook `useRunEvents` exists (`api/react.tsx:179`, `api/sse.ts`) but is **unused** ✔ (`RunPage.tsx:8-12`: "the stream is not yet routed").
- Before the first poll answers:
  - The title reads "Run {id}" (a raw id).
  - The timeline says "Waiting for the first events…" (`:175,278`).
  - There is no loading state.
- Updated live: status badge (`:179-191`), details (`:208`), AgentTrace steps (`:263`), usage (`:264`), raw timeline (`:272-342`), files (`:344`), and "Reconnecting…" when polls fail (`:210-214`).
- The answer:
  - It appears in an "Answer" section as `whitespace-pre-wrap` plain text. **Markdown is not rendered.** JSON answers go through `StructuredValue`, and a pull request is shown as a link (`:233-259`).
  - A run that ends with no output gets a "No output" badge. A succeeded run with no answer says "This run ended without an answer." (`:186-190,260`).
  - The answer section is below the details and is not focused or announced.

**Chat** (`Chat.tsx`)
- Send reads "Sending…" during the POST (`:631`). Nothing is added to the history yet.
- After the POST:
  - The user bubble appears, followed by "The agent is working on it…", a status badge (after the first poll, about 1 s) and "Open the run" (`:571-583,127-135`).
  - There is **no token streaming, no typing indicator and no live steps**. Steps arrive with the history after the run ends (`:152-199`).
- The answer appears only after a terminal status plus a wait of up to 30 s for the turn to be written (`turnsWait.ts:24`, `Chat.tsx:481-509`). If that fails, the user sees "Still checking how this turn ended…" (up to 6 re-polls), then "unconfirmed" (`:87,461-479,605-612`).
- There is no auto-scroll to new messages, and Enter inserts a newline (no keyboard shortcut to send).

**Test dialog** (`TestRunPanel.tsx:176-199`)
- Shows status, AgentTrace and output in a `role=status aria-live=polite` container. **This is the best-built progress view in the app.**
- Non-text output is shown as raw JSON in a `<pre>` (`:191-194`).

**Runs list** (`RunsList.tsx`)
- No `refetchInterval`, and `refetchOnWindowFocus:false` (`api/react.tsx:35`), so the list is stale until remount.
- Nothing renders while `isPending` (`:147-154`).

### (d) Failure and cancel

**Failure:**
- `failureOf()` builds `errors.${status_reason ?? limit_hit ?? "run.failed"}` (`runStatus.tsx:47-50` ✔).
- `errors.run.failed`, `errors.box_exited` and `errors.step_failed` **do not exist** ✔. Those keys exist only as event labels under `runs.*`.
- So `ApiErrorMessage` falls back to `ui.unknown_error_key`: **"Something went wrong. Reference: run_…"** (`ds/patterns/ApiErrorMessage.tsx:46-59`).
- Below that, `RunFailureCause` shows a step name plus a **raw log line in monospace** (`RunFailureCause.tsx:22-31`).
- "Explain" is offered for `failed` but not for `timed_out` (`RunPage.tsx:227`).
- There is **no "Run again with the same input"**. The only action is "Ask another question" (key `runs.run.try_again`), which goes to Chat even for runs that did not come from Chat (`RunPage.tsx:102-106,349-354`).

**Cancel:**
- "Cancel run" opens a confirm dialog with "Cancel run" (danger) and "Keep running" (`CancelRun.tsx:59-95`).
- The confirm button has no busy label (`:89`).
- After it succeeds, the dialog closes with **no confirmation**. The badge changes on the next poll and reads **"Skipped" / "Omitido"**, because `runStatus.tsx:28` maps cancelled to skipped.

**Test runs:** no cancel and no link to the run page. Failures show no cause, because `failureOf(run)` is called without events (`TestRunPanel.tsx:153`). Closing the dialog loses the run (`:102`).

**Offline:** there is no detection anywhere. A network loss only surfaces as poll back-off ("Reconnecting…" on RunPage) or as API errors.

---

## 3. State inventory

Legend: ✅ exists · ⚠️ weak · ❌ missing · — not applicable

| Screen / component | Loading | Empty | Submitting | Progress | Success | Error | Partial | Disabled reason | Offline |
|---|---|---|---|---|---|---|---|---|---|
| AgentsList `AgentsList.tsx` | ❌ blank until data (`:121`) | ✅ `:98`; no-match `:116` | — | — | — | ✅ `:114` | — | — | ❌ |
| New-agent dialog | — | — | ⚠️ disabled only, label unchanged (`:212`) | — | ⚠️ navigates only | ✅ `:207` | — | ❌ silent | ❌ |
| AgentBuildStart | ✅ Suspense | — | ✅ "Starting…" `AgentBuilder.tsx:152` | — | ✅ navigates | ✅ `:123` | — | ✅ not-allowed `:158` | ❌ |
| AgentBuilder split | ⚠️ bare "Loading" `:189` | ✅ `:286` | — | ✅ BusyPanel `role=status`; chat "working…/slow" `AssistantChat.tsx:272-279` | ⚠️ NextSteps, no message | ✅ `:261-268` | — | ✅ inert panel explained | ❌ |
| OnboardingWizard | ✅ "Starting…" `:196` | — | ⚠️ cards disable, no text (`:464`) | ✅ counter aria-live `:286` | — | ⚠️ no try/catch, so a network error hangs on "Starting…" (`:145-159`) | — | — | ❌ |
| Templates / UseStarter | ❌ `Templates.tsx:37-41`, `UseStarter.tsx:41-43` | ✅ | ❌ "Create" no busy (`:105`) | — | ✅ `role=status` `:217` | ✅; NoModel links to the wrong place (`:117`, `/settings` instead of `/connections`) | — | ❌ silent | ❌ |
| AgentProfile | ⚠️ bare `<p>` outside `<Page>` (`:233`) | — | ❌ Save has no "Saving…" (`:444`) | — | ❌ no save/publish confirmation | ✅ `:491` | — | ⚠️ Publish hint `:448`; Done disabled with no hint `:419` | ❌ |
| DraftActions / PublishDialog / Copy | — | — | ❌ `DraftActions.tsx:124,172`; `PublishDialog.tsx:89`; `AgentActions.tsx:85-94` | — | ❌ closes silently | ✅ | — | — | ❌ |
| TryAgent | ✅ Suspense | ✅ no providers `:132-147`; no models `:239` | ✅ "Publishing…" `:252`, "Starting the run…" `:274` | ⚠️ three writes behind one label | ✅ navigates | ✅ `:216-217` | — | ❌ silent `:250` | ❌ |
| **RunAgent** | ⚠️ version gate only `:113` | — | ❌ **disabled, no text or spinner, ~20 s** (`:153,164`) | ❌ none | ⚠️ text line plus link, no navigation (`:126-133`) | ✅ in the dialog, then after close (`:134,159`) | — | ❌ | ❌ |
| Chat | ❌ an existing thread flashes "Ask something…" while loading (`:514,566-567`) | ✅ `:567` | ✅ "Sending…" `:631` | ⚠️ text and badge only, no steps or stream (`:127-135`) | ✅ bubble | ✅ `:558,588-612` | ✅ late answer + Reload `:597-604`; "Still checking" | ❌ Send disabled, no reason (`:629`) | ⚠️ re-polls only |
| RunPage | ❌ no loading; "Waiting for the first events…" | ✅ `:278` | — | ✅ 1 s poll | ⚠️ answer as plain text, not announced | ⚠️ generic "Something went wrong" for common causes | ✅ summary-only note `RunDetails.tsx:115` | — | ⚠️ "Reconnecting…" `:210` |
| CancelRun | — | — | ❌ `:89` | — | ❌ no confirmation | ✅ `:78` | ✅ ended while open `:77` | — | — |
| TestRunPanel | ⚠️ no badge before the first poll `:179` | ✅ | ⚠️ disabled only `:132` | ✅ aria-live `:177-183` | ✅ + Save as test | ✅ | — | — | — |
| TestsPanel | ❌ list | ✅ `:115` | ⚠️ `:100` | ✅ spinner badge `:141-146` | ✅ badge | ✅ `:111-113` | ✅ stale-revision badge | — | — |
| RunsList / AgentRunsTab | ❌ `:147-154` | ✅ `:103,148-152` | — | ❌ no auto-refresh | — | ✅ | — | — | ❌ |
| ThreadsPanel | ✅ "Loading…" `:95` | ✅ `:96` | — | — | — | ❌ | — | — | ❌ |

**Root cause in the design system:** `Button` has no `loading`/`busy` prop. Its only disabled styling is `disabled:opacity-60` (`ds/components/button.tsx:10-24` ✔). There is also no shared Skeleton/Loading or InlineStatus pattern in `ds/patterns`.

---

## 4. Feedback gaps and friction

| # | Sev | Where | Problem | Why it hurts |
|---|---|---|---|---|
| F1 | **High** | `RunAgent.tsx:70-100,153-167` | **The 20 s silence.** The dialog awaits the whole `POST /v1/runs`, with controls disabled and no spinner, label or live region. Then it closes and shows one line of text. It does not navigate, poll or show progress. | This is the user's first and most important action. It looks frozen, then like nothing happened. They cannot tell whether the agent ran, or see the answer, without another click. |
| F2 | **High** | `runStatus.tsx:49`, i18n `errors.*` | `run.failed`, `box_exited` and `step_failed` have no error text, so the user reads "Something went wrong. Reference: run_…" plus a raw log line. | The most common failures are unexplained and give no next step. |
| F3 | **High** | `AgentsList.tsx:170-174`, `editLock.ts:257`, `AgentProfile.tsx:472` | A newly created draft opens read-only. Getting to a first run takes Edit → model → Save → Publish. | Several steps and concepts (lock, draft, publish, version) stand before the first value. |
| F4 | **High** | `App.tsx:388` | TryAgent, the only one-screen create→publish→ask path, has no entry point. | The fastest path to a first result is hidden. |
| F5 | **High** | `OnboardingWizard.tsx:366` vs `AgentBuilder.tsx:70-152` | "Build an agent" on Home and "Build with the assistant" on `/agents` lead to different flows. | The same intent behaves inconsistently, and specialisation is lost on one path. |
| F6 | **High** | `AgentBuilder.tsx:312-338` | NextSteps Test/Run/Publish all go to the same URL, and Run is offered for drafts that cannot run. | The labels promise actions they do not perform, so the user lands somewhere and has to look around. |
| F7 | **High** | `RunPage.tsx:102-106,349-354` | There is no "Run again" with the same input after a failure, and "Ask another question" sends the user to Chat. | Recovering from a failure means retyping the input in another surface. |
| F8 | Med | `Chat.tsx:127-135,481-509` | No streaming and no live steps. The answer arrives after the terminal status plus up to 30 s of turn wait. | Long runs feel frozen. |
| F9 | Med | `Chat.tsx:514,566` | An existing conversation flashes the empty prompt while it loads. | The user thinks their history is lost. |
| F10 | Med | `RunsList.tsx:87-99`, `api/react.tsx:35` | The Runs list and tab never refresh, and a run started from the profile does not appear. | The user cannot find the run they just started. |
| F11 | Med | `runStatus.tsx:28` | A cancelled run shows as "Skipped / Omitido". | Wrong word, which erodes trust. |
| F12 | Med | `CancelRun.tsx:49,89` | Cancel has no busy state and no confirmation; the badge only changes on the next poll. | The user is unsure whether the cancel worked. |
| F13 | Med | `TestRunPanel.tsx:102,137,153` | The Test dialog has no cancel and no link to the run, and loses the run on close. Failures show no cause. | Testing is a dead end once the dialog is closed. |
| F14 | Med | `AgentProfile.tsx:444`, `DraftActions.tsx:124`, `PublishDialog.tsx:89`, `UseStarter.tsx:105`, `AgentActions.tsx:85-94` | Save, Publish, Create and Copy have no busy or success feedback. | There is no confirmation for state-changing actions. |
| F15 | Med | `OnboardingWizard.tsx:145-159` | A network throw is unhandled and leaves "Starting…" forever. | The user is stuck with no recovery. |
| F16 | Med | `UseStarter.tsx:117` | The NoModel link goes to `/settings`, but providers live in `/connections`. | Wrong destination. |
| F17 | Med | `AgentProfile.tsx:486` | Copy is only offered for published agents. | A draft cannot be duplicated. |
| F18 | Med | `AssistantPlace.tsx:180` | Discard ends a build conversation without confirmation. | Work is lost. |
| F19 | Low | `RunPage.tsx:233-259` | The answer is plain pre-wrap text with no markdown, and it sits below the details. | The result, which is what the user came for, is not the focal point. |
| F20 | Low | `RunPage.tsx:175`, `runs.run.title` | The run title is "Run {id}". | The page has no human context, such as the agent name or the input. |
| F21 | Low | `RunPage.tsx:227` | "Explain" is not offered for `timed_out`. | A timed-out run gets no explanation. |
| F22 | Low | `RunPage.tsx:292,303` | Unknown event types and tool ids are shown raw. | Technical noise. |
| F23 | Low | `TryAgent.tsx:219` | Enter does nothing on the first form (the button is not a submit). | Keyboard friction. |
| F24 | Low | `AgentsList.tsx:121`, `Templates.tsx:37` | The page is blank while loading. | Feels broken on slow links. |

---

## 5. Copy and terminology

There are 2,483 keys in both en and es; no key is missing in es.

**One concept, several names**

| Concept | Words the user sees (key → en / es) |
|---|---|
| Execute an agent | Run (`agents.profile.run` "Run"/"Ejecutar"), Try (`agents.try.title` "Try an agent"/"Prueba un agente"), Chat (`agents.page.chat`), Test (`agents.tests.test` "Test"/"Probar"), Ask (`agents.try.ask`), "Run tests" (`agents.tests.run_tests`), and `agents.tests.run` "Run", which runs the **draft**. |
| Create an agent | "New agent", "Create draft", "Build with the assistant", "Build an agent", "Start building", "The agent builder", "Create and publish". In es: "Crear con el asistente", "Crear un agente", "El creador de agentes", "Construir un agente", "Seguir construyendo"; the role is "rol de creador" vs "acceso de constructor". |
| A conversation | Chat, "New chat", "New conversation" (`agents.chat.unsaved`), "Conversations" (`agents.threads.title`), `?thread=` in the URL. In es, `new_chat` and `unsaved` are both "Nueva conversación". |
| Nothing came back | "No output" (`runs.run.empty_output`), "This run ended without an answer." (`runs.run.no_answer`), "This run kept no output." (`agents.tests.no_output`). |
| Templates | "Ready-made workflows…" (`starters.intro`) vs "Templates package agents and workflows to install again." (`pages.templates.body`) |

**Collisions in es:** "Prueba" means both Try (`agents.try.title`) and Test (100 values contain "prueba"), and the trial agent is named "Agente de prueba". "Probar" is used for Test, "Probar la clave" and more.

**Jargon the user sees**

| Key | Text |
|---|---|
| `runs.cancel.body` | "…its **sealed box** is removed" / "entorno aislado" |
| `runs.event.engine_started`, `runs.trace.engine_no_steps` | "The **engine** started", "This engine reports neither model nor tool calls…" |
| `runs.event.llm_call_started` | "A **model call** started" |
| `runs.run.waiting_for_events` | "Waiting for the first **events**…" |
| `runs.details.attempt` | "Attempt" |
| `agents.chat.still_checking`, `.unconfirmed`, `.not_added` | "…how this **turn** ended…" (es "turno") |
| `agents.profile.run_no_input` | "Empty, the agent runs with no input." (awkward) |
| `agents.profile.unpublished_changes` | "Published, with unpublished changes" |
| `agents.profile.viewing`, `you_are_editing` | Lock semantics ("Others see it read-only until you choose Done") |
| `assistant.agent_builder.specialisation` | "Specialisation" (unexplained; British spelling) |
| `agents.try.body` | "publish a one-question agent" |
| `runs.run.try_again` | Key says "try again"; the text is "Ask another question", which is not a retry. |
| `ui.unknown_error_key` | "Something went wrong. Reference: …" (generic fallback) |

**Status vocabulary**
- Run statuses (`queued`, `starting`, `running`, `waiting`, `succeeded`, `failed`, `cancelled`, `timed_out`) are folded into node states (`runStatus.tsx:22-29`):
  - `queued` and `starting` → "Waiting" / "En espera"
  - `cancelled` → "Skipped" / "Omitido" ✗
  - `timed_out` → "Failed" / "Con error"
- `waiting_for_person` is "Waiting for a person", and the conversation badge says "Waiting for a message".

**Voice:** `pages.agents.body` uses the first person ("I'll build it"); everything else is third person.

**Wrong context:** the agent TestDialog reuses `workflows.test_run.open` (`DraftActions.tsx:179`).

---

## 6. Design system audit

### 6.1 How it is wired
- **Tailwind 4** via `@tailwindcss/vite` (`vite.config.ts:6,19`). There is **no `tailwind.config`**. The theme lives in `index.css` as `@theme inline` (`index.css:10-58`).
- **Tailwind's palette is turned off** (`--color-*: initial`, `index.css:11`). Only the token colours exist as classes (`bg-surface`, `text-fg-muted`, `border-status-running`, …).
- **Lint:** `eslint-rules/oaf.js` enforces `oaf/no-raw-colours`, `oaf/no-literal-strings` and `oaf/no-raw-fetch` as errors (`eslint.config.js:23-25`).
- **Contrast:** `ds/contrast.ts` lists the WCAG pairs in both themes: text 4.5:1 (`TEXT_PAIRS`) and non-text 3:1 (`NON_TEXT_PAIRS`, including the six node states on page, surface, canvas and their own fill). It runs as `pnpm check:contrast` and a unit test.
- **Dark mode:** the `.dark` class on `<html>` overrides the `--oaf-*` variables (`tokens.css:67-115`).
  - `@custom-variant dark (&:where(.dark, .dark *))` (`index.css:6`).
  - Theme choice is `light | dark | system` (`ds/theme.tsx:11-50`), following `prefers-color-scheme`.
  - Reduced motion is a global override (`index.css:82-91`).

### 6.2 Tokens (`ds/tokens.css`, mapped in `index.css`)

| Token (`--oaf-*`) | Light | Dark | Tailwind name | Purpose |
|---|---|---|---|---|
| page | #f8fafc | #0b1120 | `page` | App background |
| surface | #ffffff | #111827 | `surface` | Cards, dialogs |
| surface-muted | #f1f5f9 | #1e293b | `surface-muted` | Hover, secondary fill |
| canvas | #f1f5f9 | #0f172a | `canvas` | Workflow canvas ground |
| fg | #0f172a | #f1f5f9 | `fg` | Body text |
| fg-muted | #475569 | #a3b1c6 | `fg-muted` | Secondary text |
| border | #e2e8f0 | #1e293b | `border` | Decorative dividers (not 3:1) |
| border-strong | #64748b | #7c8aa0 | `border-strong` | Control outlines (≥3:1) |
| accent | #4338ca | #818cf8 | `accent` | Primary action, links |
| accent-hover | #3730a3 | #a5b4fc | `accent-hover` | Hover |
| accent-fg | #ffffff | #0b1120 | `accent-fg` | Text on accent |
| accent-subtle | #eef2ff | #1e1b4b | `accent-subtle` | Selected or tinted fill |
| danger | #b91c1c | #f87171 | `danger` | Destructive action, error text |
| danger-hover | #991b1b | #fca5a5 | `danger-hover` | Hover |
| danger-fg | #ffffff | #0b1120 | `danger-fg` | Text on danger |
| focus | #4338ca | #a5b4fc | `focus` | Focus ring (`index.css:76-79`, 2px plus 2px offset) |
| overlay | rgb(15 23 42/.45) | rgb(2 6 23/.7) | `overlay` | Dialog scrim |
| status-waiting / -bg / -fg | #64748b / #f1f5f9 / #334155 | #94a3b8 / #1e293b / #cbd5e1 | `status-waiting*` | Run/node state: line, fill, text |
| status-running / -bg / -fg | #c2410c / #fff7ed / #9a3412 | #fb923c / #2a1606 / #fdba74 | `status-running*` | 〃 |
| status-done / -bg / -fg | #15803d / #f0fdf4 / #166534 | #4ade80 / #052e16 / #86efac | `status-done*` | 〃 |
| status-failed / -bg / -fg | #b91c1c / #fef2f2 / #991b1b | #f87171 / #2c0b0b / #fca5a5 | `status-failed*` | 〃 |
| status-skipped / -bg / -fg | #71717a / #fafafa / #52525b | #8b8b94 / #111827 / #a1a1aa | `status-skipped*` | 〃 |
| status-waiting_for_person / -bg / -fg | #1d4ed8 / #eff6ff / #1e40af | #60a5fa / #0c1a33 / #93c5fd | `status-waiting_for_person*` | 〃 |
| qr-light / qr-dark | #ffffff / #000000 | same | `qr-*` | QR codes (theme-invariant) |
| radius-sm / md / lg | 0.25 / 0.5 / 0.75 rem | — | `rounded-sm/md/lg` | Corners |
| font-sans / font-mono | system stacks | — | `font-sans/mono` | Type families |
| shadow-sm | 0 1px 2px rgb(15 23 42/.06) | rgb(0 0 0/.4) | `shadow-sm` | Subtle lift |
| shadow-md | 0 4px 12px rgb(15 23 42/.12) | rgb(0 0 0/.5) | `shadow-md` | Popovers, menus, toasts |
| duration-fast | 120ms | — | **not mapped** | Unused |
| duration-normal | 200ms | — | `--default-transition-duration` | Default transition |
| ease-out | cubic-bezier(.2,0,0,1) | — | `--default-transition-timing-function` | Default easing |

`index.css` adds one utility, `grid-cols-details` (`index.css:63-66`), and base styles for html/body and `:focus-visible`.

**Missing token families** (ADR 0007 point 2 names "spacing, type scale" as tokens):
- spacing
- font size / line height
- font weight
- z-index
- semantic success / warning / info (only `status-*` and `danger` exist)
- a durations scale beyond two values
- breakpoints and container widths
- icon sizes
- control heights (hard-coded `h-8/9/10` in `button.tsx:20`)

All of these fall back to **Tailwind defaults**.

### 6.3 Hard-coded values (src/ds + m06/m09/m15, tests excluded)

| Category | Count | Detail |
|---|---|---|
| Hex / rgb / hsl outside tokens.css | **0** | Enforced by the lint rule. |
| Raw palette classes (`bg-red-500`, `bg-white`, …) | **0** | The palette is off. |
| Arbitrary colour/size values | **1 font size, 1 z, 1 px height** | `text-[11px]` `ds/canvas/Canvas.tsx:109`; `z-[60]` `ds/components/toast.tsx:45`; `h-[480px]` `m09/RunCanvas.tsx:112` |
| Arbitrary widths/heights | 6 | `max-w-[85%]` ×7 (chat bubbles: `m06/Chat.tsx:267-268`, `m15/AssistantChat.tsx:458,466,467`, `m15/OnboardingWizard.tsx:298-299`); `max-h-[90vh]`, `w-[calc(100%-2rem)]` (`dialog.tsx:21`); `h-[70dvh]`, `xl:h-[calc(100dvh-11rem)]` (`SplitPanes.tsx:30`) |
| Arbitrary grid templates | 8 | `AgentProfile.tsx:360`, `UsageTotals.tsx:117`, `WorkflowRunView.tsx:138`, `StructuredValue.tsx:73`, `SplitPanes.tsx:87`, `SchemaFieldsEditor.tsx:235`, `CanvasOutline.tsx:354,415` |
| Inline style | 3 | `Canvas.tsx:100,110` (`top`); `Canvas.tsx:156` computes `minHeight` from magic numbers 96 / 22 / 24 px. |
| Raw CSS px / ms in `ds/canvas/canvas.css` | ~6 | 12px handles, 2px borders, `padding: 2px 6px`, `animation 400ms ease-out` (`:56-93`): the duration and easing are not tokens. |
| Font sizes (Tailwind scale, untokenised) | 468 | `text-sm` 324, `text-xs` 92, `text-base` 40, `text-lg` 10, `text-2xl` 2 (`Page.tsx:44`, `OnboardingWizard.tsx:455`) |
| Font weights | 134 | `font-medium` 68, `font-semibold` 66 |
| Spacing (Tailwind scale) | ~600+ | Top: `gap-2` 151, `gap-3` 77, `gap-1` 62, `p-4` 45, `gap-1.5` 31, `p-3` 29, `gap-4` 28, `px-3` 22… 0.5 / 1.5 steps are common. |
| Radii | 132 | `rounded-lg` 62, `rounded-md` 54, `rounded-full` 8, `rounded-sm` 7, bare `rounded` 1 (not one of the three tokens) |
| Shadows | 9 | `shadow-md` 8, `shadow-sm` 1 (tokenised) |
| z-index | 7 | `z-50` ×6 (popover, menu, dialog overlay and content, select, tooltip), `z-[60]` toast. No scale. |
| Durations | 3 + 1 | `duration-300` ×3 (`SplitPanes.tsx:117-123`), bypassing `--oaf-duration-*`; `400ms` in canvas.css |
| Animations | 4 | `animate-spin` ×3 (`StatusBadge.tsx:45`, `TestsPanel.tsx:143`, `BusyPanel.tsx:55`), `animate-pulse` (`Canvas.tsx:131`). All are `motion-safe`. |
| Opacity | 8 | `opacity-60` ×7 (including the disabled button), `opacity-50` ×1 |

**Verdict:** colour is well governed. Spacing, type, z-index and motion are not tokenised, so an LLM-driven redesign has no vocabulary for them.

### 6.4 Existing token documentation and gaps for LLM consumption

| Source | What it gives | Gap |
|---|---|---|
| `tokens.css` comments | A short purpose for each group (`border` vs `border-strong`, status line/fill/text) | No per-token "use for / never for", no pairing rules, no examples. |
| ADR 0007 (`OpenAgenticFramework/docs/architecture/adr/0007-ui-component-base.md`) | Stack and principles: tokens only, themes, motion, i18n, a11y checks | Decision record only. It promises spacing and type tokens that do not exist. |
| `docs/development.md:48,107` | "Tokens only, never raw colours; state never colour alone" and `pnpm check:contrast` | One line. |
| `ds/contrast.ts` | A machine-readable list of the allowed fg/bg pairs | The best LLM-usable artefact today, but it only covers contrast. |
| `ds-gallery.html` → `src/dev/gallery-main.tsx` | A visual harness for components and screens | Visual only; nothing textual to retrieve. |
| `ds/components/*`, `ds/patterns/*` | Code | No props/variants/states docs and no do/don't. No catalogue of which pattern to use for loading, empty, error or busy states. |

**Missing for LLMs:**
- A single `TOKENS.md` (or JSON) with name, value in each theme, role, allowed pairings and Tailwind class.
- Component docs with variants, states and a11y contract.
- Semantic state patterns (busy, progress, success, offline).
- Spacing, type, elevation and z-index scales.
- A "which component for which situation" map.

---

## 7. Accessibility issues in these flows

| # | Issue | Ref | WCAG |
|---|---|---|---|
| A1 | No focus management on route change. `<main tabIndex=-1>` exists, but nothing focuses it after navigation (create, Copy, Try → run page). There is a skip link only. | `shell/AppShell.tsx:125,146`, `shell/router.tsx` | 2.4.3, 4.1.3 |
| A2 | The RunAgent ~20 s wait has no live announcement. The success `role=status` is **mounted with its text already in it**, so screen readers may not announce it, and focus is not moved to the new link. | `RunAgent.tsx:127` | 4.1.3 |
| A3 | The Chat history `<ol>` and the assistant chat are not live regions, so answers are not announced. The in-flight `role=status` is also mounted pre-filled. Turn-end, unconfirmed and late lines have no role. | `Chat.tsx:128,589-612`; `AssistantChat.tsx:258,272` | 4.1.3 |
| A4 | RunPage: neither the status badge nor the Answer section is live. Only "Reconnecting…" and `role=alert` failures are announced. | `RunPage.tsx:179,211,233` | 4.1.3 |
| A5 | The builder log is not live. Busy label swaps ("Starting…", "Publishing…") are not announced. | `BuilderLog.tsx:205` | 4.1.3 |
| A6 | Disabled buttons give no reason: no `aria-describedby` or visible hint (Create, Start, Publish, Send, Run before `ready`). | `AgentsList.tsx:212`, `TryAgent.tsx:250`, `UseStarter.tsx:105`, `Chat.tsx:629`, `RunAgent.tsx:113` | 3.3.2 |
| A7 | Required fields are not marked (`required` / `aria-required` missing); only PublishDialog has it. | `AgentsList.tsx:205-212`, `AgentBuilder.tsx:148`, `PublishDialog.tsx:267` | 3.3.2 |
| A8 | Ambiguous links: several "Open the agent" links in the starter Made panel, and three NextSteps links to one URL. | `UseStarter.tsx:223`, `AgentBuilder.tsx:312-338` | 2.4.4 |
| A9 | Two `<h1>`s in the builder: the nested AgentProfile renders its own `<Page>`. | `AgentBuilder.tsx:183`, `AgentProfile.tsx:342` | 1.3.1 |
| A10 | Copy dialog: the name field has no `autoFocus` (NewAgent does). | `AgentActions.tsx:167` vs `AgentsList.tsx:205` | 2.4.3 |
| A11 | Keyboard: TryAgent's first form ignores Enter, and Chat has no Ctrl/⌘+Enter to send. | `TryAgent.tsx:219`, `Chat.tsx:627` | 2.1.1 (usability) |
| A12 | `disabled:opacity-60` lowers the contrast of disabled labels. This is exempt in WCAG, but there is no token for the disabled state, and it is the only busy signal (see F1). | `button.tsx:10` | — |

**Done well:**
- The contrast pairs are script-checked in both themes (`ds/contrast.ts`).
- Focus ring token with 2px offset.
- `prefers-reduced-motion` respected globally, and spinners are `motion-safe`.
- Status is never colour alone (StatusBadge icon plus label).
- `TestRunPanel` uses `role=status aria-live=polite` (`:177`).
- `BusyPanel` uses `inert` with `role=status`.
- Radix dialogs trap and return focus.
- Every string is translated (en and es complete), and labels go through `Field`.

---

## 8. Top 10 recommendations (by impact)

| # | Recommendation | Fixes |
|---|---|---|
| 1 | **Make "Run" navigate immediately to a live run view.** Show the run view (or an inline run panel/drawer) as soon as the request is accepted, with an optimistic "Starting…" state. If the server cannot return the id quickly, ask oaf-api to make `startRun` return once the run is queued, then **measure** where the ~20 s goes (oaf-api → orchestrator). | F1, F10, A2 |
| 2 | **Stream instead of polling.** Route SSE (`useRunEvents`, already built in `api/react.tsx:179`) for the run page and Chat. Show live steps and incremental answer text, and make the Answer the focal, announced element with markdown rendered. | F8, F19, A3, A4 |
| 3 | **One run surface.** Merge Run, Try and Chat into a single "Ask / Run" composer on the agent page that streams the answer in place, and keep Test as the draft-only sandbox. Rename the keys so "Run" never means the draft. | F1, F6, §5 |
| 4 | **Collapse creation to one flow that ends in a first run.** One "New agent" entry: describe it (assistant) or start blank. Land in edit mode with the lock already held, default a model, and offer "Try it now" on the draft (test run) before publishing. Publish becomes a later, explicit step. Remove or merge the orphaned TryAgent and the duplicate Home path. | F3, F4, F5, F6, F17 |
| 5 | **Add DS state primitives.** `Button` `loading` (spinner plus label swap plus `aria-busy`), `InlineStatus` (an announced live region kept mounted, with text swapped in), `Skeleton`, `Toast` for success, and `DisabledReason`. Then apply them to every row marked ❌ in §3. | F14, F24, A5, A6 |
| 6 | **Human failure messages and a real retry.** Add `errors.run.failed`, `errors.box_exited`, `errors.step_failed` and the `limit_hit` codes in en and es, each with a next step. Hide raw logs behind "Details". Add "Run again with the same input" and "Explain" for `timed_out`. | F2, F7, F21 |
| 7 | **Fix the status vocabulary.** A separate run-status label set: Queued, Starting, Running, Needs you, Done, Failed, **Cancelled**, Timed out. Confirm cancel with an immediate optimistic state and a toast. | F11, F12, §5 |
| 8 | **A terminology pass (en and es), with a glossary.** Settle on agent, run, test, conversation, draft and published. Remove sealed box, engine, events, turn, attempt and lock talk from primary UI. Resolve the es "prueba" collision. Use one verb for create (Crear) and one for the builder. | §5 |
| 9 | **Complete and document the tokens for LLMs.** Add spacing, type scale, weight, z-index (`--oaf-z-*`), durations, control heights, and semantic success/warning/info. Map them all in `@theme`. Write `docs/design-system/TOKENS.md` plus a JSON, and component state contracts. Extend the lint rule to arbitrary values (`[..px]`, `z-[..]`, `duration-*`). | §6 |
| 10 | **Focus and announcement contract.** On route change, focus `<main>`/h1 and announce the title. After async success, move focus to the result. Make chat and answer regions live. Mark required fields. One `<h1>` per view. Use Ctrl/⌘+Enter to send. | A1, A3, A7, A9, A11 |
