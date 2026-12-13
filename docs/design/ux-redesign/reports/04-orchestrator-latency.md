# 04 · Orchestrator run-start latency

**Finding.** A fresh UI agent start returns **HTTP 201 with a full `Run` whose status is `queued`**, after admission and commit. Claiming, provider-route lookup and box startup happen in a worker. A ~20 s POST therefore points first to the synchronous admission calls or a database wait. Source alone cannot attribute the observed request to one of them.

**Source verified.** Read §1 of [02-api-runs.md](02-api-runs.md). The clean orchestrator checkout is at `2f30596134b9480abfec24c682ae7e124f091bd1`, exactly the pin in `OpenAgenticFramework/release.yaml:1310–1314`. Compose uses its digest in both `orchestrator` and `orchestrator-worker` (`compose.yaml:688–689,758–759`). The locked kernel revision `b05869a14d6766b3841b8348e1bb7bdef6362c02` matches the local kernel and the release API's kernel pin. The API checkout is `31e66e9` and the release API is `0e8946a`. The gateway, traced internal handlers and relevant app wiring agree with that pin. VM images and timings were not sampled.

**References.** `O/` = `src/oaf-orchestrator/src/oaf_orchestrator/`; `A/` = `oaf-api/src/oaf_api/`; `G/` = `A/m12_outside_doors/`; `K/` = `oaf-kernel/src/oaf_kernel/`; `M09` = `OpenAgenticFramework/docs/architecture/contracts/M09-orchestrator.md`. Compose and release are in `OpenAgenticFramework/`.

## 1. Synchronous path for the UI's top-level agent POST

