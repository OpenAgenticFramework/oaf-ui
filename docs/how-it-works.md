---
title: How it works
nav_order: 2
---

# How it works

This page describes the code on `main` (tag `v0.1.2`). Where a part is designed but not built yet, it
says so.

## Processes and entry points

There is one runtime process: **nginx** inside the `ghcr.io/openagenticframework/oaf-ui` image.

| Piece | What it does |
|---|---|
| `Dockerfile` | Builds with `node:22-alpine` (`pnpm build`), then copies `dist/` into `nginx:1.31-alpine`, pinned by digest. |
| `docker-entrypoint.sh` | At container start, writes `/usr/share/nginx/html/config.json` as `{ "apiBaseUrl": "<OAF_API_BASE_URL>" }` (default `http://localhost:8000`), then runs nginx. |
| `nginx.conf` | Serves the build on port 80. `/config.json` is sent with `Cache-Control: no-store`, so a changed API address takes effect on reload. Every other path falls back to `index.html`, so client-side routes work on reload. |
| `index.html` → `src/main.tsx` | The app entry. Loads `/config.json`, then renders `App`. If the config cannot be loaded it shows the `ui.network_unreachable` message. |
| `ds-gallery.html` → `src/dev/gallery-main.tsx` | Development only: the design-system gallery and a harness that drives the real screens over `FakeApi`. The browser tests run against it. |

So one image works against any API address: the address is configuration, not part of the build.

## Packages and modules

```text
src/
  main.tsx, App.tsx     entry, providers, top-level routes and the first-admin enrolment gate
  api/                  the only code that talks to the network
    client.ts           openapi-fetch client with the session's transport
    paths.ts            published operations (schema.d.ts) + not-yet-published ones (schema.pending.d.ts)
    session.ts          SessionHolder: token in memory, refresh, step-up, workspace switch
    sse.ts              run-event stream parser and reader (resume by Last-Event-ID)
    react.tsx           ApiProvider, useApi, useSession, useMe, useRunEvents (TanStack Query)
    errors.ts, paging.ts, poll.ts, config.ts
    fake.ts             FakeApi: an in-memory fake of the API for tests and the dev harness
  ds/                   design system: tokens.css, theme, components/, patterns/, contrast rules
  i18n/                 en.json, es.json, useT
  shell/                AppShell, nav, a small history router, placeholder pages, help links
  screens/              one folder per area: setup, m01, settings, connections, health
  dev/                  the gallery and harness (not part of the product bundle's routes)
```

The main navigation (design 6.14) is Home, Agents, Workflows, Runs, Connections, Templates, Settings,
plus **Buyers** only when the current workspace is a publisher. Areas whose screens have not landed
show an empty state that says what will be there and links to its help page.

## Main flows

### Boot and routing

```mermaid
flowchart TD
  start["Page load"] --> cfg["Load /config.json"]
  cfg -- fails --> unreachable["Show ui.network_unreachable"]
  cfg -- ok --> app["Render App with one SessionHolder and one client"]
  app --> health{"path is /health?"}
  health -- yes --> hp["Health page"]
  health -- no --> setupTok{"path is /setup?"}
  setupTok -- yes --> take["Take the setup token out of the address bar"]
  setupTok -- no --> boot
  take --> boot["Finish a login from the URL fragment,<br/>or resume the session with a refresh"]
  boot --> setup{"path is /setup?"}
  setup -- yes --> wizard["Setup wizard (outside the shell)"]
  setup -- no --> signed{"signed in?"}
  signed -- no --> out["Sign-in, sign-up, verify email, reset password"]
  signed -- yes --> gate{"operator without<br/>two-factor, setup open?"}
  gate -- yes --> wizard
  gate -- no --> shell["AppShell + the screen for the path"]
```

The setup wizard is drawn outside the app shell on purpose: until the first admin confirms two-factor
enrolment, their session may call only a few operations, and the shell's top bar would be refused.

### First-run setup (M17)

The wizard keeps no step state of its own. On every render it reads `getSetupStatus` and shows the
first step the server does not report as done or skipped, so a reload, an API restart or a second
tab all land on the same step.

