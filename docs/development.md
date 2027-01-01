---
title: Development
nav_order: 4
---

# Development

## Repository layout

```text
index.html, ds-gallery.html     app entry; design-system gallery and test harness (development)
src/                            the app (see How it works for the module map)
src/api/schema.d.ts             generated from openapi/v1.json (do not edit by hand)
src/api/schema.pending.d.ts     generated from openapi/pending.json
openapi/v1.json, openapi/SOURCE oaf-api's OpenAPI document and the commit it was taken from
openapi/pending.json            operations the contracts specify that oaf-api does not publish yet
public/config.json              runtime config for local development
scripts/                        UI checks (contrast, licences, catalogue words, bundle size), fetch-openapi.sh
eslint-rules/oaf.js             the UI's own lint rules: no-raw-fetch, no-literal-strings, no-raw-colours
e2e/                            Playwright and axe-core specs
Dockerfile, docker-entrypoint.sh, nginx.conf   the image
.github/workflows/              test.yml, image.yml, ci.yml, cla-auto-sign.yml
docs/                           this site, SPEC.md and PLAN.md
```

## Set up

Node 22.18 or later and pnpm 9 (the version is pinned in `package.json`; `corepack enable` picks it up).

```bash
pnpm install
pnpm dev
```

`pnpm dev` starts Vite. Edit `public/config.json` to point `apiBaseUrl` at a running API, for example
one started with the platform's
[docker compose](https://openagenticframework.github.io/OpenAgenticFramework/getting-started.html).
The design-system gallery is at `/ds-gallery.html` on the dev server; it drives the real screens over
`FakeApi`, so it needs no API.

## Test and lint

| What | Command |
|---|---|
| Typecheck | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Unit tests (Vitest, jsdom) | `pnpm test` |
| Token contrast, both themes | `pnpm check:contrast` |
| Runtime dependency licences (MIT, ISC, BSD-2/3-Clause, Apache-2.0, 0BSD) | `pnpm check:licences` |
| No "tenant" in UI strings | `pnpm check:catalogue-words` |
| Build | `pnpm build` |
| Initial JavaScript, gzipped, with the page's language catalogue, within `BUDGET_BYTES` (after a build) | `pnpm check:bundle-size` |
| Browser tests and axe (Chromium, Firefox, WebKit) | `pnpm e2e` (or `pnpm exec playwright test e2e/setup.spec.ts`) |

The browser tests start their own Vite server and run against the gallery harness over `FakeApi`. Set
`E2E_BROWSERS=chromium` to run a subset on a machine that lacks a browser's system libraries.

CI (`test.yml`) runs every one of these on each pull request and on `main`. The browser tests run inside
the `mcr.microsoft.com/playwright:v1.64.1-noble` image, which carries all three browsers.

## The API client

The client types come from `openapi/v1.json`, which is `oaf-api`'s own document at the commit recorded
in `openapi/SOURCE`.

```bash
scripts/fetch-openapi.sh <oaf-api sha or tag>   # replace the document, record the ref, regenerate
scripts/fetch-openapi.sh --check                # fail if openapi/v1.json drifted from that ref
pnpm gen:api                                    # regenerate src/api/schema*.d.ts from the files
```

A regeneration that breaks `pnpm typecheck` is the signal that the API changed under a screen.

## Build the image

```bash
docker build -t oaf-ui .
docker run --rm -p 8080:80 -e OAF_API_BASE_URL=http://localhost:8000 oaf-ui
```

`OAF_API_BASE_URL` is written into `/config.json` when the container starts.

## Releases and tags

- Versions are git tags `vX.Y.Z` (current: `v0.1.2`).
- `image.yml` builds the image on every pull request without pushing, and on a `v*` tag (or a manual
  run) pushes `ghcr.io/openagenticframework/oaf-ui:<tag>`.
- The image is never published to npm.
- A platform release pins the UI image **by digest** in the glue repository's `release.yaml`, and
  `compose.yaml` is generated from it
  ([ADR 0021](https://openagenticframework.github.io/OpenAgenticFramework/architecture/adr/0021-release-manifest-and-cross-repo-ci.html)).
  Platform release `v0.1.0` pins `oaf-ui` 0.1.2.

## Design rules

These hold for every change in this repository. A change that cannot keep one of them is a design question, not a patch.

1. **Public API only, through the generated client.** No raw `fetch` to the API outside `src/api/`
   (lint `no-raw-fetch`). If the API lacks an operation a screen needs, stop and say so on the issue.
2. **The access token lives in memory only** — never `localStorage`, `sessionStorage` or a URL. Only the
   login verifier may sit in `sessionStorage`, and only until the attempt ends. Read handoff codes and
   approval-link credentials from the URL **fragment** and clear them with `history.replaceState`.
3. **Secrets are write-only or shown once.** Never fill a secret field from the server; prove with a
   network assertion that a pasted key appears in no response after save.
4. **No literal user-facing strings** (lint `no-literal-strings`); every string through `useT`, with both
   `en` and `es` keys. Say "workspace" / "espacio de trabajo", never "tenant".
5. **Tokens only, never raw colours**; state is never colour alone (icon plus label); motion honours
   `prefers-reduced-motion`.
6. **Accessible**: axe-core clean and keyboard-usable for every component and screen; contrast ≥ 4.5:1
   text and ≥ 3:1 non-text in both themes.
7. **Screens are built on M16 components.** Build the design system before any screen; a new
   shared component goes in `src/ds/`, not inside a screen.
8. **The UI never evaluates expressions** and never posts item data for a preview; it sends references.
9. **A person approves.** Approval cards show the platform-rendered diff; the UI never approves on the
   assistant's behalf; a person cannot answer their own pending action.
10. **Show API errors by `message_key`**, never by parsing `message`; unknown keys fall back to
    `ui.unknown_error_key` with the request id.
11. **Stay within the budgets**: initial JavaScript, **gzipped**, within `BUDGET_BYTES` in
    `scripts/bundle-size.ts`, which `pnpm check:bundle-size` enforces (it counts the larger language
    catalogue too: the page waits for it before the first render), and first load ≤ 2.5 s on
    the CI browser. **Read the budget from the script, never from here.** The figure stated here
    sat below the enforced one from 2026-11-21 to 2026-12-03: a number repeated in
    prose is a number that drifts, and the copy nobody enforces is the one people read.