| Order | Work before the response | Source |
|---|---|---|
| 1 | RunAgent, TryAgent and Chat send POST with bearer, idempotency key and explicit agent version. Chat adds `thread_key`. The session transport retries after qualifying auth responses, with at most one refresh and one step-up per call. | `oaf-ui/src/screens/m06/RunAgent.tsx:64–94`, `TryAgent.tsx:189–200`, `Chat.tsx:430–453`; `oaf-ui/src/api/session.ts:190–266` |
| 2 | API request-ID and CORS middleware. With an Origin header, the CORS layer awaits the configured origins (M17 DB read). The forward rejects dot segments, identifies `startRun`, checks the auth-origin rule (only guarded operations), resolves the bearer via M01 (cached or DB admission, including the session enrolment gate), and counts the tenant/API-key request in a committed Postgres upsert. The signed-in hook replaces the bearer with the API service token, caller hash/tenant and source. | `A/app.py:835–853,1050–1066,1484–1507`; `G/forwarded_orchestrator.py:68–77,101–105`; `G/gateway.py:189–229,368–389,460–523`; `A/m17_setup/service.py:312`; `A/m01_identity/resolver.py:248–325`; `G/rate_limit.py:124–150,172–198`; `K/errors.py:215–223` |
| 3 | Gateway reads the request body up to 1 MiB, filters/rebuilds headers including `X-Request-Id`, and makes one streamed HTTP call to `http://orchestrator:8003/v1/runs`. It waits for upstream response headers. | `G/gateway.py:87–88,574–619,639–642,704–719`; `compose.yaml:259` |
| 4 | Orchestrator parses the body, validates or generates the key, then validates the forwarded headers, authenticates the API service token by DB lookup, opens the scoped DB transaction and resolves the actor (for the UI, `current_subject()`). It publishes the connection for service code, normalizes the parent fields and constructs `StartRunRequest`. | `O/app.py:209–250`; `O/runs/routes.py:71–100,152–175`; `O/forwarded.py:67–80,111–118,140–180`; `K/db/scope.py:66–100` |
| 5 | Dispatch to `_start_agent`. Check key length and optional thread-key pattern, then await **M01 `authorize(agent.run)`**. Derive starter and untrusted flag, allocate run UUID, hash normalized request. This authorization also runs on replay. The DB transaction from step 4 is already open. | `O/runs/service.py:746–812,827–862`; `O/clients.py:136–151`; `A/m01_identity/internal.py:98–126` |
| 6 | Join that transaction. Delete an expired key for this caller, then insert the per-tenant/caller key with `ON CONFLICT DO NOTHING`. A concurrent same-key insert waits. On conflict, compare digest and fetch the existing run on a match (legacy NULL digest matches by key). Replay skips steps 7–10. | `O/db.py:30–48`; `O/runs/service.py:256–278,862–865,2166–2200,3192` |
| 7 | Await **M06 `get_frozen`** for the UI's explicit version. An omitted version first awaits **`current_published`**, then `get_frozen`. A test snapshot uses **`get_test_snapshot`**. Validate input against the frozen schema and fill defaults. The frozen-version read serves stored data with in-process authorization and DB access. | `O/runs/service.py:867–874`; `O/agent_runs/spec_builder.py:78–103`; `O/agent_runs/input_check.py:30–80`; `O/clients.py:195–209`; `A/m06_agents/internal.py:80–112`, `service.py:3186–3231,3360,3600` |
| 8 | **Thread only.** Check conversation memory, await idempotent **M06 `open_thread`**, insert/lock the M09 `run_threads` row, and check for a nonterminal run (409 if busy). Read pending appends oldest first, await **M06 `append_turns`** per owed pair and clear each flag. Await **M06 `load_conversation`**, cap at 50 turns / 64 KiB. Locks stay held through the rest of this POST's transaction. M06 append itself locks the thread. | `O/runs/service.py:875–888`; `O/threads.py:30–86,141–168`; `O/clients.py:246–261`; `A/m06_agents/internal.py:143–162`, `threads.py:158–204,295` |
| 9 | Compute scope from frozen data, including bound providers, connections, children, knowledge and optional thread. Await idempotent **M01 `record_run_scope`** under a run-derived key; API-internal writes and commits the scope before M09 makes the run claimable. Take the frozen release generation or, if absent, await **M05 `current_release_generation`**. A recorded generation takes shared Postgres advisory lock `(5,2)` until commit. The missing-generation/404 compatibility branch can store NULL. | `O/runs/service.py:250–253,632–638,890–901,1220–1279`; `O/agent_runs/scope.py:38`; `O/clients.py:153–159,392–397`; `A/m01_identity/internal.py:144–151`, `credentials.py:341–404`; `A/m05_tools/internal.py:252`, `release_generations.py:274–283` |
| 10 | Insert the `queued` run and event counter, then write the spend cap if configured. Build `run.run.queued` plus optional untrusted/generation events. Lock the new counter, read epoch, insert events, advance counter and register the notification pointer. Construct `Run` from the INSERT result. | `O/runs/service.py:232–249,902–966,3299–3325`; `O/events/store.py:69–124` |
| 11 | Exit the scoped transaction (commit/check-in on success), then serialize and send HTTP 201. Check-in hands the pointer to the coalescer; notification and stream delivery run independently. Gateway relays status, headers and raw body. | `O/runs/routes.py:152–175`; `O/forwarded.py:160–180`; `K/db/scope.py:85–100`; `O/events/coalescer.py:118–166,217–273`; `G/gateway.py:605–619,717–719` |

| Client / destination | Timeout and retries | Placement |
|---|---|---|
| Gateway → orchestrator | HTTPX **5 s connect**, **30 s read, write and pool**. Read is an inactivity timeout. One send, no proxy retry or redirect follow. A pre-header transport failure becomes 503. | `G/gateway.py:88,605–619,639–642` |
| Orchestrator → **api-internal:9000**, M01/M06 and conditional M05 | Kernel HTTPX **30 s each for connect/read/write/pool**, **no automatic retry**. The public route binds no call deadline. Incoming internal adapter has a **2 s service-token lookup** bound; there is no general handler wall-clock deadline without an incoming deadline. Idempotency keys support deduplication on caller retries. Escaping no-answer transport errors map to 503 (`K/errors.py:186–196,242–262`). | `compose.yaml:394,704`; `O/clients.py:549–574`; `K/internal/http.py:131–133,284–304,324–364,545–627`; `K/internal/contract.py:147–148` |
| M14 `verify_for_run` | No client, call, timeout or retry in this pin. | Planned phase 5 integration (`M09:54,1229`; `O/clients.py:549–574`). |
| M04 `get_provider_route` → **api-internal:9000** | Same **30 s** kernel default per call, one per distinct provider, sequential. No client retry. Worker can retry claim startup on transport failure as below. | After claim, during agent box spec construction. Model requests and provider-key fetches occur downstream. `O/engine/worker.py:1322–1380,2305–2318`; `O/clients.py:334–348`; `M09:50`. |
| M04 `get_run_spend` → **api-internal:9000** | Same **30 s**, no client retry. | Synchronous for a separate path, an awaited child with a parent spend cap, and for spend reads. A root POST only stores its frozen spend cap. `O/runs/service.py:946–949,1469–1478,1541–1586`; `O/agent_runs/spend.py:49–83`. |
| M10 `start_box` → **runner:9000** (configured address defaults to `172.28.0.10`) | Worker binds a **600 s** wire deadline, replacing the client's default with the time remaining. The M10 internal adapter observes that deadline. Worker retries the whole claim startup on `httpx.HTTPError` with the same mutating keys, backing off **0.5 s doubling to 10 s**; the **300 s** outage allowance is checked between failed attempts from the first failure. This is not a hard total timeout. An HTTP refusal mapped to `ApiError` ends startup; lease loss or the run time limit can also stop it. | Worker only. `compose.yaml:775–777`; `O/clients.py:420–428,549–574`; `O/engine/worker.py:217–230,592–599,777–852,965–1006`; `K/internal/http.py:590–621`. |

