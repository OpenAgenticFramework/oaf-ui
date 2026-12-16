# 02 — Runs API: start latency, lifecycle, progress channels, agent creation

Read-only investigation, 2026-12-12. No live instance was called; no files were changed except this report.

**Key structural fact.** oaf-api does **not** execute `POST /v1/runs`. The gateway forwards every
`/v1/runs…` path to the separate service **oaf-orchestrator**
(`oaf-api/src/oaf_api/m12_outside_doors/forwarded_orchestrator.py:101-111`, wired at
`oaf-api/src/oaf_api/app.py:1498-1507`). oaf-api only *declares* the operations for the OpenAPI
document; its handlers raise 503 and are never served (`forwarded_orchestrator.py:349-350`).
**The oaf-orchestrator source is not in this workspace** (only its image, `OpenAgenticFramework/compose.yaml:688-835`).
Everything below about what the orchestrator does is therefore taken from the **contract**
`OpenAgenticFramework/docs/architecture/contracts/M09-orchestrator.md` (cited as `M09:<line>`),
the kernel models (`oaf-kernel/src/oaf_kernel/contracts/m09_orchestrator.py`), and oaf-api's M06
code that the orchestrator calls. Legend used below: **[code]** = proven by code in this workspace,
**[contract]** = stated by the contract (the implementation is not visible), **[hyp]** = hypothesis.

---

## 1. Starting a run: request, handler chain, synchronous work, ~20 s

### 1.1 What the UI sends [code]

All three screens send the same request through the generated `openapi-fetch` client (`oaf-ui/src/api/client.ts:15-17`).

| Screen | Call site | Method / path | Headers | Body |
|---|---|---|---|---|
| RunAgent (profile "Run") | `oaf-ui/src/screens/m06/RunAgent.tsx:73-81` | `POST /v1/runs` | `Idempotency-Key: <uuid>` (kept across retries of same input, `:64-69`) | `{definition:{kind:"agent",id,version}, input?:{message:"dame noticias"}, test:false}`. `input` is omitted when the message is empty (`:78`, `:99`). |
| TryAgent | `oaf-ui/src/screens/m06/TryAgent.tsx:189-200` | `POST /v1/runs` | `Idempotency-Key` | `{definition:{kind:"agent",id,version}, input:{message}, test:false}` |
| Chat | `oaf-ui/src/screens/m06/Chat.tsx:437-446` | `POST /v1/runs` | `Idempotency-Key` (per thread+question) | the same, plus `thread_key: <uuid>` |

`awaited` and `parent_run_id` are deliberately left out (`oaf-ui/src/api/runs.ts:25-34`); the
orchestrator returns 400 if a top-level run sends `awaited`.

What happens after the response:

* **RunAgent.** The dialog stays open with `busy` set until the POST resolves (`RunAgent.tsx:70-94`, `:140`).
  It then closes and shows only "The run has started. Open the run" with a link (`:126-133`).
  **Nothing is polled; no status or output is shown.** This is the exact text the user reported.
* **TryAgent.** Navigates to `/runs/{id}` (`TryAgent.tsx:200`), and the run page polls from there.
* **Chat.** Renders an in-flight line and polls the run (`Chat.tsx:104-136`, `usePolledRun`), then
  re-reads the thread (`turnsWait.ts`).

### 1.2 Handler chain up to the response

| # | Where | What happens | Evidence |
|---|---|---|---|
| 1 | Browser → `api` :8000 | Session transport adds the bearer. On an expired token it refreshes first, which is one extra round trip. | `oaf-ui/src/api/client.ts:4-7` |
| 2 | oaf-api `ApiGateway.forward.endpoint` | Rejects `..` segments and runs the auth-origin check. `self._resolve` resolves the credential (M01, DB) and `self._limit` applies the tenant rate limit (DB/limiter). The `before` hook (`signed_in_forward`) swaps the bearer for the service token plus `On-Behalf-Of`. | [code] `oaf-api/src/oaf_api/m12_outside_doors/gateway.py:368-389`, `:460-480` |
| 3 | `ApiGateway._proxy` | Reads the body (≤1 MiB) and sends it to `OAF_ORCHESTRATOR_URL` with `httpx` and `stream=True`. Timeout is **30 s read, 5 s connect** (`FORWARD_TIMEOUT`); an `httpx.HTTPError` becomes 503 `platform.unavailable`. The answer is streamed back unbuffered. | [code] `gateway.py:88`, `:563-619`, `:717-719` |
| 4 | oaf-orchestrator `startRun` | Steps 1–7 below. Declared response is **202 `Run`** (`forwarded_orchestrator.py:520`; `M09:1276`). | [contract] |

