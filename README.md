# oaf-ui

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)

The web UI and design system of [OpenAgenticFramework](https://openagenticframework.github.io/OpenAgenticFramework/).
It is a static React build served by nginx: the first-run setup wizard, sign-in, the app shell and each
module's screens, plus the design system, generated API client and in-memory session holder they are
built on. It reads the API address at run time from `/config.json` and talks to the public API only.

## Where it fits

```mermaid
flowchart LR
  browser["Browser"] -- "static files" --> ui["oaf-ui"]
  browser -- "public API /v1" --> api["oaf-api"]
  api --> auth["oaf-auth"]
  api -.-> more["orchestrator, triggers, runner"]
```

## Status

The web console includes first-run setup, workspace and provider settings, the assistant,
agent and workflow editors, and run views. The platform release manifest pins the UI image by digest.

**Testing the platform?** You do not build this repository. Install the whole platform from a
release with the [install guide](https://openagenticframework.github.io/OpenAgenticFramework/operations/install.html), and report problems on the
[main repository](https://github.com/OpenAgenticFramework/OpenAgenticFramework/issues) if you are not sure which component is at fault.

## Quick start

```bash
pnpm install
pnpm dev          # point public/config.json at a running API
docker build -t oaf-ui . && docker run --rm -p 8080:80 -e OAF_API_BASE_URL=http://localhost:8000 oaf-ui
```

To run the whole platform, use the
[getting started guide](https://openagenticframework.github.io/OpenAgenticFramework/getting-started.html).

## Documentation

- This component: <https://openagenticframework.github.io/oaf-ui/>
- The platform: <https://openagenticframework.github.io/OpenAgenticFramework/>
- The design slice for this repository: [docs/SPEC.md](docs/SPEC.md)

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

Apache License 2.0. Copyright (c) 2026 AInvirion LLC.