## 2. Response and contract differences

| Question | Result |
|---|---|
| Fresh start | **201 `Run`, `status: "queued"`**. The response is built from INSERT RETURNING before commit. A fast claim after commit cannot change it. |
| Same-key replay | **201 `Run`**, with the status read from the existing row, possibly already `starting`, `running` or terminal. Such a response is evidence of the row read, not of an intentional wait for progress. |
| What is awaited | Admission, writes of the first events and DB commit. No wait for a claim, box, notification delivery, first engine event or LLM result. The queue is the committed `runs` row read by `oaf.claim_run()`, without the `oaf.enqueue_job()` call listed at `M09:27`. |
| Other M09 differences | M09 and gateway OpenAPI promise **202 full `Run`** (replays included). M09's numbered order puts input validation before the key; the code performs schema validation after key claim and definition resolution, so replay skips it. M09's generation rule uses the frozen object's generation; a legacy object with no generation takes the M05 current-generation fallback. The claim selector uses oldest eligible first despite the contract's round-robin wording. M14 is phase 5, unimplemented here. The forwarding door also refuses delegation, which M09 lists for start and SSE. |

Evidence: `O/runs/routes.py:152–175`; `O/runs/service.py:840–901,945–966,1220–1279,2166–2200`; `O/forwarded.py:105–118`; `O/migrations/versions/0003m_run_caps_at_claim.py:125–177`; `M09:27–28,54,869–891,912–923,1276,1284,3123–3134`; `G/forwarded_orchestrator.py:520`.

## 3. Ranked explanations for the ~20 s POST

The ranking assumes a successful, first, explicit-version RunAgent click without a thread. Every delay below is a **hypothesis** about the observation. The code proves the waits exist, but contains no configured 20 s wait on this path.

| Rank | Candidate | How to distinguish |
|---|---|---|
| 1 | **Slow admission RPC or shared DB behind it.** Even the simple case serially awaits M01 authorize → M06 frozen read → M01 scope write. DB access, pool contention, service load or a slow response could consume most of 20 s in one call or several. M05 adds one hop only on the missing pin path. | Timestamp the M01/M06/M05 completions against the request window. During the wait, check orchestrator DB idle-in-transaction versus an active DB query and look for simultaneous work or waits from api-internal. A successful 20 s call fits the 30 s read timeout. The worker's retry schedule does not apply here. |
| 2 | **Database wait in the listener or gateway.** Pool checkout/pre-ping and commit are on the path. A release-pinned run can wait on shared advisory lock `(5,2)` while release recording/collection holds it exclusively. Gateway's rate counter upsert can contend on one tenant/window row. | Sample `pg_stat_activity`, `pg_blocking_pids` and the release lock. With the internal calls already complete, a slow M09 commit/lock is a stronger candidate. With no M09 activity yet, inspect the gateway pre-forward steps. `O/app.py:64`; `O/runs/service.py:253,1247`; `A/m05_tools/release_generations.py:403–404`; `A/m05_tools/generation_collection.py:182–205`; `G/rate_limit.py:138–147`. |
| 3 | **Conditional serialization.** A concurrent duplicate can wait on the idempotency key, even on a threadless run. Chat can also wait on M06/open or the M09 thread row and flush several prior appends serially. | Check the browser for duplicate POSTs sharing the key and match the DB wait with the key/thread query class or the M06 logs. No thread branch runs on RunAgent. |
| 4 | **Browser/gateway before upstream.** Session refresh/step-up can add time seen from click to response. Gateway work also precedes its HTTPX timeout. | Compare click-to-finish with the POST's own start, Waiting/TTFB and end. Check for a separate refresh or auth retry. |