oaf-orchestrator `startRun`: the order the contract states (`M09:869-891`). Steps 2–7 run in one DB transaction.

| Step | Work | Synchronous calls to other services | Applies to |
|---|---|---|---|
| 1 | Validate input (against the version's `input_schema`, `M09:807-812`), `thread_key` pattern, `Idempotency-Key` format; allocate id | – | all |
| (pre) | `M01.authorize`; resolve the definition with `M06.get_frozen` / `current_published` (version resolved at queue time when omitted, `M09:106-108`); `M01.record_run_scope` (providers of model and fallbacks, `M09:26`); release generation (`M09:3121-3131`); `M14.verify_for_run` (phase 5, `M09:54`) | HTTP to **api-internal** (M06 `internal.py:80`, `:108`), M01 | all |
| 2 | **Claim the idempotency key.** The insert **waits on a concurrent transaction holding the same key**. A replay returns the existing run (202). | – | all |
| 3 | Memory check on the frozen agent (`agent.memory_off`) | (frozen agent already read) | `thread_key` |
| 4 | `M06.open_thread` (find or create) | HTTP to api-internal (`m06_agents/internal.py:143`, `threads.py:158-204`) | `thread_key` |
| 5 | `SELECT … FOR UPDATE` on `run_threads`; `thread.busy` if a run on the thread is not terminal | – | `thread_key` |
| 6 | **Flush every pending `append_turns`** of earlier runs on the thread, then `M06.load_conversation` (≤50 turns / 64 KiB) | HTTP to api-internal; `append_turns` takes `FOR UPDATE` on the thread (`threads.py:30`, `:295`) | `thread_key` |
| 7 | Insert run as `queued` with turns and run scope; commit; job enqueued (`oaf.enqueue_job`, `M09:27`) | – | all |

What the contract says is **not** on the start path:

* **No model, provider-key or credential check.** The broker fetches the key on each LLM request (`M09:50`).
  M06 `get_frozen` does no model, tool, provider or knowledge resolution; all of that was pinned at
  publish (`oaf-api/src/oaf_api/m06_agents/service.py:3186-3231`) [code].
* **No box/container start.** `M10.start_box` happens when a worker **claims** the run (`M09:46`, `:965-970`).
* **No run-cap refusal.** The cap is applied at claim time; over the cap a run just stays `queued` (`M09:28`, `:798`).
* **No wait for a first turn or LLM call.** The contract gives startRun no latency bound or timeout.

### 1.3 Why ~20 s? Proven vs hypothesis

**Proven [code]:** the 20 s is spent inside the `POST /v1/runs` round trip. RunAgent renders nothing
new until `client.POST` settles (`RunAgent.tsx:72-94`), and it then shows only the "started" line by
design (`:126-133`). The gateway adds only an auth resolve and a rate-limit check before the upstream
call (`gateway.py:368-389`). It would cut a call at 30 s, so a 20 s call completes.

**Not explained by the contract:** startRun is designed as one short transaction plus a few
internal HTTP calls. Nothing on the start path should take seconds.

Ranked hypotheses [hyp], none verifiable without the orchestrator source or instance logs:

| # | Hypothesis | Why plausible | How to confirm (read-only on the instance) |
|---|---|---|---|
| H1 | **The orchestrator implementation does more synchronously than the contract says.** Examples: it waits for a claim or first event, or starts the box inline. | 20 s is about the cold-start time of a box container plus engine boot. The contract puts box start at claim, but the image is opaque here. | In the network tab, check the returned `Run.status`. If it is `starting`/`running` rather than `queued`, the POST waited for the claim. Also compare the `run.run.queued` and `run.run.started` event times with the request's start and end times. |
| H2 | **A slow internal call on the start path**: `get_frozen` / `current_published` / `record_run_scope` / M14 to api-internal, or a DNS/connection stall to a service. | Each is a cross-service HTTP hop with its own auth. A 5 s connect timeout plus a retry pattern would produce a fixed multi-second delay. | Look up the request id (`X-Request-Id`) in `vm.sh logs orchestrator` and `vm.sh logs api-internal`, and read the per-call durations. |
| H3 | **Lock wait on the idempotency key** (step 2): a second POST with the same key waits for the first transaction (`M09:872-877`). | It is only possible when a first request is still in flight. The UI disables the button while busy, so it is unlikely from a single click. | Check whether two `POST /v1/runs` calls carry the same key. |
| H4 | **Chat only: flushing pending `append_turns`** of earlier runs before the new run starts (`M09:886-888`, `:907-910`). Each flush is an HTTP call that takes a row lock. | It hits Chat but not RunAgent. The report's RunAgent case has no `thread_key` (`RunAgent.tsx:75-80`). | Compare start latency with and without `thread_key`. |
| H5 | **Token refresh or step-up in the UI transport** before the POST. | This happens only after the access token has expired. | Look for a `/v1/auth/refresh` call just before the POST in the network tab. |

H1 or H2 is most likely. The fastest discriminator is the `status` in the POST response together with the orchestrator log timing for that request id.

**Separate from the POST latency:** the time from start to first visible progress is also long by design.
`orchestrator-worker` has `replicas: 2` and **each worker drives one run to its end**, so an install
runs at most 2 runs at once. A third run stays `queued` with no message (`compose.yaml:739-756`, `:804`).
Each run is a fresh container start, though images are pre-pulled (`compose.yaml:962`, `:974`).

Minor discrepancy: the published document and the contract say **202**, but the e2e tests assert
**201** for diagnostic and topology starts (`OpenAgenticFramework/e2e/diagnostic/test_diagnostic.py:265`,
`e2e/topology/test_topology.py:129`). The repo-slice e2e accepts 200, 201 or 202 (`e2e/repo_slice/test_repo_slice.py:212`).
The client should treat any 2xx as "created".

---

## 2. Run lifecycle

### 2.1 Statuses and transitions

| Status | Set by | Event | Notes |
|---|---|---|---|
| `queued` | orchestrator API in `startRun` (`M09:222`) | `run.run.queued` | Waits for a free worker; no claim deadline (`M09:28`) |
| `starting` | **orchestrator-worker** `oaf.claim_run()`: lease, run credential, revoke old credentials (`M09:956-962`) | `run.run.starting {attempt, fencing}` (`M09:1353`) | Round-robin across tenants within the cap (default 10, `M09:798`) |
| `running` | worker, after runner `report_box_state(started)` (`M09:305`) | `run.run.started {box_id}` (`M09:1354`) | Box is started by `M10.start_box` at claim (`M09:965-970`) |
| `waiting` | worker / M9 on approval, form, timer, child, event or input (`M09:1010-1013`) | `run.run.waiting` / `run.run.resumed` | Box released if the engine can resume |
| `succeeded` / `failed` | **M9** decides from the box's `run.engine.finished` / `run.engine.failed` (`M09:1393-1395`) | `run.run.succeeded` / `run.run.failed` | Thread turns are appended **after** `succeeded`, which is why the UI has `turnsWait` |
| `cancelled` | `cancelRun`, applied by the lease-holding worker (`M09:250-251`, `:1019-1021`) | `run.run.cancelled` | Cancels awaited children and destroys the box |
| `timed_out` | worker on `max_run_time`. Wall clock from `started_at` including time spent waiting; default 3,600 s, maximum 7 days (`M09:794-795`) | `run.run.timed_out`, `run.limit.reached` | Other limits: `max_steps`, `max_spend`, `parent_limit` (`M09:1362`) |

Timers and sweepers:

* Lease is 30 s, renewed every 10 s (`M09:791-792`).
* A lapsed lease lets another worker claim the run, guarded by fencing.
* A lost box is retried up to `max_attempts` (3 in general, **1 for slice agent runs**, `M09:819`), then the run fails with `box_lost`.
* Run end order: terminal state and event, then `stop_box`, then revoke credentials. With no worker, M10's sweeper removes the box (`M09:1014-1021`).

The UI mirrors terminality in `oaf-ui/src/api/runs.ts:45-54`.

### 2.2 Fields that describe progress

| Model | Fields | Progress-relevant gaps |
|---|---|---|
| `Run` (kernel `m09_orchestrator.py:875-903`; UI `schema.d.ts`) | id, kind, definition, **status, status_reason, failed_step, limit_hit**, parent_run_id, root_run_id, awaited, trigger, started_by, test, summary_only, long_lived, untrusted_input_seen, input, **output**, data_kept, started_at, ended_at, thread_id | **No step count, turn count, token, cost or "current activity" field.** |
| `RunSummary` (`:919-931`) | id, kind, definition, status, trigger_id, parent_run_id, test, started_at, ended_at | No output preview or error code |
| `Step` (`M09:130-146`) | id, seq, node_id, parent_step_id, item_index, attempt, status, node_finished, port, outputs, skip_reason, started_at, ended_at | The tokens, retries and error columns are stored but not exposed (`M09:80`) |
| `RunEvent` (kernel `run_events.py:32`) | id, seq, epoch, run_id, type, time, actor, payload, schema_version | The payload depends on the event type |
| `PendingAction` (kernel `:1734-1765`) | kind (approval/form), run_id, step_id, subject, description, form_schema, deadline, status, answered_* … | Read with `GET /v1/pending-actions?run_id=&status=open` |

Where usage and cost come from:

* **Tokens** come only from event payloads: `run.engine.finished.usage` and the optional `run.llm_call.completed.usage` (UI `oaf-ui/src/screens/m09/UsageTotals.tsx:4-15`, `trace.ts:29-37`).
* **Cost** has no public route. `M04.get_run_spend` is internal (`UsageTotals.tsx:8-10`).
* Totals for a run tree are computed client-side by walking `listRuns?parent_run_id=`.

Event types (`M09:1352-1385`; the UI's copy is at `oaf-ui/src/screens/m09/events.ts:38-80`):

| Group | Types |
|---|---|
| Run | `run.run.queued`, `starting`, `started`, `generation_assigned`, `waiting`, `resumed`, `paused`, `succeeded`, `failed`, `cancelled`, `timed_out` |
| Step | `run.step.started`, `succeeded` (tokens?), `failed`, `skipped` |
| Engine | `run.engine.started`, `finished` (usage), `failed`; `run.log.appended`; `run.output.produced`; `run.limit.reached` |
| Calls | `run.llm_call.started`, `run.llm_call.completed` (latency_ms, usage?); `run.tool_call.started`, `run.tool_call.completed` |
| Other | `run.progress.reported` (message, percent?), `run.input.*`, `run.operation.*`, `run.child.*`, `run.pending_action.*`, `run.box.lost` |

Engines **must** emit only started, log, output, finished and failed. LLM-call, tool-call and progress
events are **optional per engine** (`M09:1393-1394`). There is **no token or delta event**.

---

## 3. Progress channels available today

| Channel | Path | Payload | Granularity | Latency | Used by the UI? |
|---|---|---|---|---|---|
| Get run | `GET /v1/runs/{id}` | `Run` | Status and final output | Poll interval | Yes: `usePolledRun`, every **1 s** (`oaf-ui/src/api/poll.ts:67`, `:324`) |
| Event list | `GET /v1/runs/{id}/events?after=<epoch>.<seq>&limit≤500` | `{items: RunEvent[], reset}` (`forwarded_orchestrator.py:176-188`, `:371-376`) | Per event (run, step, llm_call, tool_call, log, output) | Poll interval plus write delay | Yes: same poll, events read **before** status (`poll.ts:189-260`); RunPage (`RunPage.tsx:8-11`), Chat (`Chat.tsx:118`) |
| **SSE stream** | `GET /v1/runs/{id}/events/stream` (`Last-Event-ID` or `?after=`) | `text/event-stream`, ids `<epoch>.<seq>`, `retry: 1000`, comment every 15 s, `event: reset` on an epoch change, credential re-checked every 5 s (`M09:1302-1310`) | Same events | ~20 ms NOTIFY coalescing; 0.25 s / 2 s fallback poll (ADR 0015 `0015-queue-and-event-transport.md:213-240`) | **No.** The reader exists (`oaf-ui/src/api/sse.ts:1-60`, `useRunEvents` in `oaf-ui/src/api/react.tsx:180`) but no screen uses it. RunPage says the stream "is not yet routed through the gateway" (`RunPage.tsx:10-11`). |
| Steps | `GET /v1/runs/{id}/steps?cursor&limit` | `Page[Step]` | Per step/node (workflow-oriented) | Poll | Yes: AgentTrace and workflow view |
| Pending actions | `GET /v1/pending-actions?run_id=&status=open` | `Page[PendingAction]` | Approvals and forms | Poll | Yes: run page and PendingActions |
| Child runs | `GET /v1/runs?parent_run_id=` | `RunPage` | Children | Poll | Yes: UsageTotals and AgentTrace |
| Thread turns wait | `GET /v1/threads/{id}/messages` | `ThreadPage` | Whole messages, after the run succeeds | **500 ms polls, up to 30 s** (`oaf-ui/src/screens/m06/turnsWait.ts:22-24`) | Chat only; it bridges "succeeded" and "turns appended" (`turnsWait.ts:5-9`) |

SSE through the gateway: the gateway proxies with `stream=True` and relays raw chunks
(`gateway.py:607-612`, `:717-719`), and its 30 s read timeout is longer than the 15 s keep-alive.
**[hyp]** SSE may therefore already work end to end. Two things are unverified:

* whether `TokenStreamGuard` (`stream_guard.py`) applies to forwarded streams;
* whether anything in front of the gateway (TLS front door, Vite proxy) buffers the stream.

This needs one test before relying on it.

Effective latency today:

* About 1 s from an event being written to it showing on the run page.
* **0 s of in-progress feedback on RunAgent**, which never polls.
* Text appears only when `run.output.produced` or the terminal state lands: the answer arrives all at once.

---

## 4. Agent creation API (oaf-api M06, all [code])

Paths below are under `oaf-api/src/oaf_api/m06_agents/` unless stated.

### 4.1 Endpoints

| Operation | Path | Handler | Notes |
|---|---|---|---|
| `createAgent` | `POST /v1/agents` | `routes.py:174-194` | 201 and an ETag; the creator holds the edit lock (`service.py:1470`) |
| `getAgent` | `GET /v1/agents/{id}` | `routes.py:196-218` | 304 on `If-None-Match` |
| `updateAgentDraft` | `PATCH /v1/agents/{id}` | `routes.py:220-248` | **`If-Match` required** (else `agent.stale_draft` 412); caller must hold the lock |
| `publishAgent` | `POST /v1/agents/{id}/publish` | `routes.py:250-276` | `If-Match`; body `{override_failing_tests?, approved_action_id?}` |
| `listAgentVersions` / `getAgentVersion` | `GET /v1/agents/{id}/versions[/{v}]` | `routes.py:358-376` | |
| `stopAgent` / `rollbackAgent` / `copyAgent` / `deleteAgent` | `routes.py:311`, `:322`, `:337`, `:352` | | `deleteAgent` returns `agent.referenced` while something pins a version (`service.py:2916`) |
| Edit lock acquire / renew / release / takeover | `routes.py:386-402` | | |
| `startAgentTestRun` | `POST /v1/agents/{id}/test-runs` | `routes_tests.py:117` | Freezes the **draft** into a test snapshot (`service.py:3294-3358`) |
| Threads | `POST\|GET /v1/agents/{id}/threads`, `GET /v1/threads/{id}/messages` | `routes_memory.py:43`, `:54`, `:64` | |

### 4.2 Minimum to get a runnable agent

TryAgent shows the minimal flow (`TryAgent.tsx:156-181`):

1. `POST /v1/agents {name}`. Only `name` is required (1–120 chars, `types.py:474`).
   The server fills in the rest (`service.py:1430-1466`):
   * model: the tenant's `new_agent_model`, otherwise `assistant_model`;
   * engine: the release's only engine, otherwise `minimal`;
   * prompt: `""`;
   * limits: `DEFAULT_LIMITS`.
2. `PATCH` with `If-Match: <etag>` and `{model:{provider_id, model_name}, prompt, memory?}`.
3. `POST /publish` with `If-Match: <etag from the PATCH>`. Its version is the one Run requires.

Publish requires a model and an engine; **an empty prompt is accepted** (no check was found in `_resolve`, `service.py:2221-2406`).
Publish resolves the model, engine, tools, connections, child agents and knowledge, then freezes the result.
If the tenant has a default model, steps 2–3 reduce to a publish with no PATCH.

### 4.3 Validation errors the user can hit

English messages are in `oaf-kernel/src/oaf_kernel/messages/en.json`.

| Code | When | Raised at (`service.py`) |
|---|---|---|
| `request.validation` (field `model`, with provider list) | PATCH with an unknown provider or model | `:1709` |
| `request.validation` (field `model` / `engine`) | Publish with none set | `:2239` / `:2241` |
| `model.not_found`, `provider.not_found` | Publish (M4) | `:2248` |
| `engine.provider_unsupported`, `agent.setting_unsupported` | Publish or PATCH | `:2262-2304`, `:2359`, `:1638` |
| `agent.model_lacks_capability` | Tools, reasoning or structured output on a model that can't | `:2283`, `:2321`, `:2328` |
| `tool.version_not_found`, `connection.use_forbidden` | Publish | `:2451`, `:2338`, `:2349` |
| `agent.child_not_published`, `agent.knowledge_not_ready` | Publish | `:3674`, `:2195` |
| `agent.tests_failed` | Publish with failing saved tests | `:2026` |
| `agent.stale_draft` (412), `agent.locked`, `agent.lock_not_held` | Any draft write | `:1292`, `:1221`, `:1219` |
| `agent.change_needs_approval`, `agent.confirmation_required` | Guarded changes | `:1823`, `:1668` |

### 4.4 Draft vs published, and what Run requires

* Each publish creates version `MAX(version)+1` (`service.py:2028-2037`). Versions are immutable (`M06-agents.md:45`).
* After publish, the draft stays editable and becomes the next version.
* `startRun` requires `definition = {kind:"agent", id, version}` with `version` = the **current published** version.
  Otherwise it fails with 409 `run.definition_not_published` (`M09:1276`).
  `version` may be omitted, which means "live at queue time" (`M09:106-108`).
* A **draft can't be run** with `startRun`. It runs only through `startAgentTestRun`, which creates a snapshot and
  passes `definition.test_snapshot_id` with `test:true` (kernel `m09_orchestrator.py:869-871`).
* `get_frozen` at run time is cheap: one authorize call plus one SELECT, with no resolution (`service.py:3186-3231`, `internal.py:80`).
  So run start does not re-validate the model or provider.
  **A broken provider key is therefore discovered only inside the run, as a failed LLM call. It is never a start-time error.**

---

## 5. Gaps and minimal API changes, ranked

| # | Gap (evidence) | UX impact | Minimal change | Effort | Rank |
|---|---|---|---|---|---|
| G1 | **`startRun` takes ~20 s instead of returning at once** (§1.3). The contract says 202 after one transaction, so this is an implementation or infrastructure defect. | Critical: a frozen dialog and no run id | Measure first (H1/H2). Then make `startRun` return 202 `{id, status:"queued"}` right after step 7. Move any claim or box work to the worker, and any slow `get_frozen` / `record_run_scope` call to after the commit or into a cache. | S–M (orchestrator) | **1** |
| G2 | **RunAgent shows no progress after start** (`RunAgent.tsx:126-133`) | High | UI only: navigate to `/runs/{id}` or open an inline run panel. Poll status and events from the run id returned in the 202, the same as TryAgent and Chat. | S (UI) | **2** |
| G3 | **SSE not used** (`RunPage.tsx:10-11`); 1 s polling of two endpoints | Medium–High: about 1 s lag, more load | Verify that `/v1/runs/{id}/events/stream` works through the gateway and any front proxy: disable buffering, keep it alive ≤ 30 s. Then switch to `useRunEvents`. | S–M (test + gateway or front-door config) | **3** |
| G4 | **No token or partial-output streaming**: no delta event exists (`M09:1352-1385`). The answer appears all at once. | High for perceived speed | Add a box-reportable `run.output.delta {text, index}` (or `run.llm_call.delta`), rate-limited or coalesced by the box and **not persisted**, or compacted on completion. Deliver it over SSE only. Needs kernel, orchestrator and engine work. | L | **4** |
| G5 | **Step events are optional per engine** (`M09:1393-1394`) | Medium: an engine may show only "running" until the end | Make `run.llm_call.*` and `run.tool_call.*` required for the agent engines, or emit them from the **broker** (which sees every LLM call) independent of the engine. | M | **5** |
| G6 | **Queued with no reason**: with 2 workers, a third run sits in `queued` silently (`compose.yaml:739-756`) | Medium | Add `queue_position` or `status_reason:"waiting_for_capacity"` to `Run`. Or the short-term change: raise `replicas`, or let a worker drive several runs. | S (config) to M | **6** |
| G7 | **No live counters on `Run`**: steps, LLM calls, tokens, cost (§2.2). Cost is not public at all. | Medium | Add a computed `progress {steps, llm_calls, tool_calls, tokens_in, tokens_out}` to `getRun`, and expose `get_run_spend` publicly. | M | 7 |
| G8 | **No retry/rerun**: only step-level retries (`M09:1856-1858`) | Medium | Add `POST /v1/runs/{id}/rerun` (same definition, version and input; new run; `rerun_of` link). Or do it UI-side by re-posting the stored `run.input` (available on `Run`) with a new idempotency key: **no API change needed**. | S (UI) / S (API) | 8 |
| G9 | **Cancel exists but RunAgent and Chat don't offer it** (`cancelRun` at `M09:1279`; UI `CancelRun.tsx` on the run page only) | Low–Medium | UI only: show Cancel next to the in-flight status. `run.not_cancellable` (409) means it already ended. | S (UI) | 9 |
| G10 | **Gap between `succeeded` and turns appended** (needs `turnsWait`, `turnsWait.ts:5-9`) | Low: a hidden wait of up to 30 s | Append turns in the same transaction as the terminal state, or put the final assistant text in `run.output` / `run.run.succeeded` and render it immediately. | M | 10 |
| G11 | **Provider/key problems found only mid-run** (§4.4) | Medium: a run fails after a wait | Optional pre-flight `GET /v1/providers/{id}` health in the UI before Run. Or have `startRun` check the M4 provider status cheaply (cached) and refuse with `provider.unavailable`. | S–M | 11 |

Unlock map:

| Goal | Changes |
|---|---|
| Immediate run id | G1 (API) + G2 (UI) |
| Live status | G2 now (polling), G3 later (SSE), G6 for queued runs |
| Streamed output | G4 (+ G3 as transport) |
| Cancel | G9 (UI only) |
| Retry | G8 (UI-only variant possible today) |

**Next diagnostic step for G1** (read-only, not done here):

* Reproduce once with the browser network tab open and record the POST's duration and its response `status`.
* Pull `vm.sh logs orchestrator`, `vm.sh logs api-internal` and `vm.sh logs api` for that `X-Request-Id`.
* If `status` is `starting` or `running` (not `queued`), H1 is confirmed. If it is `queued`, the time is in a synchronous internal call (H2).
