---
title: Home
nav_order: 1
---

# oaf-ui

`oaf-ui` is the web interface of [OpenAgenticFramework](https://openagenticframework.github.io/OpenAgenticFramework/).
It is what a person sees in the browser: the first-run setup wizard, sign-in, the app shell with its
navigation, and the screens for each part of the platform. It also holds the platform's **design
system**: the colour and type tokens, the owned components every screen is built from, the generated
API client, the in-memory session holder and the run-event stream reader.

It is a static React build served by nginx on its own origin. It reads the API address at run time
from `/config.json` and talks to the platform's public API (`/v1`) and nothing else. It owns no server
data.

## Where it sits

```mermaid
flowchart LR
  browser["Browser"]
  ui["oaf-ui<br/>nginx, static build<br/>/config.json"]
  api["oaf-api<br/>public API /v1 (gateway)"]
  auth["oaf-auth<br/>/v1/auth/*<br/>(served from the oaf-api image)"]
  orch["oaf-orchestrator<br/>runs and event stream<br/>(planned, phase 2)"]

  browser -- "GET static files" --> ui
  browser -- "generated client<br/>Bearer token" --> api
  api -- "/v1/auth/* forwarded" --> auth
  api -. "/v1/runs, stream" .-> orch

  classDef me fill:#4f46e5,stroke:#312e81,color:#ffffff;
  class ui me;
```

The browser loads the files from `oaf-ui`, then calls the API directly with the generated client.
`oaf-ui` itself never proxies API traffic. The dotted line is designed but not built yet.

## Status

The web console includes first-run setup, workspace and provider settings, the assistant,
agent and workflow editors, and run views. The platform release manifest pins the UI image by digest.

## Where to go next

- [How it works](how-it-works.md): the internals, the boot flow, the session and the security rules.
- [In the platform](platform.md): which modules this repository implements and who it talks to.
- [Development](development.md): layout, commands, the image and releases.
- [Specification](SPEC.md): the full design slice for this repository.
- The platform: [overview](https://openagenticframework.github.io/OpenAgenticFramework/),
  [how the platform works](https://openagenticframework.github.io/OpenAgenticFramework/how-it-works.html),
  [all components](https://openagenticframework.github.io/OpenAgenticFramework/components.html),
  [getting started](https://openagenticframework.github.io/OpenAgenticFramework/getting-started.html).