Cold box/engine startup and worker saturation remain explanations for **time to engine progress**. The fresh POST path rules them out as direct waits.

## 4. Worker replicas, cap and observed progress

| Interval | Governing code |
|---|---|
| Commit → claim / `run.run.starting` | Two replicas and one `run_once → drive` loop per replica yield two simultaneous worker-driven runs installation-wide. An idle worker polls every **1 s** by default. Two occupied workers, including long-lived boxes, leave a third run queued until a worker frees. The start endpoint applies no run cap and sets no queue admission deadline. `compose.yaml:739–759,803–804`; `O/worker_main.py:237–255`; `O/settings.py:75`; `O/engine/worker.py:763–796`; `M09:28,789–800`. |
| Tenant eligibility at claim | Override or installation default **10 per tenant**. Counts `starting` and `running`. Scan skips capped tenants, locks the oldest eligible row with `SKIP LOCKED`, takes a try-lock per tenant and recounts under it. With default cap and this two-worker deployment, worker slots constrain normal throughput. An override of 1 can block a tenant's second run even with a free worker. The claim writes the lease, credential and `starting` event atomically. `O/migrations/versions/0003l_run_settings_and_caps.py:62,90–96`; `0003m_run_caps_at_claim.py:112–222`; `O/engine/claim.py:112–126`. |
| Claim → box started → engine activity | The worker reads frozen definition/release pins, resolves M04 routes and applicable M05 bindings, then awaits M10. Only after M10 answers does it record `running` / `run.run.started`. This phase includes runner provisioning and can grow on a cold image or a retry; engine step/model activity may follow later. `O/engine/worker.py:854–978,1051–1094,1322–1380`. |
| Events → screen | The queued event is available after commit. RunAgent only shows a link; RunPage and Chat currently poll, so the UI adds a polling delay. `oaf-ui/src/screens/m06/RunAgent.tsx:73–94,126–133`, `Chat.tsx:118`; `oaf-ui/src/screens/m09/RunPage.tsx:157`; `oaf-ui/src/api/poll.ts:189–260`. |

## 5. SSE through the gateway

**Yes for a live session or API key, by source and component-test coverage.** Live deployment and any additional reverse proxy were outside the review.

| Hop | Behavior |
|---|---|
| Gateway | The signed-in `/v1/runs/` forward includes the stream route and preserves `Last-Event-ID`, `after`, event-stream type and no-buffer headers, and relays raw chunks. `ApiGateway` instantiates `stream_guard.py`'s guard for gateway-owned streams. The forwarded run stream uses the upstream guard. `G/forwarded_orchestrator.py:77,104–105,529`; `G/gateway.py:106–114,272,368–389,579–619,717–719`; `oaf-api/tests/m12/test_forward.py:496–589`. |
| Orchestrator | `Last-Event-ID` takes precedence over `after`. Parse cursor, check credential kind and tenant visibility, finish the DB transaction, then open SSE. It sends retry 1000 ms, subscribes before replaying backlog, deduplicates by seq, sends reset on epoch mismatch, and sends a 15 s idle heartbeat. Live events come from Postgres LISTEN/NOTIFY with a 2 s backstop and faster polling while disconnected. Idle heartbeats normally keep the gateway's 30 s read timer satisfied. `O/runs/routes.py:130–132,271–291`; `O/events/sse.py:28–92`; `O/events/hub.py:277–288,398–468`; `K/streams.py:116–118`. |
| Credential liveness | Orchestrator uses **kernel** `TokenStreamGuard`: M01 check before streaming and every 5 s. The hub also rechecks M01 liveness and DB visibility, with a 3 s freshness grid and 1 s check timeout. Delegation appears in the route allowlist but is rejected by `forwarded_context`; run credentials use event list, not SSE. `K/streams.py:47–113`; `K/contracts/m12_gateway.py:43–55`; `O/events/hub.py:67–73,218–242,372–389`; `O/forwarded.py:105–110`. |
| Browser and evidence | Use the UI's bearer-authenticated fetch SSE reader. Native `EventSource` cannot set the bearer header. Resume across origins is allowed by CORS. Gateway test proves chunk relay with a held second chunk; orchestrator tests cover live delivery, resume, reset, isolation and revocation. `oaf-ui/src/api/sse.ts:4–12,138–172`; `K/contracts/m12_gateway.py:49–57`; `oaf-api/tests/m12/test_forward.py:496`; `src/oaf-orchestrator/tests/db/test_event_stream.py:279,459,482,516,568`. |

