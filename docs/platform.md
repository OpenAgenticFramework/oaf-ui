---
title: In the platform
nav_order: 3
---

# In the platform

## Modules it implements

`oaf-ui` implements **M16** (the UI shell and design system) in full, and the **screens** of every other
module: in this platform a screen belongs to its module's contract, but its code lives here.

| Module | What lives here | State on `main` |
|---|---|---|
| [M16 UI shell](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M16-ui-shell.html) | Design system, app shell, generated client, session holder, run-event reader, `FakeApi`, UI checks | Built (canvas planned, phases 2 and 4) |
| [M17 install and setup](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M17-install-setup.html) | Setup wizard; operator console | Wizard steps 2–5 and finish built; step 6 phase 2; operator console planned |
| [M01 identity](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M01-identity.html) | Sign-in, sign-up, verification, reset, account; members, teams, API keys | First five built; the rest planned |
| [M02 tenancy](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M02-tenancy.html) | Workspace settings, deletion; buyers | Workspace settings built; buyers planned |
| [M04 providers](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M04-providers.html) | AI provider connections, usage and spend limits | Provider connections built; usage planned |
| [M03](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M03-vault.html), [M13](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M13-observability.html) | Master-key backup (setup step 3); audit, usage, health | Master-key step built; the rest planned |
| [M09](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M09-orchestrator.html) | Runs, run view, pending actions | Planned, phase 2 |
| [M05](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M05-tools.html), [M06](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M06-agents.html), [M11](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M11-triggers.html), [M15](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M15-meta-assistant.html) | Connections and tools, agents, triggers, Home and the assistant | Planned, phase 3 |
| [M08](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M08-workflows.html) | Workflow editor and canvas | Planned, phase 4 |
| [M12](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M12-outside-doors.html), [M14](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M14-templates.html), [M18](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M18-files.html) | Webhooks, API keys, MCP consent; templates and installations; files | Planned, phase 5 |
| [M10](https://openagenticframework.github.io/OpenAgenticFramework/architecture/contracts/M10-runner.html) | Runners screens | Planned, phase 6 |

M07 (engines) has no screens of its own.

## Who calls it, and what it calls

```mermaid
flowchart LR
  browser["Browser"] -- "HTTP: static files" --> ui["oaf-ui"]
  browser -- "HTTP: public API /v1<br/>(code from oaf-ui)" --> api["oaf-api"]
  api -- "OpenAPI document<br/>(build time)" -.-> ui
  classDef me fill:#4f46e5,stroke:#312e81,color:#ffffff;
  class ui me;
```

| Direction | Component | Through | Notes |
|---|---|---|---|
| Called by | the browser | HTTP, port 80 in the container | Static files and `/config.json`. Nothing else calls `oaf-ui`. |
| Calls | [oaf-api](https://openagenticframework.github.io/oaf-api/) | HTTP from the browser, `/v1`, generated client | The gateway. `/v1/auth/*` is served by `oaf-auth`, an entry point of the same image. |
| Calls (planned) | [oaf-orchestrator](https://openagenticframework.github.io/oaf-orchestrator/), [oaf-triggers](https://openagenticframework.github.io/oaf-triggers/), [oaf-runner](https://openagenticframework.github.io/oaf-runner/) | Always through the `oaf-api` gateway, never directly | Runs and the event stream, triggers, runners. |
| Build-time input | [oaf-api](https://openagenticframework.github.io/oaf-api/) | `openapi/v1.json`, pinned by commit in `openapi/SOURCE` | The client types are generated from it. |

There is **no library dependency** on [oaf-kernel](https://openagenticframework.github.io/oaf-kernel/):
this is a TypeScript repository, and its contract with the platform is the OpenAPI document
([ADR 0011](https://openagenticframework.github.io/OpenAgenticFramework/architecture/adr/0011-generated-api-client.html)).
Operations the contracts specify but `oaf-api` does not publish yet are kept in `openapi/pending.json`
and removed the day `oaf-api` publishes them.

In the platform's `compose.yaml`, the `ui` service runs the pinned image, waits for the API to be
healthy, takes `OAF_API_BASE_URL`, and publishes port `8080` by default (`OAF_UI_PORT`).

## Place in the roadmap

| Phase | What `oaf-ui` adds |
|---|---|
| 1 Foundation (in progress) | Design system, shell, client, session, stream reader (done); sign-in and account screens (done); workspace settings and provider connections (done); setup wizard and first run (done); members, teams, API keys, secrets, audit, usage, buyers and the operator console (still to build) |
| 2 Run engine | Runs screen and run view, pending actions, run settings, setup step 6 and the runner check, operator health screens |
| 3 Agents | Connections, agents list and profile, triggers, tests, Home with the assistant, the builder split view, undo |
| 4 Workflows | The canvas in edit and run modes, the workflow editor, mapping panel, live workflow run view, approval screens |
| 5 Outside doors | Templates and installations, Buyers fleet view, webhooks, API key scopes, MCP consent |
| 6 Software factory | Runners screens, GitHub App connection, signature profiles |

[hub site](https://openagenticframework.github.io/OpenAgenticFramework/).