```mermaid
sequenceDiagram
  participant O as Operator's browser
  participant W as Setup wizard
  participant A as oaf-api
  O->>W: open the printed link /setup#token
  W->>W: read the token, remove it from the address bar at once
  W->>A: getSetupStatus
  A-->>W: first unfinished step
  W->>A: step 2: createFirstAdmin (Authorization: Setup token)
  A-->>W: one-time handoff code
  W->>A: completeLogin (verifier), then two-factor enrolment
  W->>A: step 3: download sealed master-key backup, upload it again to confirm
  W->>A: step 4: createProvider, finished only when its live test passes
  W->>A: step 5: sign-in providers, skipped (the only skippable step)
  W->>A: finishSetup
  W->>O: land on Home
```

Step 1 (the services are up) is recorded by the server's first boot. Step 6 (the runner check) is
phase 2 and not in the wizard yet.

### Session and refresh (ADR 0009)

- The access token lives in the `SessionHolder`'s memory and nowhere else.
- A `401 auth.unauthenticated` starts a refresh. The refresh is serialised across tabs with the Web
  Lock `oaf-refresh`, and the new token is shared with other tabs over the `BroadcastChannel`
  `oaf-session`, so only one tab refreshes.
- Calls to `/v1/auth/*` carry `X-OAF-Auth: 1`, and only those calls send cookies (the rotating refresh
  cookie).
- Login uses a verifier: only its lower-case hex SHA-256 goes out with the form; the verifier sits in
  `sessionStorage` only until the attempt ends. The handoff code comes back in the URL fragment.
- `auth.step_up_required` opens the shell's step-up prompt and retries the call after a correct code.

### Run events

`useRunEvents(runId)` reads the run stream with the generated client and a `text/event-stream` parser
(`EventSource` cannot send a bearer token). A dropped stream reconnects with `Last-Event-ID`, so no
event is missed or repeated. The reader is built and tested against `FakeApi`; the run screens that
use it, and the orchestrator that serves the stream, are phase 2.

## Data it owns

No server data. In the browser:

- the access token, in memory only;
- the login verifier, in `sessionStorage`, only during a sign-in attempt;
- `oaf.chunk-reload-at`, in `sessionStorage`: when the page last reloaded itself to recover from an upgrade (oaf-ui#126), a timestamp and nothing else;
- the setup token, in memory only, once read from the link;
- query caches (TanStack Query), in memory.

Theme and language are saved on the person's profile through the API (`PATCH /v1/me`).

## Security boundaries it enforces

1. **Public API only, through the generated client.** The lint rule `oaf/no-raw-fetch` fails any
   `fetch` outside `src/api/`.
2. **No credential in browser storage or in a URL.** Tokens arriving in a link (setup, handoff,
   verification, reset, invitation) are read from the address and removed with
   `history.replaceState` before anything else happens.
3. **Secrets are write-only.** Provider keys are typed, sent once and never read back; the API returns
   no key and no handle to one.
4. **Errors are shown by `message_key`**, translated, never by parsing the message text. Unknown keys
   fall back to `ui.unknown_error_key` with the request id.
5. **The server decides permissions.** Screens hide controls a role cannot use as a hint, and still
   show every refusal the server returns.
6. **No literal strings, no raw colours** (lint rules `oaf/no-literal-strings` and
   `oaf/no-raw-colours`); state is never shown by colour alone; contrast is checked in both themes.
7. **The UI never evaluates expressions** and never approves on the assistant's behalf (rules for the
   workflow and approval screens, phases 3 and 4).

## Exact interfaces

- [M16 UI shell](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M16-ui-shell.html): the design system, client, session and stream reader.
- [M17 install and setup](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M17-install-setup.html): the setup steps.
- [M01 identity](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M01-identity.html), [M02 tenancy](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M02-tenancy.html), [M04 providers](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M04-providers.html): the screens built so far.
- ADRs: [0007 UI component base](https://openagenticframework.github.io/OpenAgenticFramework/architecture/adr/0007-ui-component-base.html),
  [0009 session mechanism](https://openagenticframework.github.io/OpenAgenticFramework/architecture/adr/0009-session-mechanism.html),
  [0011 generated API client](https://openagenticframework.github.io/OpenAgenticFramework/architecture/adr/0011-generated-api-client.html),
  [0015 queue and event transport](https://openagenticframework.github.io/OpenAgenticFramework/architecture/adr/0015-queue-and-event-transport.html).