## 6. Minimal change and tests

| Goal | Change | Risk / tests |
|---|---|---|
| Contract-correct 202 after durable queueing | In `O/runs/routes.py:152`, change 201 → 202. Keep the full `Run` to match M09 and the existing gateway declaration. It already contains `id` and `status`. This changes HTTP semantics, with the same latency path. | Update strict status expectations in `e2e/diagnostic/test_diagnostic.py:266` and `e2e/topology/test_topology.py:129,144`, plus route fixtures that assert 201. Test fresh 202/queued with workers stopped or runner blocked, immediate read of the committed run and first event, and replay of current state. |
| Exact two-field body | Project `{id, status}` from the committed result in `O/runs/routes.py:152–175`; a fresh POST returns `queued` and a replay reports its actual status. Define a shared acknowledgement schema in `K/contracts/m09_orchestrator.py`, update `G/forwarded_orchestrator.py:519–520`, M09 §3/replay wording, regenerate API/UI schema, and update fixtures/callers. Prefer a versioned/opt-in representation if old clients need full `Run`. | Shape is a public breaking change and yields little latency improvement. Test schema agreement through gateway, UI navigation, and callers that read fields such as `thread_id` or `kind`. Preserve same-key concurrency/conflict and failure rollback (`tests/test_start_order.py`, `tests/db/test_threads.py:341–474`, `tests/db/test_release_generation.py` in orchestrator). |
| Remove the actual ~20 s | Fix the measured slow RPC/pool/lock in its owning component. Keep permission, frozen pin, scope, thread serialization, run row and initial event ahead of the durable acknowledgement. To acknowledge **before** slow admission, introduce a durable pending-admission record and worker path (route/service, migration, claim filter, worker and M09/client status handling). A background coroutine or a claimable row without M01 scope would break the current guarantees. | Deferred admission changes when errors are surfaced and how the caller's authority survives a restart or revocation. Cover crash/retry between accept and admission, idempotent replay, tenant/credential isolation, unavailable dependencies, thread ordering, and no claim before scope/pins and events commit. |

## 7. Read-only VM checks for one request

Use an **existing** browser Network entry. Record the response `X-Request-Id`, response run `id`, status, whether it was a replay, and the UTC start/TTFB/end of that single POST. Choose a narrow UTC log interval that includes it. These commands are for the operator and were not executed in this review. Run in Bash.

```bash
cd the local oaf-dev scripts folder
./vm.sh ps
read -r -p 'X-Request-Id: ' rid
read -r -p 'UTC window start (RFC3339, Z): ' since
read -r -p 'UTC window end (RFC3339, Z): ' until
if [[ -n "$rid" && "$since" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ && "$until" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]]; then
  ./vm.sh ssh "cd oaf && docker compose logs --no-color --timestamps --since '$since' --until '$until' api orchestrator api-internal orchestrator-worker runner postgres" |
    awk -v rid="$rid" 'index($0,rid) || /POST \/v1\/runs HTTP|\/internal\/m(01|04|05|06|10)\/v1\/(authorize|record_run_scope|current_release_generation|current_published|get_frozen|get_test_snapshot|open_thread|append_turns|load_conversation|get_provider_route|get_run_spend|start_box)|unreachable at the run.s start|no answer from|deadlock|lock timeout/'
fi
```

The successful access lines usually give endpoint, status and log time. They have no request-ID or per-hop elapsed field. Gateway forwards the HTTP ID and the orchestrator middleware can use it on an HTTP error, but `forwarded_context` generates a different context ID and the internal client sends no `X-Request-Id`. Therefore correlate a successful start by a narrow time window, serial endpoint order and run ID. Interleaved traffic limits certainty. `G/gateway.py:593,613–618`; `K/errors.py:215–223,242–259`; `O/forwarded.py:111–118`; `K/internal/http.py:584–621`.

