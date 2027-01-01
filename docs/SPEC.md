# oaf-ui — specification

> Section numbers below ("6.10", "8.2") refer to the platform design. The design is
> summarised in the [architecture documents](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md):
> one contract per module, plus the ADRs that decided each shape.

<!-- {% raw %} -->

This repository's slice of the OpenAgenticFramework design. The glue repository is the source of truth;
this file points into it and says which parts bind code here. Where this file and a contract disagree,
**the contract wins** — say so on the issue. Every link goes to the glue repository's `main`.

## 1. Purpose and scope

`oaf-ui` is the web UI: **M16** (design system, shell, API client, session holder, event-stream reader,
the UI checks) and **every module's screens** built on it (design 8.1: "screens belong to their module" —
the agent profile is M6's, the canvas node content M8's, the run view M9's, the setup screens M17's, the
Buyers fleet view M14's, connection screens M5's). It is a **static build** served by nginx on its own
origin; it reads `config.json` at run time for the API address (`OAF_API_BASE_URL`), and talks to the
public API only. It ships as an image (`ghcr.io/openagenticframework/oaf-ui`) and, per design 8.5, an npm
package.

**What exists on `main` (phase 0, [oaf-ui#1](https://github.com/OpenAgenticFramework/oaf-ui/issues/1)
closed):** Vite + React 19 + TypeScript + Tailwind 4; `public/config.json` written at container start by
`docker-entrypoint.sh` from `OAF_API_BASE_URL`; `src/config.ts` (loads and caches it), `src/api.ts`
(`apiFetch`), a hand-rolled `src/i18n/` with `en.json` and `es.json`, `src/pages/HealthPage.tsx`; Vitest;
CI `test.yml` (typecheck, lint, test, build) and `image.yml` on the self-hosted runner.

**It must not:**

- call anything but the public API (M12's `/v1`), through the **generated client** only — no raw `fetch`
  to the API outside `src/api/` (ADR 0011);
- hold a token anywhere but memory (ADR 0009);
- evaluate expressions (M8 alone; the mapping panel previews **by reference** through the API; ADR 0003);
- show a literal string, a raw colour, or state by colour alone;
- show or re-fetch a secret after it was entered (keys, webhook secrets, runner tokens, private keys are
  write-only or shown once);
- let the assistant approve anything: approval cards are answered by a person (R12, R25).

## 2. Modules and design sections

| Area | Design | Contract | ADRs |
|---|---|---|---|
| Design system, shell, client, session, SSE | [6.14](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md) | [M16](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M16-ui-shell.md) | [0007](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0007-ui-component-base.md), [0008](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0008-canvas-library.md), [0009](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0009-session-mechanism.md), [0011](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0011-generated-api-client.md) |
| Sign-in, account (M1), workspaces and buyers (M2), secrets (M3), providers (M4), audit and usage (M13) | 6.1–6.4, 6.13 | [M01](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M01-identity.md), [M02](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M02-tenancy.md), [M03](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M03-vault.md), [M04](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M04-providers.md), [M13](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M13-observability.md) | 0009 |
| Setup and operator console (M17) | [6.15](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md) | [M17](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M17-install-setup.md) | — |
| Runs, run view, pending actions (M9) | [6.10](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md) | [M09](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M09-orchestrator.md) | [0015](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0015-queue-and-event-transport.md), 0008 |
| Connections, MCP servers, OAuth apps, trust policy (M5) | [6.5](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md) | [M05](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M05-tools.md) | — |
| Agents and the profile (M6) | [6.6](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md) | [M06](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M06-agents.md) | — |
| Home, the assistant, split view, undo (M15) | [6.7](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md), [7.1–7.4](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md) | [M15](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M15-meta-assistant.md) | — |
| Workflow editor, mapping panel (M8) | [6.8](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md) | [M08](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M08-workflows.md) | 0008, [0003](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0003-expression-language.md) |
| Triggers (M11) | [6.9](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md) | [M11](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M11-triggers.md) | — |
| Webhooks, API keys, MCP consent (M12) | [6.11](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md) | [M12](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M12-outside-doors.md) | — |
| Templates, installations, Buyers fleet view (M14) | [6.12](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/README.md) | [M14](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M14-templates.md) | [0018](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0018-bundle-manifest-and-signing.md) |
| Runners (M10) | 6.10 | [M10](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M10-runner.md) | [0017](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0017-remote-runner-protocol.md) |

## 3. Where this repository sits

```mermaid
flowchart LR
  user["Browser<br/>(memory: access token)"]
  ui["oaf-ui<br/>nginx static build<br/>/config.json (no-store)"]
  gw["oaf-api<br/>M12 gateway /v1"]
  auth["oaf-auth<br/>/v1/auth/* (refresh cookie)"]
  orch["oaf-orchestrator<br/>runs + SSE stream"]
  others["oaf-triggers, oaf-runner<br/>(routed by the gateway)"]

  user -- "GET static files" --> ui
  user -- "Bearer token<br/>generated client" --> gw
  user -- "/v1/auth/*: X-OAF-Auth: 1<br/>cookie, Origin checked" --> gw
  gw -- "/v1/auth/* forwarded" --> auth
  gw -- "/v1/runs..., stream" --> orch
  gw --> others
```

The UI origin and the API origin are configured at deploy time; same-site is the default compose layout
(`SameSite=Strict`), and a cross-site layout sets `OAF_UI_ORIGIN` (ADR 0009 point 3; M17 OQ 6).

### Session and refresh across tabs (P1-28; ADR 0009)

```mermaid
sequenceDiagram
  participant T1 as tab 1
  participant T2 as tab 2
  participant L as Web Lock oaf-refresh
  participant B as BroadcastChannel oaf-session
  participant A as oaf-auth
  T1->>A: any call → 401 auth.unauthenticated
  T1->>L: request lock
  T2->>L: request lock (waits)
  T1->>A: POST /v1/auth/refresh (cookie, X-OAF-Auth: 1)
  A-->>T1: new access token (rotated refresh cookie)
  T1->>B: share token
  B-->>T2: token (kept in memory only)
  T1->>L: release
  T2->>L: gets lock, sees a fresh token, skips its refresh
  Note over T1,T2: refresh fails → ui.session_expired, sign in again
```

### Live run events (P1-28 `useRunEvents`; P2-8)

```mermaid
sequenceDiagram
  participant V as run view
  participant R as useRunEvents (fetch + stream reader)
  participant G as gateway → oaf-orchestrator
  V->>R: subscribe(runId)
  R->>G: GET stream (Authorization: Bearer)
  G-->>R: events with ids
  Note over R,G: network drop
  R->>V: ui.stream_interrupted, Reconnecting…
  R->>G: GET stream, Last-Event-ID: last id
  G-->>R: events after that id (no gap, no duplicate)
  Note over R,G: token expired mid-stream
  R->>R: refresh through the session holder
  R->>G: reconnect with Last-Event-ID
```

### Approval by link (P4-7d)

```mermaid
sequenceDiagram
  participant U as approver's browser
  participant P as ApprovalLinkPage
  participant A as public API
  U->>P: open link with credential in the URL fragment
  P->>P: read fragment, history.replaceState removes it at once
  P->>A: getPendingAction (approval_link credential as bearer)
  A-->>P: subject, description, platform-rendered diff
  U->>P: approve or reject with comment
  P->>A: approvePendingAction / rejectPendingAction
  A-->>P: ok, or used / expired / not for you (plain error)
```

### State machines this repository owns

The session holder:

```mermaid
stateDiagram-v2
  [*] --> SignedOut
  SignedOut --> SigningIn: sign in (verifier in sessionStorage)
  SigningIn --> SignedIn: login/complete with handoff code from the fragment
  SigningIn --> SignedOut: attempt ends (verifier deleted)
  SignedIn --> StepUp: auth.step_up_required
  StepUp --> SignedIn: code accepted, call retried
  SignedIn --> Refreshing: auth.unauthenticated
  Refreshing --> SignedIn: token shared over BroadcastChannel
  Refreshing --> SignedOut: ui.session_expired
  SignedIn --> Switching: switchTenant
  Switching --> SignedIn: new token, workspace reloaded
  SignedIn --> SignedOut: logout / logout everywhere
```

The edit lock as the UI shows it (P3-3c, P4-6; lease 120 s, renew every 30 s):

```mermaid
stateDiagram-v2
  [*] --> Opening
  Opening --> Editing: lock acquired (renew every 30 s)
  Opening --> ReadOnly: held by someone else, Ana is editing
  ReadOnly --> ReadOnly: poll getAgent / getWorkflow with If-None-Match every 2–3 s
  ReadOnly --> Editing: lock freed or expired, or admin Take over
  Editing --> Closed: release on close
  Editing --> ReadOnly: lock lost (agent.lock_not_held)
  Closed --> [*]
```

Run and node states shown everywhere (M16 `RunNodeState`): `waiting` (grey), `running` (orange,
animated), `done` (green), `failed` (red), `skipped` (dimmed fill, not border), `waiting_for_person`
(blue) — always with an icon and a translated label. The setup wizard resumes at the first pending step
after a reload or an API restart (`test_setup_resumes_at_first_pending_step_after_reload`).

## 4. Interfaces

### Produces (the design-system package; M16 section 2)

```ts
AppShell, useSession, useApi, useRunEvents(runId, { after? })
useTheme, useReducedMotion, useT, ApiErrorMessage
EmptyState, EditLockBanner, DetailOnDemand, StatusBadge
Canvas (mode "edit" | "run" | "readonly"), CanvasOutline, RunNodeState
primitives: Button, Input, Select, Dialog, Popover, Menu, Tabs, Tooltip, Toast, Table, Form, ...
```

Exact signatures: [M16 section 2](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/contracts/M16-ui-shell.md#2-internal-interface).
Later additions named by the plans: `SplitPanes` (P3-8c), `layout(graph)` with dagre (P4-6a),
`<ConnectionSetup kind onDone>` (P3-2g, M5's, reused by the split view).

**UI error codes** (catalogues in this repository, exact text in M16 section 5): `ui.network_unreachable`,
`ui.session_expired`, `ui.stream_interrupted`, `ui.unknown_error_key`, `ui.cookie_unavailable`.

**Navigation** (design 6.14): Home, Agents, Workflows, Runs, Connections, Templates, Settings; **Buyers**
only when `getCurrentTenant().is_publisher`; Settings → **Runners** in phase 6 (phase 6 Gaps G14); an
operator console for the installation. Routes named by plans: `/mcp/consent` (P5-8c).
**`/auth/callback`** is where oaf-api's `handleProviderCallback` redirects a provider sign-in back,
with a one-time handoff code in the fragment (M01 section 3, amended in OpenAgenticFramework#221).

**Screens by task** — each screen lives in `src/screens/<module>/`.

### Consumes (public operations, through the generated client)

| Module | Operations (named by contracts and tasks) |
|---|---|
| M01 (`oaf-auth`, `oaf-api`) | `refreshSession`, `switchTenant`, `stepUp`, `createRestoreSession`, `logout`, `logoutEverywhere`, `startRedirectLogin`, `completeLogin`, `completeSecondFactor`, `confirmEmailVerification`, `getCurrentUser`, `updateCurrentUser`, `listMyMemberships`; members, invitations, teams, API keys; phase 5 key scopes and limits |
| M02 | `getCurrentTenant`; deletion and restore; buyer list; support grants (approve, reject, revoke); operator workspace operations |
| M03 | secrets (write-only); sealed master-key backup download and confirm-by-upload |
| M04 | `listProviders`, `createProvider`, model catalogue, defaults, `getUsage`, `setSpendLimits` |
| M05 | `listTools`, `listConnections`, `listConnectionKinds`, `createConnection`, `updateConnection`, `testConnection`, `startConnectionOAuth`, MCP server register and refresh, OAuth apps, extensions, trust policy (operator) |
| M06 | drafts, `getAgent`, `updateAgentDraft`, `acquireAgentLock` / renew / release, publish, stop, copy, versions, knowledge, notes, threads, tests, `addAgentExampleFromRun` |
| M08 | workflows, `listNodeKinds`, `previewExpression`, `checkExpression`, `pinSampleData`, `listSampleData`, `unpinSampleData`, `createWorkflowTestFromSample`, test operations, publish, stop |
| M09 (`oaf-orchestrator` via the gateway) | `listRuns`, `getRun`, `listRunSteps`, `listRunEvents`, `streamRunEvents`, `cancelRun`, `listPendingActions`, `getPendingAction`, `approvePendingAction`, `rejectPendingAction`, `submitPendingActionForm`, `getRunSettings`, `updateRunSettings`, `setDefaultRunCap`, `setWorkspaceRunCap` |
| M10 | egress allowlist (operator); phase 6 runner registration (`createRunnerRegistrationToken`), groups, labels |
| M11 | `createTrigger`, `listTriggers`, `rotateTriggerSecret`, `testTrigger`, `enableTrigger`, `disableTrigger`; phase 6 signature profiles |
| M12 | outbound webhook subscriptions and deliveries (resend), MCP settings and consent; `getOpenApiDocument` at build time |
| M13 | audit, export, usage, email delivery, platform health, telemetry settings, alert rules, notification channels |
| M14 | templates, publish targets, catalogue, `previewInstallation`, installations, updates, rollback, uninstall, `listBuyerInstallations`, `rollOutTemplateVersion` |
| M15 | assistant status and turns, onboarding profile, undo and explain |
| M17 | setup API (steps 1–7, including `runRunnerCheck` in phase 2), `getLastUpgradeCheck` (pending D2) |
| M18 | `listFiles`, `createDownloadLink`, `createFile` uploads |

The client is generated from **`openapi/v1.json`**, published as a release asset by `oaf-api` and pinned for
the UI in the glue `release.yaml` (ADR 0011 points 1–2). A screen is built against `FakeApi` (M16 section
6) before its module's real API exists.

## 5. Data and security rules

`oaf-ui` owns **no server data**. Browser storage holds no credential.

1. **Access token in memory only** — never `localStorage`, `sessionStorage`, a cookie the UI can read, or
   a URL. The PKCE-style login verifier sits in `sessionStorage` only until the attempt ends. The handoff
   code is read from the URL **fragment**, not the query (ADR 0009).
2. **`X-OAF-Auth: 1`** on every `/v1/auth/*` call; credentials (cookies) are sent only there (ADR 0009
   points 4–5). The phase 0 `apiFetch` sends `credentials: "include"` on every call; P1-28 replaces it.
3. **Public API only, generated client only.** The `no-raw-fetch` lint fails a `fetch` to the API outside
   `src/api/`. M15's internal `start_run` exception is server-side, not the UI's.
4. **Secrets are write-only or shown once**: provider keys, connection keys, secret values, API keys,
   webhook signing secrets, trigger secrets, runner registration tokens, GitHub App private keys. A value
   field is never filled from the server; tests assert the pasted value appears in **no** response or page
   text after save.
5. **Approval-link credentials** come from the URL fragment, are removed with `history.replaceState` at
   once, and never appear in a request URL or `document.referrer`.
6. **No item data in previews**: the mapping panel sends a reference (run, node, item) to
   `previewExpression`; it never evaluates and never posts item data.
7. **The permissions screen is built only from `previewInstallation`**, and nothing is created before the
   person presses Install (ADR 0018; P5-8a).
8. **A person approves**: pending actions created by the assistant show the platform-rendered diff and are
   answered by the user; a person cannot answer their own pending action.
9. **Operator pages show no tenant data** beyond what the operator API returns (e.g. the runners page shows
   no tenant run ids).
10. **Words**: "workspace" / "espacio de trabajo", never "tenant", in UI strings (`check:catalogue-words`).
11. **Security headers and the API address** (oaf-ui#188). Every answer nginx gives carries them
    (`security-headers.conf`, included in each `location` of `nginx.conf`, `always` so error answers do too):

    | header | value | why |
    |---|---|---|
    | `Content-Security-Policy` | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' <API origin>; object-src 'none'; base-uri 'none'; form-action 'self'; frame-src 'none'; frame-ancestors 'none'` | Script only from this origin, no inline script and no `eval`: an injection cannot become script with the session in reach. `connect-src` names the API origin written at container start from `OAF_API_BASE_URL` (`scripts/runtime-config.sh`), so the page talks to its own origin and that API and nothing else. |
    | `X-Frame-Options` | `DENY` | With `frame-ancestors 'none'`: no page can frame the UI to clickjack an approval or a destructive action (the header for browsers that predate `frame-ancestors`). |
    | `X-Content-Type-Options` | `nosniff` | A response is used only as the type it is served as. |
    | `Referrer-Policy` | `no-referrer` | No path or id of this UI reaches another site, or the API, in a `Referer`. |
    | `Strict-Transport-Security` | `max-age=31536000`, **only** when the request came over https (nginx's own TLS, or `X-Forwarded-Proto: https` from the proxy in front) | The image listens on plain http behind a TLS proxy. No `includeSubDomains`: sibling hosts are not this image's to decide for. A browser ignores the header on a cleartext answer, so a spoofed forwarded header gains nothing. |

    **`style-src` allows `'unsafe-inline'`, and only `style-src`.** Radix's scroll lock
    (`react-remove-scroll`) inserts a `<style>` element at run time with computed values, which no hash
    or nonce on a static site can cover. Inline style cannot run script; the policy that matters for the
    session, `script-src`, has no exception.

    The policy is checked twice: `pnpm check:csp` reads the built bundle against it (an inline script, an
    event handler attribute, another origin's script, stylesheet, font or image, or `eval` fails the
    build), and `pnpm exec playwright test -c playwright.csp.config.ts` runs the whole browser suite against
    a production build served with these headers, failing on any violation a page reports (Chromium and
    Firefox; a local gate like the rest of the browser suite, not a CI job). `scripts/check-nginx.sh`
    asserts every header on the real `nginx.conf`'s answers (CI's "Web server answers").

    **The API address** (`apiBaseUrl` in `/config.json`, from `OAF_API_BASE_URL`) is refused at load
    unless the session would not cross a network in clear:

    - `https:` is accepted;
    - `http:` to a **loopback** host (`localhost`, `*.localhost`, `127.0.0.0/8`, `[::1]`) is accepted;
    - `http:` to a **private-network literal address** (`10/8`, `172.16/12`, `192.168/16`, IPv6 `fc00::/7`)
      is accepted **with a console warning**: LAN development and test installs reached by address, such as
      a test install reached at `http://192.168.1.10`. A *name* never qualifies, because what it resolves to
      is not something the page can check;
    - an address with a user name or password in it is **refused**, whatever its scheme;
    - any other `http:` address is **refused**: the page says the operator must set an `https://` address
      (`ui.api_origin_cleartext`) and the console names the origin. A relative address is judged by the
      page's own origin, which is where it points.

    The OAuth popup (`ConnectionSetup`) opens `authorize_url` only when it parses as an `https:` URL; the
    API builds it from a fixed provider table today, and this keeps a `javascript:` or `data:` URL from
    ever reaching `window.open` should that change.

## 6. Non-functional requirements

| Item | Value | Source |
|---|---|---|
| Initial JavaScript | ≤ `BUDGET_BYTES` gzip, with the larger language catalogue (`check:bundle-size`; 264 KB since 2027-01-01, oaf-ui#13) | decisions (c); P1-40 rules.md *Budgets*; amendment A4 |
| First load on the CI browser | ≤ 2.5 s | same |
| Run-mode canvas | 500 nodes render < 1 s, scroll ≥ 30 fps | M16 OQ 4; P2-8 |
| Live workflow run view | 300 nodes, 50 events/s for 60 s: frame time p95 ≤ 50 ms (target) | ADR 0008; P4-7 |
| Text contrast | ≥ 4.5:1 in both themes; non-text (borders, canvas states, focus rings) ≥ 3:1 | ADR 0007 point 7; ADR 0008 point 6 |
| Browsers | Chromium, Firefox, WebKit for every e2e | phase plans |
| Viewports | tablet 768×1024 usable; phone 390×844 readable | design 6.14; audit G61 |
| Edit lock | lease 120 s, renew every 30 s, viewer polls every 2–3 s with `If-None-Match` | phase 3 Gaps 1; ADR 0008 point 3 |
| Expression preview | debounced 400 ms; server limits 60/min per user, 600/min per tenant, result ≤ 64 KiB | P4-6b; phase 4 constraints |
| Onboarding | never more than five questions | M15 rule 3 |
| Runners list | live through SSE, refetch every 10 s as fallback | P6-1q |
| Retention setting | 1–365 days | decisions (c) |
| Access token lifetime (context) | 15 min; refresh idle 7 days, absolute 30 days | ADR 0009 points 1–2 |
| Runtime licences | MIT, ISC, BSD-2/3-Clause, Apache-2.0, 0BSD only (`check:licences`) | M16 section 7 (0BSD: OpenAgenticFramework#114) |
| Accessibility | axe-core clean on every component and screen; keyboard walk; manual NVDA and VoiceOver pass per phase | ADR 0007 point 7 |
| Motion | honours `prefers-reduced-motion`; CSS first, Motion's MIT core only for the split-view layout | ADR 0007 point 4 |

## 7. Decisions that bind this repository

| Id | One line |
|---|---|
| [ADR 0007](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0007-ui-component-base.md) | Tailwind 4 + owned Radix components; CSS-variable tokens; light, dark, system; i18next with `en` and `es`; `lucide-react`; accessibility checks per phase |
| [ADR 0008](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0008-canvas-library.md) | React Flow with our own node and edge components; one canvas, edit and run modes; edit-lock updates by polling; dagre layout; React Flow's corner link hidden (`proOptions.hideAttribution`), its licence in THIRD_PARTY_NOTICES.md |
| [ADR 0009](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0009-session-mechanism.md) | Opaque bearer in memory, rotating refresh cookie; Web Locks and `BroadcastChannel`; fetch-based SSE |
| [ADR 0011](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0011-generated-api-client.md) | `openapi-typescript` + `openapi-fetch` from the pinned document; TanStack Query; no SDK dependency |
| [ADR 0015](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0015-queue-and-event-transport.md) | The run-event stream with resume by `Last-Event-ID` |
| [ADR 0003](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0003-expression-language.md) | CEL in `{{ }}` holes; evaluated only by M8 in the orchestrator — the UI never evaluates |
| [ADR 0018](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0018-bundle-manifest-and-signing.md) | The install permissions screen comes from the dry run |
| [ADR 0021](https://github.com/OpenAgenticFramework/OpenAgenticFramework/blob/main/docs/architecture/adr/0021-release-manifest-and-cross-repo-ci.md) | `release.yaml` pins the UI image by digest and the OpenAPI document the UI is generated from |
| R12, R14, R25, R26 | The assistant never approves its own actions; an approval binds the exact draft revision; run-created actions never auto-approve |
| R19 | Undo is derived server-side; the UI shows "Changed since — can't undo" on `assistant.change_superseded` |
| R34 | A buyer API key is shown once, from `createBuyerTenant` |
| T13, T16 | A `setting_up` workspace is shown "setting up" and opened read-only; `confirmEmailVerification` returns the workspace state |
| C26, C39 | The first-admin session reaches only enrolment; `createRestoreSession` is cookie-guarded |
| Phase 2 Gaps G21, G22, G26 | Runner-check problem texts; the operator can re-run the check after setup; one Runs screen, under M9 |
| Phase 3 Gaps 1, 3, 7, 9, 10 | Edit-lock lease; tenant OAuth apps only in phase 3; connection requests as `form` pending actions; MCP tool name row hidden until an MCP server exists; API example omits the version |
| Phase 6 Gaps G14 | Runners under Settings and the operator console |

## 8. Open questions touching this repository

1. **M16 OQ 2 — visual language** (palette, type, motion). **Settled** (2026-10-31): slate neutrals with an indigo
   accent, the system font stack, 120 ms and 200 ms motion on an ease-out curve, all motion off under
   `prefers-reduced-motion`. Values live in `src/ds/tokens.css`; screenshots in `docs/visual-language/`.
2. **M16 OQ 3 — data-heavy components** (virtualised tables, JSON viewer, code editor): chosen by the
   first screen that needs one, with M16.
3. **M16 OQ 4 — canvas performance**: measured in P2-8 (run mode) and P4-7 (live workflow runs).
4. **M16 OQ 5 — UI contract tests against kernel changes**: ADR 0021 leaves them open; the generated
   client (and `tsc` on regeneration) is the UI's contract today.
5. **Decision D2** ([glue#44](https://github.com/OpenAgenticFramework/OpenAgenticFramework/issues/44)):
   whether the read-only upgrade-check screen (P2-9e) is built.
6. **Decision D3** ([glue#45](https://github.com/OpenAgenticFramework/OpenAgenticFramework/issues/45)):
   the platform OAuth app; phase 3 screens offer only the tenant's own app.
7. **Where the pinned `openapi/v1.json` enters this repository.** ADR 0011 pins it in `release.yaml` as an
   `oaf-api` release asset; P1-28 adds `gen:api` "from the pinned `openapi/v1.json`" but no plan says how
   the file is fetched or where it is checked in. **Settled in P1-28:** checked in at `openapi/v1.json`;
   `pnpm gen:api` generates `src/api/schema.d.ts`; `scripts/fetch-openapi.sh <tag>` replaces it with the
   `oaf-api` release asset the glue pins. `openapi/v1.json` is now oaf-api's own document, pinned by sha in `openapi/SOURCE`
   (`scripts/fetch-openapi.sh --check` fails on drift). Operations oaf-api does not publish yet live in
   `openapi/pending.json` (the run event stream, and M01's two-factor enrolment pair) and are
   merged into the client's `paths` in `src/api/paths.ts`; delete an entry the day oaf-api publishes it.
   `/v1/me`, `/v1/me/memberships` and `/v1/tenant` left that file the day oaf-api published them.
   **`startTwoFactorEnrollment` and `confirmTwoFactorEnrollment`** were added by P1-31: setup step 2
   cannot be finished without them, the M01 contract specifies both exactly (section 3,
   `POST /v1/me/two-factor` and `.../confirmation`), and oaf-api holds the TOTP machinery
   (`m01_identity/totp.py`) but routes neither yet. Nothing is transcribed by guess and nothing is
   worked around locally; the entries go when oaf-api publishes the operations.
7b. **Where an empty state's help page lives** (amendment A5a asks each one to link to "the help page
   its phase will write", and no plan says where those pages are). **Settled in P1-31:** one module,
   `src/shell/help.ts`, holding the documentation base and one page per area
   (`.../docs/help/<area>.md` in the glue repository), so the phase that builds an area writes its page
   in the same change and there is one place to change if the documentation moves. The pages do not
   exist yet: the links are the commitment that they will.
8. **Translations of API error codes.** Screens show `message_key` translated (ADR 0007 point 5); the API's
   `en`/`es` texts live in the kernel's `messages/`. How they reach the UI catalogues is not stated;
   `ui.unknown_error_key` covers a missing one.
9. **Path names differ between plans.** Phase 1 uses `src/screens/connections/`, `src/screens/settings/`
   and one catalogue file per language (`src/i18n/{en,es}.json`); phase 3 names `src/screens/m04/`,
   `m05/`, `m06/`, `m13/Usage.tsx` and `m04/SpendLimits.tsx`; phase 6 names `src/screens/agents/`,
   `src/screens/workflows/`, `src/shell/settingsNav.ts` and per-namespace catalogues
   (`src/i18n/{en,es}/runners.json`). Follow what exists on `main` when the task starts and say so in the
   PR; raise a real conflict on the issue.
10. **Phase 0 code to fold in.** `src/api.ts` (`apiFetch` with `credentials: "include"`), the hand-rolled
    `src/i18n/index.ts` and `src/pages/` predate M16; P1-28 replaces them with `src/api/`, i18next and
    `src/screens/`, keeping the runtime `config.json` mechanism. **Done in P1-28** (the health page is
    `src/screens/health/`, the config loader `src/api/config.ts`).
<!-- {% endraw %} -->