Pull the run timeline and M01 scope timestamp without event payloads. The psql session defaults to read-only.

```bash
read -r -p 'Run ID from the response (run_…): ' run_id
if [[ "$run_id" =~ ^run_[0-9a-f]{32}$ ]]; then
  ./vm.sh ssh "cd oaf && docker compose exec -T -e PGOPTIONS='-c default_transaction_read_only=on -c timezone=UTC' postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d oaf -v run_uuid='${run_id#run_}'" <<'SQL'
SELECT r.status, r.queued_at, r.started_at, r.ended_at, r.attempt, r.fencing,
       s.created_at AS scope_tx_at
FROM m09_orchestrator.runs r
LEFT JOIN m01_identity.run_scopes s ON s.tenant_id = r.tenant_id AND s.run_id = r.id
WHERE r.id = :'run_uuid'::uuid;

SELECT seq, type, time
FROM m09_orchestrator.run_events
WHERE run_id = :'run_uuid'::uuid
ORDER BY seq
LIMIT 30;
SQL
fi
```

`queued_at` and the queued event use PostgreSQL `now()` (start of the orchestrator transaction), and `scope_tx_at` is also transaction time, on the M01 connection. Neither marks a commit. Use the POST header timestamp as the practical commit upper bound. A large `starting → started` gap locates delay in worker setup/runner. A large gap **after the POST** to `starting` locates it in claim scheduling. A claim can race the HTTP response, so a `starting` timestamp just before the response is possible. `O/migrations/versions/0001_runs_and_events.py:118`; `O/events/store.py:45–52`; `O/migrations/versions/0003m_run_caps_at_claim.py:207–212`; `A/m01_identity/migrations/versions/0001_identity.py:216–230`.

For a slow request **already in flight**, match DB connections to service IPs, then sample active transactions and blockers (stop the read-only watch with Ctrl-C). The query reports statement categories and wait information without printing raw SQL.

```bash
./vm.sh ssh 'cd oaf && docker compose ps -q api orchestrator api-internal orchestrator-worker | xargs -r docker inspect --format "{{.Name}} {{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}"'
./vm.sh ssh "cd oaf && docker compose exec -T -e PGOPTIONS='-c default_transaction_read_only=on -c timezone=UTC' postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d oaf" <<'SQL'
SELECT clock_timestamp() AS sample_at, a.client_addr, a.pid, a.usename, a.state,
       clock_timestamp() - a.xact_start AS xact_age,
       clock_timestamp() - a.query_start AS query_age,
       a.wait_event_type, a.wait_event, pg_blocking_pids(a.pid) AS blockers,
       CASE
         WHEN a.query LIKE '%pg_advisory_xact_lock_shared(5, 2)%' THEN 'release lock'
         WHEN a.query LIKE '%run_idempotency%' THEN 'run idempotency'
         WHEN a.query LIKE '%rate_limit_counters%' THEN 'gateway rate counter'
         WHEN a.query LIKE '%run_threads%' THEN 'run thread'
         WHEN a.query LIKE '%run_scopes%' THEN 'run scope'
         WHEN a.query LIKE 'COMMIT%' THEN 'commit'
         ELSE 'other'
       END AS statement_class,
       l.mode AS release_lock_mode, l.granted AS release_lock_granted
FROM pg_stat_activity a
LEFT JOIN pg_locks l ON l.pid = a.pid AND l.locktype = 'advisory'
                    AND l.classid = 5 AND l.objid = 2 AND l.objsubid = 2
WHERE a.datname = current_database() AND a.pid <> pg_backend_pid()
  AND (a.state <> 'idle' OR l.pid IS NOT NULL)
ORDER BY a.xact_start NULLS LAST;
\watch 1
SQL
```

A matched lock wait and blocker during the slow window confirm a database wait. An orchestrator transaction idle in `ClientRead` while a matching internal request is slow points upstream of that transaction's next SQL statement. Successful logs and historical event timestamps alone cannot uniquely identify a slow dependency on a busy installation. If they are inconclusive, per-hop timings with a propagated correlation ID are the missing evidence.
