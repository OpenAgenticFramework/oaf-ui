# QA — OAF UX mockups (create + run flows)

Date 2026-12-12 · Chromium headless (Playwright) · axe-core, tags wcag2a/2aa/21a/21aa/22aa · served from `127.0.0.1` over `python3 -m http.server` (stopped afterwards). Mockups were not edited. 47 pages/states (every link to `screens/` in `index.html`, theme variants collapsed into the dark run) × 3 variants = 141 screenshots in `shots/` (`<screen>[-<state>][-dark|-mobile].png`; `?freeze=1` added for stable timers; `agent-anatomy-viewer` = `?role=viewer`, `agent-use-timeline` = `?demo=timeline`, `builder-play` = `?play=1`).

**Scope notes.** The mockup bar (gallery toolbar injected by `mock.js`) is on in every screenshot, so it overlaps the composer / approval on several shots (worst on mobile). It is review chrome, so I excluded it from tap-target and overflow findings. The host has no system fonts, so the `⌘` / `⏎` glyphs render as tofu in the screenshots. That is a rendering artefact of this machine, not a mockup bug, but check it on a real browser. JS is on throughout, and the no-JS default state was not tested.

> Note (2026-12-29, oaf-ui#326): the "≥ 40 % conversation" figures below are records of the mockup QA run. The
> rule changed for the phone's sheet: the request comes first and the conversation may step away until the
> person answers (see `components/COMPONENTS.md`, approval dock).

## Verdict (go / no-go)

**GO for team review, with 4 fixes first.** The foundation is solid. `tools/lint.mjs` passes, there are zero external requests, no broken links, one h1 on every page, axe is clean on 45 of 47 pages in all three variants, every primary button is ≥ 44 px on mobile, and the glossary is clean apart from one word. Fix before the review, since reviewers will hit them in minutes:

1. `run.html?state=failed` overflows horizontally at 390 px (482 px wide) and clips its action row. This is R2, a mandatory mobile screen.
2. Fixture drift: the agent is "Noticias del día" on every screen, but the fixtures and shell say "Noticias Tech", and its published version is v1 in `agents.html` but v3 everywhere else. The answer text and its link label (Fuente / Leer más) also differ between screens.
3. `new-agent.html?state=template|copy`: the sheet has no primary action (Tab lands on the page behind). The copy state also has 3 axe errors (accessible name does not contain the visible text).
4. `components.html:440` axe error (`aria-label` on a role-less div).

## Per screen / state

L = light 1440, D = dark 1440, M = mobile 390. "Tab → primary" = number of Tab presses from page load until a `.oaf-btn--primary` has focus (the sidebar is 8–9 stops; the skip link exists). axe cells list violated rule ids; `0` = none.

| Screen / state | Shots | axe L / D / M | h1 | ext. req. | Overflow 390 | Tab → primary | Primary < 44 px (mobile) | Notes |
|---|---|---|---|---|---|---|---|---|
| components | 3 | aria-prohibited-attr / aria-prohibited-attr / aria-prohibited-attr | 1 | 0 | ok | 21 (Crear y probar) | 0 | axe `aria-prohibited-attr`: `aria-label` on a `div.oaf-list` with no role (components.html:440); 45 undersized controls = catalogue samples |
| _shell | 3 | 0 / 0 / 0 | 1 | 0 | ok | n/a | 0 |  |
| _shell-loading | 3 | 0 / 0 / 0 | 1 | 0 | ok | n/a | 0 |  |
| agents | 3 | 0 / 0 / 0 | 1 | 0 | ok | 10 (Nuevo agente) | 0 |  |
| agents-empty | 3 | 0 / 0 / 0 | 1 | 0 | ok | 10 (Nuevo agente) | 0 |  |
| agents-loading | 3 | 0 / 0 / 0 | 1 | 0 | ok | 10 (Nuevo agente) | 0 |  |
| new-agent | 3 | 0 / 0 / 0 | 1 | 0 | ok | 8 (Crear con el asistente) | 0 |  |
| new-agent-filled | 3 | 0 / 0 / 0 | 1 | 0 | ok | 8 (Crear con el asistente) | 0 |  |
| new-agent-creating | 3 | 0 / 0 / 0 | 1 | 0 | ok | 5 (Creando…) | 0 |  |
| new-agent-template | 3 | 0 / 0 / 0 | 1 | 0 | ok | **not reached** | 0 | sheet shows no primary action in this state (only the page-behind "Nuevo agente") |
| new-agent-copy | 3 | label-content-name-mismatch / label-content-name-mismatch / label-content-name-mismatch | 1 | 0 | ok | **not reached** | 0 | axe `label-content-name-mismatch` ×3 (new-agent.html:183,188,193); sheet has no primary action visible |
| new-agent-blank | 3 | 0 / 0 / 0 | 1 | 0 | ok | 17 (Crear y probar) | 0 |  |
| new-agent-blank-error | 3 | 0 / 0 / 0 | 1 | 0 | ok | 17 (Crear y probar) | 0 |  |
| new-agent-blank-submitting | 3 | 0 / 0 / 0 | 1 | 0 | ok | 17 (Creando…) | 0 |  |
| new-agent-blank-no-model | 3 | 0 / 0 / 0 | 1 | 0 | ok | 18 (Crear y probar) | 0 |  |
| agent-edit | 3 | 0 / 0 / 0 | 1 | 0 | ok | 12 (Publicar) | 0 |  |
| agent-edit-saving | 3 | 0 / 0 / 0 | 1 | 0 | ok | 12 (Publicar) | 0 |  |
| agent-edit-offline | 3 | 0 / 0 / 0 | 1 | 0 | ok | 12 (Publicar) | 0 |  |
| agent-edit-conflict | 3 | 0 / 0 / 0 | 1 | 0 | ok | 12 (Publicar) | 0 |  |
| agent-edit-lock-lost | 3 | 0 / 0 / 0 | 1 | 0 | ok | 12 (Publicar) | 0 |  |
| agent-edit-needs-confirmation | 3 | 0 / 0 / 0 | 1 | 0 | ok | 12 (Publicar) | 0 |  |
| agent-edit-publish | 3 | 0 / 0 / 0 | 1 | 0 | ok | 12 (Publicar) | 0 |  |
| builder | 3 | 0 / 0 / 0 | 1 | 0 | ok | 15 (Aprobar) | 0 |  |
| builder-play | 3 | 0 / 0 / 0 | 1 | 0 | ok | 16 (Enviar) | 0 |  |
| builder-building | 3 | 0 / 0 / 0 | 1 | 0 | ok | 16 (Enviar) | 0 |  |
| builder-published | 3 | 0 / 0 / 0 | 1 | 0 | ok | 18 (Enviar) | 0 |  |
| first-use | 3 | 0 / 0 / 0 | 1 | 0 | ok | 6 (Conectar proveedor) | 0 |  |
| first-use-connecting | 3 | 0 / 0 / 0 | 1 | 0 | ok | 6 (Conectando…) | 0 |  |
| first-use-provider-error | 3 | 0 / 0 / 0 | 1 | 0 | ok | 8 (Reintentar la conexión) | 0 |  |
| first-use-model | 3 | 0 / 0 / 0 | 1 | 0 | ok | 5 (Usar gpt-x y continuar) | 0 |  |
| first-use-agent | 3 | 0 / 0 / 0 | 1 | 0 | ok | 8 (Crear con el asistente) | 0 |  |
| first-use-profile | 3 | 0 / 0 / 0 | 1 | 0 | ok | 9 (Guardar preferencias) | 0 |  |
| agent-use | 3 | 0 / 0 / 0 | 1 | 0 | ok | 21 (Enviar) | 0 |  |
| agent-use-slow-start | 3 | 0 / 0 / 0 | 1 | 0 | ok | 21 (Enviar) | 0 |  |
| agent-use-queued | 3 | 0 / 0 / 0 | 1 | 0 | ok | 22 (Enviar) | 0 |  |
| agent-use-working | 3 | 0 / 0 / 0 | 1 | 0 | ok | 22 (Enviar) | 0 |  |
| agent-use-needs-you | 3 | 0 / 0 / 0 | 1 | 0 | ok | 20 (Aprobar y enviar) | 0 |  |
| agent-use-done | 3 | 0 / 0 / 0 | 1 | 0 | ok | 26 (Enviar) | 0 |  |
| agent-use-failed | 3 | 0 / 0 / 0 | 1 | 0 | ok | 20 (Reintentar con la misma entrad) | 0 |  |
| agent-use-timed-out | 3 | 0 / 0 / 0 | 1 | 0 | ok | 19 (Reintentar) | 0 |  |
| agent-use-cancelled | 3 | 0 / 0 / 0 | 1 | 0 | ok | 21 (Enviar) | 0 |  |
| agent-use-timeline | 3 | 0 / 0 / 0 | 1 | 0 | ok | 20 (Enviar) | 0 |  |
| run | 3 | 0 / 0 / 0 | 1 | 0 | ok | 12 (Continuar en conversación) | 0 |  |
| run-failed | 3 | 0 / 0 / 0 | 1 | 0 | **FAIL 482** | 12 (Reintentar con la misma entrad) | 0 | horizontal overflow 482 > 390; action row clipped ("Continuar en c…") |
| agent-anatomy | 3 | 0 / 0 / 0 | 1 | 0 | ok | 28 (Enviar) | 0 |  |
| agent-anatomy-viewer | 3 | 0 / 0 / 0 | 1 | 0 | ok | n/a | 0 | no primary by design (viewer) |
| mobile | 3 | 0 / 0 / 0 | 1 | 0 | ok | n/a | 0 | device-frame page (iframes not scanned by axe) |

`index.html` and `_shell*` were not part of the flows: `_shell` is in the table, `index.html` only had its links checked (every `href` resolves, 0 broken). In-page anchors: only `components.html` has `#--dark`, which has no target (`badAnchors`, low).

## Checks beyond axe

| Check | Result |
|---|---|
| External requests (all 141 loads) | **0** |
| Broken links (screens + `index.html`) | **0**; 1 dangling anchor `#--dark` in `components.html` |
| One h1 per page | **47/47** |
| JS errors in console | 0 |
| Horizontal overflow at 390 px | **1 FAIL**: `run.html?state=failed` (scrollWidth 482). Cause: the header title/meta/actions grow to 482 px, probably the `pre.oaf-raw` at `run.html:109` / `run.html:178` or the unwrapped action row has no `min-width: 0`. Light state `run.html` is fine. |
| Primary tap targets ≥ 44 px (mobile) | **Pass** on all pages (0 undersized `.oaf-btn--primary`) |
| Other undersized controls (mobile) | `input.oaf-switch` 40×20 (`new-agent-blank*`, `components`); 16×16 native checkbox/radio inputs (`new-agent-blank*`, `components`); inline text links 16–20 px high: `first-use*` (150×16), `builder` / `builder-published` (358×20), `run*` (186×20), `agent-anatomy*` list title (324×20), `new-agent*` (3 links, 20 px). The inline ones are exempt by WCAG 2.5.8 (inline text). The switch and checkbox ones are worth checking: is the hit area the label (≥ 44 px) or only the box? |
| Tab reaches primary | Yes on every screen that has one, in 5–28 presses (the tab bar and sidebar come first; `agent-anatomy` 28, `agent-use-done` 26 are the worst). **Not reached:** `new-agent?state=template` and `?state=copy` (see verdict item 3). |

## Token discipline (raw hex/rgb/hsl, px, z-index outside tokens.css)

`node tools/lint.mjs` → `lint ok (14 files)`. I re-scanned independently (colour literals, colour functions, `z-index:` numbers, `px/rem/em/ms` in CSS, `var(--oaf-ref-*)`, `@media` values) in every `screens/*.html` and `index.html`:

| Finding | Where | Severity |
|---|---|---|
| Raw hex / rgb / hsl | **none** in screens, `index.html`, `mock.js`, `components.css` | — |
| Raw z-index | **none** | — |
| `--oaf-ref-*` read from a screen | **none** | — |
| Breakpoints other than 599 / 959 | **none** | — |
| Raw lengths/durations, allowed by `lint-allow` | `components/components.css:62` (`1px`/`-1px` visually-hidden), `:884` and `:886` (`0.01ms` reduced motion); comment at `:375` (`16px`) | OK, justified |
| Inline `style=""` that is not `var(--oaf-…)` only (CONTRIBUTING §3.6) | `screens/agent-use.html:139` and `screens/components.html:345` (`inset-inline-end: auto; inset-inline-start: 0` on `#conv-menu`/`#m-live`); `screens/components.html:278` (`border: 0; padding: 0; margin: 0` on a fieldset) | Low: structural literals, but the rule says var-only. Candidates for a foundation class |
| `!important` in screen CSS (not a token issue, but overrides the cascade) | `screens/builder.html:20` and `:39` (`.c5-pane[hidden]` display toggle) | Low |
| Hard-coded values in `mock.js` | none | — |

## Glossary and language

- Forbidden words (sealed box, engine, events, turn/turno, attempt, "None chosen", Try/Chat/Test as verbs, "Algo salió mal", plus Spanish forms *evento, intento, motor, caja*): **1 hit**. `screens/components.html:685` "Los **eventos** internos no aparecen." Reword ("los pasos internos…"). The README-style catalogue is the only place; no screen uses it.
- `Ejecutar` appears in `components.html:276` and `index.html:163` ("Ejecutar un agente / en horario"). Not forbidden, but the glossary noun is *Ejecución*; the verb is OK. No action needed.
- English leftovers in user-visible text: none in product copy. What remains is technical and deliberate: tool names (`web_search`, `email.send`), error code `provider.unreachable`, run id, log lines in the collapsed technical details (`run.html:171–182`, `agent-use.html:287–288`), icon names in the catalogue (`components.html:132–175`, "with shortcut" at `:217`), and state names in the gallery (`index.html`) and mockup bar. The mockup bar says `needs-approval` / `building` / `provider-error`, which are the state ids; fine for a review tool, but the bar is English, and the bar's labels "Mockup, Galería, Tema, Estado, Rol" are Spanish, so it's mixed.
- No emoji found in the screens.

## Inconsistencies, ranked (from reading the screenshots)

| # | Severity | Create flow vs run flow | Evidence |
|---|---|---|---|
| 1 | High | **Fixture drift.** The agent is "Noticias del día" in all screens (`agents.html` ×2, `agent-use` ×7, `agent-edit` ×10, `builder` ×11, `run` ×3…), but CONTRIBUTING §5 and `_shell.html` / `components.html` say "Noticias Tech". It is "Publicado v1" in `agents.html:110` but v3 in `agent-use.html:97`, `run`, `agent-anatomy`. A reviewer comparing C1 → R1 sees two different agents. | `agents.png`, `agent-use.png` |
| 2 | High | **The same run has different answers.** The first run's answer is 5 items with "Fuente" links (edit, builder: Chips / Regulación / Baterías / Software libre / Espacio) but different items and "Leer más" links on `agent-use` and `run` (Regulación / Ciberseguridad / Semiconductores / Móviles / Inversión, `agent-use.html:216`, `run.html:129`). The builder answer is also abbreviated. Pick one fixture. | `agent-edit.png`, `run.png` |
| 3 | High | **Page width and rhythm change per screen.** `agents` and `agent-use` header at x = 316; `new-agent-blank` narrow at x = 516; `agent-edit` / `builder` wide from x = 264; `run` has actions pinned to the far right (x = 1356) while the content column ends at x = 1076, so the primary "Continuar en conversación" floats away from the content it acts on. | `agents.png`, `new-agent-blank.png`, `run.png` |
| 4 | Medium | **Mobile header meta wraps badly.** The `·` separator starts a new line (orphan dot) on `agent-edit`, `builder`, `run` mobile. On `agent-use` mobile the ⋯ menu drops to its own row, while on `agent-edit` it sits inline with "Publicar": the same header pattern behaves differently. | `*-mobile.png` |
| 5 | Medium | **Primary action placement differs.** C-flow: primary bottom-right of the sheet/form ("Crear y probar", `new-agent-blank` also has a secondary "Crear" between Cancel and it). R-flow: primary in the composer (Enviar) or top of the page (`run`). Also `agent-edit` shows "Publicar" as the primary while it also holds the "Enviar" composer; two primaries on one screen (axis `tab 12/2`). | `agent-edit.png` |
| 6 | Medium | **Builder: approval is hidden by the composer at 1440×900.** In the default `needs-approval` state, the approval card is cut off behind the composer ("¿Publicar … como versión 1?" half visible); on mobile the approval is pinned but fills most of the viewport, leaving about one line of conversation. The brief asked for the approval to be pinned *above* the composer on desktop too. | `builder.png`, `builder-mobile.png` |
| 7 | Medium | **Mockup bar obscures composers and approvals** in nearly all shots, especially mobile (it covers the primary "Aprobar" button). Shots are less useful for the review. Re-shoot with `?chrome=0` if the team wants clean images. | `agent-use-needs-you-mobile.png` |
| 8 | Low | **Status words differ for the same idea.** "Te necesita" (run card) vs "needs-approval" / "Esperando aprobación" in builder; "Lista" badge vs "Publicado". Check against glossary §2. Also "Probar" is both a tab label (builder), a panel title ("Probar borrador") and a button, so the same word names three things. | `builder.png` |
| 9 | Low | Dark mode is coherent. Observed: the primary button in the failed run card (`agent-use-failed-dark`) is a pale periwinkle with white-ish text that looks low in contrast. axe passes, but it is the lightest primary in the set; the failed-card border is also strong red. | `agent-use-failed-dark.png` |
| 10 | Low | Detail counts differ: `agent-edit` tab "Ejecuciones 1" has a count; `agent-use` does not. | `agent-use.png` |

## Offenders (summary with file:line)

- `run.html?state=failed` overflow at 390: `screens/run.html:85` (page header actions) / `:109`, `:178` (`pre.oaf-raw`).
- axe `aria-prohibited-attr`: `screens/components.html:440`.
- axe `label-content-name-mismatch`: `screens/new-agent.html:183, 188, 193` (aria-label "Copiar X" while the visible text is different; make the accessible name contain the visible text).
- Forbidden word: `screens/components.html:685`.
- Inline style not var-only: `screens/agent-use.html:139`, `screens/components.html:278, 345`.
- `!important`: `screens/builder.html:20, 39`.
- Dangling anchor `#--dark`: `screens/components.html`.
- Template/copy states without a visible primary: `screens/new-agent.html` (`?state=template`, `?state=copy`).

## Not covered

No-JS rendering, keyboard activation of menus/dialogs (focus trap, Esc), prefers-reduced-motion, real-device fonts (tofu glyphs), and the ⌘ shortcut label rendering.


---

## Polish round (2026-12-12)

Lead-designer pass on the whole set (foundation included) after the QA above. Everything below was re-shot with
`?chrome=0` (no mockup bar) by the new, re-runnable `tools/capture.mjs`: 48 pages/states (every `screens/` link in
`index.html`) × 1440×900 light, 1440×900 dark, 390×844 light = **144 screenshots** in `shots/` (old files removed),
with axe-core (wcag2a/2aa/21a/21aa/22aa), a horizontal-overflow check at 390 px, an external-request check and a
JS-error check on every load. `node tools/lint.mjs` → `lint ok (14 files)`; `node tools/check-contrast.mjs` → 102
pairs, 0 failing; `node tools/build-tokens.mjs --check` → up to date. Served from `127.0.0.1` on a free port by the
script itself (`python3 -m http.server`), stopped at the end.

### What changed

**A. QA verdict and offenders**
1. `run.html?state=failed` at 390 px: no overflow any more (the header actions now wrap; the new header pattern below).
2. Fixture drift: fixed everywhere (see B).
3. `new-agent.html?state=template|copy`: both are radio lists (`.oaf-choice` + `.oaf-choice__input`) with one
   primary in the sheet footer ("Crear desde la plantilla", "Crear la copia"). Each option's accessible name is its
   visible text, so `label-content-name-mismatch` is gone.
4. `components.html` skeleton sample: the `aria-label` moved to a `section[aria-busy]` wrapper; the list is
   `aria-hidden` (was `aria-prohibited-attr`).
- Forbidden word: "Los eventos internos…" → "Los pasos internos no aparecen; están en Detalles."
- Inline non-var styles: `#conv-menu` / `#m-live` use the new `.oaf-menu--start`; the bare fieldset uses the new
  `.oaf-fieldset`. No inline style without `var(--oaf-…)` remains.
- `!important`: removed from `builder.html` (the panes no longer fight `[hidden]`: the tab bar shows/hides them with
  `:has()` below 960 px). The only `!important` left are the foundation's `[hidden]` and reduced-motion rules.
- Dangling `#--dark`: `mock.js` no longer suffixes `href="#"` when it builds the dark twins.
- `agent-use.html`'s inline `<script>` (the `?demo=` alias) moved into `mock.js`; no screen has its own script now.

**B. One fixture** — CONTRIBUTING-SCREENS.md §5 is now the single source (workspace Acme, Ana Pérez editor + admin,
"Noticias del día", "Publicado v3", first message «dame noticias de hoy», the approval texts, run id, error). The
answer is the agent-use one (5 items: Regulación de IA · Ciberseguridad · Semiconductores · Móviles · Inversión, each
with a "Fuente" link carrying an sr-only topic suffix for a unique name, plus the "Por qué importa" table) and is the
same in agent-use, run, agent-edit, builder and the catalogue. `agents.html` and the copy list say "Publicado v3"; the
agents list opens agent-use (not the editor) for the published agent; `_shell.html` and the catalogue no longer say
"Noticias Tech".

**C. Layout system** — new tokens `--oaf-layout-form` (640), `--oaf-layout-content` (760, default),
`--oaf-layout-split` (1280) and classes `.oaf-page--form | --content | --split`. The page column is never centred
inside the shell, so every screen starts at the same left edge (sidebar + gutter = x 264 at 1440); only the right
edge changes. `.oaf-split` (+ `__main`, `__panel`, `__panel-head`, `__scroll`, `--aside`) replaces the per-screen
`c4-split`, `c4-try`, `c5-panes`, `r3-split`. `--wide`/`--narrow` are gone. Assignment: form = new-agent-blank,
first-use (`--standalone`, centred, no shell); content = agents, new-agent (page behind), agent-use, run, index,
_shell; split = agent-edit, builder, agent-anatomy, mobile. On run.html the actions now end at the content column's
right edge (x ≈ 1012) instead of floating at x 1356.

**D. Header pattern** — `.oaf-page-header__row` is a grid: title | actions | ⋯ (`.oaf-page-header__more`). At
< 600 px the ⋯ stays top-right next to the title on every screen and the actions take their own row. The meta line
draws its own "·" and clips the separator that would start a wrapped line, so there is no orphan "·" at 390 px
(checked on agent-use, agent-edit, builder, run). Status badges and run-status pills no longer take the 44 px touch
height (they are not controls), nor do the brand mark and avatars.

**E. One primary per screen** — the composer send is `.oaf-composer__send` (ink icon button, `aria-label="Enviar"`)
on every screen; agent-edit keeps "Publicar" as its only primary; builder's only primary is "Aprobar".

**F. Approval dock** — new foundation component `.oaf-approval-dock` (head with "Te necesita" + timer, title,
one-line effect, a closed `<details>` with the detail and the optional comment, Aprobar / Rechazar), the first child
of `.oaf-composer-dock`, pinned above the composer on desktop and mobile. The run card keeps one compact history line
("Te necesita · Enviar el resumen por correo · responde abajo"). Capped at 45 % of the viewport (40 % on mobile). At
390×844: agent-use needs-you dock + composer ≈ 336 px (40 %), the conversation keeps ≈ 52 % of the screen; builder
≈ 42 % / 49 % once the header scrolls. Used in builder.html and agent-use.html (needs-you); the in-card approvals and
`.oaf-approval--pinned` are retired.

**G. Vocabulary** — "Te necesita" is the only waiting-for-a-person label (agent-edit's autosave now says "Te
necesita · 1 cambio por confirmar"; "Requiere confirmación" and "Espera tu aprobación" are gone; builder's state id
is `needs-you`, was `needs-approval`). "Probar" only appears in the panel title "Probar borrador" (and the action
"Crear y probar"): the builder's right pane is "Agente" (mobile tab) with the title "Probar borrador" and a collapsed
"Configuración del borrador"; prose references say «Probar borrador». Glossary §2 unchanged.

**H. Decisions applied as defaults** (listed at the top of `index.html` as "Pendiente de validar"):
1. new-agent-blank: only "Crear y probar"; without a model the one action is "Crear borrador".
2. "Detalles técnicos": `?level=technical` (new in mock.js, also in the mockup bar) shows them open; at the normal
   level an admin (Ana) sees a one-line "Ver detalles técnicos" (run failed banner, agent-use failed card); run.html's
   "Detalles" also opens at the technical level.
3. Viewer (`agent-anatomy.html?role=viewer`): no Editar tab, the ⋯ menu keeps only "Explicar", the composer is
   replaced by a DisabledReason line (why + "Pide permiso de uso a admin").
4. Run page h1 = «dame noticias de hoy»; agent + version in the meta line (kept).
5. Profile questions stay the optional last step of first-use (kept; the first question maps to the technical level).

**I. mock.js** — `?chrome=0` hides the mockup bar (used for every shot); `data-status-by-state="state:status …"`
sets `data-status` per state on a shared element (agent-use's run card now really is `starting`/`queued`/`succeeded`
when it should be); also `?level=` + `data-levels` + `data-open-levels`, `<meta name="oaf-levels">`, and the
`?demo=<name>` alias of `?play=1`.

**J. Hit areas** — `.oaf-check` rows (checkbox/radio) are vertically centred and padded; switches always sit in the
new `.oaf-switch-row` label. Both rows are ≥ 44 px tall on mobile (via `--oaf-size-target-min`), the whole row being
the hit area (agent-edit, new-agent-blank, builder header, first-use profile, catalogue).

Also: on mobile, list rows let the badge and the row ⋯ wrap under the title (agents list was cramped); docs updated
(COMPONENTS.md: Page layouts, Page header, ApprovalDock, choice radios, check/switch rows, composer send;
PATTERNS.md: approval, technical detail, viewer; CONTRIBUTING-SCREENS.md: layouts, header, primary rule,
vocabulary, fixtures, new mock.js hooks, `tools/capture.mjs`; TOKENS.md regenerated with the `layout` group).

### Results (axe WCAG 2.2 AA + overflow at 390 px)

Source: `qa/capture.md` / `qa/capture.json` (re-run with `node tools/capture.mjs`). `0` = no violations.

| Screen / state | axe light 1440 | axe dark 1440 | axe mobile 390 | Overflow 390 | h1 (L/D/M) | Ext. req. | JS errors |
|---|---|---|---|---|---|---|---|
| components | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| _shell | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| _shell-loading | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agents | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agents-empty | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agents-loading | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| new-agent | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| new-agent-copy | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| new-agent-creating | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| new-agent-filled | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| new-agent-template | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| new-agent-blank | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| new-agent-blank-error | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| new-agent-blank-no-model | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| new-agent-blank-submitting | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-edit | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-edit-conflict | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-edit-lock-lost | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-edit-needs-confirmation | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-edit-offline | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-edit-publish | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-edit-saving | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| builder | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| builder-building | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| builder-published | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| first-use | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| first-use-agent | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| first-use-connecting | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| first-use-model | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| first-use-profile | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| first-use-provider-error | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use-cancelled | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use-done | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use-failed | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use-failed-technical | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use-needs-you | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use-queued | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use-slow-start | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use-timed-out | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use-timeline | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-use-working | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| run | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| run-failed | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| run-failed-technical | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-anatomy | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| agent-anatomy-viewer | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |
| mobile | 0 | 0 | 0 | ok | 1/1/1 | 0 | 0 |

**Totals:** 144 loads · axe violations **0** · horizontal overflow at 390 px **0** · external requests **0** · JS
errors **0** · exactly one h1 on every load.

### Remaining issues

| # | Severity | Issue |
|---|---|---|
| 1 | Decision | The create flow (agent-edit, builder) tells the agent's first day, so its publish creates **versión 1** and builder `published` shows "Publicado v1"; every screen of the agent "today" says "Publicado v3". Documented in §5. If the team wants v3 literally everywhere, agent-edit/builder must become "edit a published agent" (publish → v4) instead of first creation. |
| 2 | Medium | agent-use on mobile: the page header, tabs, "Conversaciones" toolbar and the memory banner take about half of the first screen, so with the dock open only the user bubble is visible until you scroll. Candidates: collapse the toolbar into the ⋯ or the tab row, and show the memory banner once. |
| 3 | Low | builder on mobile: the header actions (autosave, "Publicar sin preguntar", "Editar a mano") take two rows above the Asistente/Agente tabs. Could move "Editar a mano" to a ⋯ menu. |
| 4 | Low | The dock's comment field is inside the closed details (one extra tap to comment). Intentional for the 40 % rule; validate with users. |
| 5 | Low | Dark theme: the primary inside the failed card is the pale dark-theme accent (QA #9); contrast passes, unchanged. Tab counts still differ (agent-edit "Ejecuciones 1", anatomy "48", agent-use none; QA #10). |
| 6 | Low | `?level=technical` and admin visibility are simulated for Ana only; a non-admin, normal-level user (sees no technical details) has no mock state yet. |
| 7 | Not covered | No-JS rendering, focus trap / Esc in sheets, `prefers-reduced-motion`, and real-device fonts: this host has no system fonts, so `⌘`/`⏎` still render as tofu in the shots (rendering artefact, not a mockup bug). `?demo=timeline` is shot at ~13 s (Trabajando), not every step. |

---

## Diagram round (D1–D3) · 2026-12-12

Scope: the agent diagram, how it is **shown** (`screens/agent-diagram.html`), **built** by the assistant
(`builder.html?state=diagram-building|diagram-review`, `?demo=diagram`) and **traced** by a run (`?state=run-trace`,
linked from `run.html` → "Ver en el diagrama"). Proposal text: `proposal-addendum-diagram.md` (new §4.7).

**Files.** New: `screens/agent-diagram.html`, `proposal-addendum-diagram.md`. Changed: `screens/builder.html` (diagram
states added; existing elements only gained states in `data-states`, the right pane is now named "Agente" via
`aria-label`), `screens/run.html` ("Ver en el diagrama" in the Pasos header), `screens/mock.js` (named demos:
`?demo=<name>` → `meta[name=oaf-sequence-<name>]`), `components/components.css` + `COMPONENTS.md` (section "ADDED BY THE
DIAGRAM ROUND": `.oaf-segmented`, `.oaf-diagram`, `.oaf-diagram-outline`, `.oaf-diagram-view`, `button.oaf-list__title`),
`tokens/tokens.json` → `tokens.css`/`TOKENS.md` (`component.diagram`, 9 tokens, §6b), `tools/build-icons.mjs` →
`icons.css` (12 icons), `PATTERNS.md` (2 rows), `CONTRIBUTING-SCREENS.md` §5 (4 diagram fixtures), `index.html` (section
"Diagrama del agente": D1, D2, D3). `agent-diagram.html` is generated from one data source so the diagram and its list
cannot drift; the generator was a scratch script, so edit the HTML directly from now on.

**Checks.**

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 104 pairs × 2 themes, 0 failing (adds `diagram-link-color` ≥ 3:1 on bg-page/bg-surface) |
| `node tools/build-tokens.mjs --check` | up to date |
| `capture.mjs --only=agent-diagram`, `--only=builder`, `--only=run` | 18 pages/states × 3 variants = 54 loads: axe WCAG 2.2 AA **0**, overflow at 390 px **0**, external requests 0, JS errors 0, one h1 everywhere. Merged into `qa/capture.md` (60 states, 180 loads, 0 findings); the other rows are from the previous full run |
| Interactive (scratch Playwright + axe) | mobile "Ver diagrama" on (default, run-trace dark), desktop "Ver como lista" on, builder mobile tab "Agente" (+ "Ver diagrama"), 800 px tablet: axe 0, overflow 0 |
| No JS | agent-diagram: 1 h1, the default diagram only, no panel; builder: default state, no diagram |
| Reduced motion | `?demo=diagram` still advances (diagram-building at 3 s, diagram-review at 9.5 s); node grow-in 0.2 s → 0.00001 s |
| Keyboard | Tab follows the reading order: tabs → Formulario/Diagrama → Ver como lista → Entradas (top to bottom) → Agente (name, 4 facets) → Capacidades → Salida, ghost slots last in each stage |
| Existing builder states | needs-you, building, published re-shot: unchanged, axe 0 |

| State | Shot (light · dark · mobile) | What to look at |
|---|---|---|
| default | `agent-diagram.png` | 4 stages, CSS connectors with an arrow where the flow enters a stage; mobile opens on the list |
| draft-changes | `agent-diagram-draft-changes*.png` | Nuevo / Cambiado / Quitado + legend in words; Publicar is the only primary |
| problem | `agent-diagram-problem*.png` | `email.send` red, one sentence, "Volver a conectar" in the node; bar line "1 problema · Ir a email.send" |
| empty | `agent-diagram-empty*.png` | Conversación + agent defaults + ghost slots; "descríbeselo al asistente" |
| node-selected | `agent-diagram-node-selected*.png` | 360 px side panel, compact diagram, autosave + confirmation rule (§3.4) |
| outline · viewer | `agent-diagram-outline*.png`, `-viewer*.png` | the same content as a list; Usar → Cómo funciona, read-only, approvals visible |
| run-trace | `agent-diagram-run-trace*.png` | step pills 1–7, status + duration per node, unused nodes dashed, failed tool red with the human message once; next step + steps in the panel |
| builder | `builder-diagram-building*.png`, `-review*.png`, `builder-diagram*.png` (demo at 13 s) | the diagram grows; dock links to the nodes it publishes |

### Remaining issues

| # | Severity | Issue |
|---|---|---|
| 1 | Medium | run-trace shows the 8:00 scheduled run (`run_01HZX7`, fails at `email.send`), while `run.html` shows «dame noticias de hoy». The link works, but in the mock it lands on a different example run. In the product the link opens the same run. The 8:00 run was chosen so the trace shows a tool failing and an entry that is not the UI. |
| 2 | Low | Mobile: "Ir a email.send" (problem) and the dock's node links in the builder point at diagram nodes, which are hidden while the list is shown (or in the other builder tab). Outline rows need their own ids, and the link must switch tab or presentation. |
| 3 | Low | Compact diagram (builder pane, node panel open) wraps long names over 2–3 lines at 1440 px. It stays readable, but a 1280 px laptop will be tighter. Option: collapse facet values in compact mode. |
| 4 | Low | Arrowheads are 16 px chevrons on a 1 px line: visible, but quiet. Stage titles carry the order for AT. |
| 5 | Decision | "Requiere aprobación" is used as a tool **attribute** (outline badge). CONTRIBUTING forbids it as a run **status** ("Te necesita" only). Open question 2 of the addendum. |
| 6 | Not covered | The demo has no pause control (it is a mock of live progress, not decorative motion). Edits inside the diagram (rename, reorder) are not designed: settings only change through the panel (open question 1). |

---

## Team feedback round (v1.4 — cambios del equipo)

**Scope.** No top navbar (content in a collapsible drawer) · agent list shows authors · entering an agent opens its
diagram full viewport, drawer hidden · every screen gives the main space to its main component (only the controls that
operate it) · create = modal, edit = side panel beside the diagram · builder shows only the last step + step-history modal.

**Checks.**

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 104 pairs × 2 themes, 0 failing |
| `node tools/capture.mjs` (full, after the fixes below) | 69 pages/states × 3 variants (1440 light, 1440 dark, 390) = 207 loads: axe WCAG 2.2 AA **0**, overflow at 390 px **0**, external requests 0, JS errors 0, one h1 everywhere. Server stopped |
| Structural pass over every index.html link (Playwright, 1440) | all links return 200; no top bar on any screen; ≤ 1 primary per screen outside dialogs (components.html is the catalogue); one h1; no banned vocabulary (the only hit is the raw `attempt` line inside "Detalles técnicos" at `?level=technical`, allowed) |
| Shell | agents, run, first-use: drawer expanded (first-use is a focused wizard, no shell). agent-edit, builder, agent-use, agent-anatomy, agent-diagram: `immersive`, main = 1440 px wide |
| Drawer keyboard (agents/run at 390, agent-edit, builder at 1440 and 390) | open with Enter → `aria-expanded=true`, focus on "Cerrar navegación", background inert; Esc closes, focus returns to "Abrir navegación" |
| Modals (new-agent, builder "Historial de pasos", agent-edit "Publicar") | focus enters the dialog, Tab stays inside (30 presses), background inert, Esc closes; focus returns to the opener (builder: the LastStep button; publish: Publicar) |
| Feedback items | no topbar ✔ · authors + Todos · Míos in agents ✔ · agent opens immersive ✔ · main component gets the space ✔ · builder LastStep + modal ✔ |

**Extra fixes requested (applied).**

1. **agent-edit pairing breakpoint 1440 → 1680 px.** `components.css` (`.oaf-dock--pair` rules), `agent-edit.html` (`.c4-narrow` swap
   buttons and its media queries), COMPONENTS.md (Pair), PATTERNS.md and proposal §4.5/§9 now say 1680. At 1440 the page
   shows one panel (Editar 440 px) and the diagram keeps a real left-to-right layout: measured 4 stages on one row
   (Entradas · Agente · Capacidades · Salida, x = 36 / 254 / 520 / 738, stages area 896 px). "Probar borrador" in the Editar
   head swaps to the other panel and "Volver a Editar" returns. At 1680 the two panels sit side by side and the diagram
   stacks top to bottom (744 px wide area) as before.
2. **agent-anatomy default** is now shot with the ⋯ menu closed (menu + notes panel no longer overlap). The open menu is
   its own state `?state=menu` (no dock), linked from index.html and captured (`agent-anatomy-menu*.png`).
3. **Team rule verified on every screen** (table above): only the main component plus operating controls; create is the
   modal (`new-agent.html`, `data-close-href=agents.html`); edit is the side panel beside the diagram.
4. **Bug found and fixed in the review:** the Publicar dialog (`agent-edit` `#c4-publish`) lacked `tabindex="-1"`, so
   opening it did not move focus into it. Added; focus now enters and Tab is trapped.
5. Proposal: status line "v1.4 — cambios del equipo", changelog line, and §5 "Estructura (v1.4)" for the drawer and the
   immersive shell.

### Remaining issues

| # | Severity | Issue |
|---|---|---|
| 1 | Low | At ≥ 1680 px with two panels the diagram is still stacked top to bottom (744 px); it could stay left-to-right if the panels were narrower. Not requested. |
| 2 | Low | In the mockup, "Nuevo agente" navigates to `new-agent.html` (the modal is its own URL), so focus cannot return to the drawer opener after Esc; Esc goes back to `agents.html`. In the product the modal opens over the current page and focus returns to the opener. |
| 3 | Low | Opening Publicar by click in the mockup navigates to `?state=publish`; there is no opener to return focus to in that case (the builder modal does return focus). |
| 4 | Info | The earlier items 1–6 of the diagram round are unchanged. |

### Verdict: **GO**

Fixes made: pair breakpoint 1680 px (CSS, agent-edit, docs, proposal), anatomy default shot without the menu overlap and new
`?state=menu`, Publicar dialog focus (`tabindex="-1"`), proposal v1.4 status/changelog/§5. No blocking issues remain.

## Round v1.5 — tema oscuro, diagrama compacto, chat en cajón derecho · 2026-12-13

**Scope (team feedback on v1.4).** 1 dark is the default theme · 2 diagram nodes take their content's width, columns
size to their widest node, the diagram centres · 3 editing keeps a real left-to-right diagram · 4 one panel at a time
when editing, with a switch in the panel head · 5 the conversation (Usar, Probar borrador, builder assistant) is a
right drawer over the canvas.

**What changed.**

| # | Change | Where |
|---|---|---|
| 1 | Every screen is written `data-theme="dark"`; mock.js falls back to dark; the mockup bar offers Oscuro · Claro; the account-menu "Tema oscuro" is checked by default; gallery links are now "claro" (`?theme=light`); `mobile.html` light frames pass `theme=light` | `screens/*.html`, `index.html`, `mock.js`, `tools/agent-page/lib.mjs` |
| 1 | capture variants: `<name>.png` dark 1440 · `<name>-light.png` light 1440 · `<name>-mobile.png` dark 390; `--wide` adds `<name>-1920.png` (dark, shot only); `drawer` joins the shot-name params | `tools/capture.mjs` |
| 2 | `.oaf-diagram__stages` = `fit-content(node-width-max)` ×4 (Agente: `-max-agent`), `justify-content: safe center`, stage `min-width: node-width-min`; new tokens `diagram.node-width-min/max/max-agent` (160/264/304 px). Applies to every diagram (agent-diagram all states incl. run-trace, agent-use, agent-edit, agent-anatomy, builder) and the catalogue (new "Lienzo" section) | `components.css`, `tokens.json` |
| 3, 4 | `.oaf-dock--pair` and its 1680 px rules removed (they stacked the diagram top to bottom: the "list"). agent-edit shows Editar (`-try`) or Probar borrador (`try`), never both; `.oaf-dock__switch` "Editar \| Probar borrador" in both heads (links + `data-set-state`, focus to the current item); both stay mounted so each keeps its state; "Probar borrador" also in the bar; `try` keeps autosave status and Publicar | generator `screens.mjs`, `components.css` |
| 5 | ChatDrawer `.oaf-dock.oaf-dock--drawer` + `.oaf-dock__handle`: over the canvas from the right edge, stage padded so the diagram stays centred and lit; narrow 440 / wide 640 (`data-drawer-size`, `aria-pressed`, remembered); × / Esc close, focus back to the opener or the handle; openers carry `aria-controls` + `aria-expanded` (Usar in the bar, "Probar borrador", builder "Asistente", the handle); non-modal; bottom sheet < 600 px with a handle bar; reduced motion: no slide. Tokens `canvas.drawer-width(-wide)`; icons `maximize`/`minimize`; `?drawer=closed|wide` | `components.css`, `mock.js`, `lib.mjs` `dock({drawer})`, `builder.html` |
| — | Generator drift folded back (anatomy `menu` state, Publicar `tabindex="-1"` were hand-edited in v1.4); generator now dedupes double `hidden`; builder duplicate `id="c5-auto-hint"` (unclosed span) fixed | `tools/agent-page/*`, `builder.html` |
| — | Docs: COMPONENTS (ChatDrawer, panel switch, compact sizing, Pair retired), PATTERNS (agent page, builder), TOKENS (§2 dark default, §6b, §6d, §6e), CONTRIBUTING-SCREENS, BRIEF; proposal status v1.5 + changelog, §3.3 note, §4.5, §4.7 (compact size, builder, question 5), §5 (theme, structure); index descriptions + new links (agent-use `done ancho`, `working cerrado`; agent-edit `try cerrado`; builder `cajón cerrado`) | |

**Checks.**

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 104 pairs × 2 themes, 0 failing (`build-tokens --check`: up to date) |
| `node tools/capture.mjs --wide` (full) | 73 pages/states × 3 checked variants (dark 1440, light 1440, dark 390) = 219 loads: axe WCAG 2.2 AA **0**, overflow at 390 px **0**, external requests 0, JS errors 0, one h1 everywhere; + 73 dark 1920 shots. 292 PNGs. Server stopped (7788 untouched) |
| `node tools/agent-page/check.mjs` | **53/53 PASS**: drawer flush right 440 px, diagram ends before it and is centred in the rest; × → handle + focus; handle/Usar reopen, focus to title; Esc on a button closes and returns focus, Esc in the composer does not; wide = 640 px, diagram still clear; 1440/1920: 4 columns left to right, one width per column within 160–304 px, centred (±0 px); agent-edit 1280/1440/1680/1920 × (saved, try): exactly one panel and a left-to-right diagram; switch keeps the form field and the draft message; Publicar stays in `try`; builder drawer toggle + step history + approval dock; mobile sheet ≥ 40 % conversation, handle bar |
| First-pass finding (fixed) | `:not(.oaf-dock--drawer)` raised a selector's specificity and hid "Ver diagrama" under 600 px in read-only views → axe `scrollable-region-focusable` ×17; selectors re-balanced, 0 |
| Shots reviewed by eye | agent-anatomy, agent-diagram, agent-edit (saved, try), agent-use (working, done, needs-you light), builder (default, closed) at 1440 and 1920 dark; mobile agent-use needs-you and closed; agent-use at 800 px; catalogue "Lienzo" |

**Decisions.**
1. ChatDrawer is a dock modifier (`.oaf-dock--drawer`) so the conversation, composer dock and approval dock markup is shared, not forked.
2. Wide/narrow toggle instead of a resize separator for the drawer: two predictable widths, one keyboard action.
3. Non-modal drawer (no trap): the diagram must stay usable while the run lights it; focus moves to the drawer title on open and back to the opener on close.
4. Nodes of a column share the column's width (its widest node) rather than each being fit-content: keeps the connector bus straight and edges aligned.
5. In agent-edit the panel switch replaces the visible head title (`h2` kept sr-only); the bar also gets a secondary "Probar borrador" (same label as the panel title, glossary-safe).
6. 600–959 px: the drawer still slides from the right and lies over the (stacked) diagram; the bottom sheet starts below 600 px as requested.

### Remaining issues

| # | Severity | Issue |
|---|---|---|
| 1 | Low | Switching panels via the mock resets `?state=` to `saved`/`try` (the form's own state, e.g. offline, is not carried across). The DOM state is kept. Product: keep both. |
| 2 | Low | In agent-edit `try`, closing the drawer leaves no panel (only the handle); "Editar" returns via the switch/bar. Could reopen Editar instead — team call. |
| 3 | Low | Not checked: very short viewports (< 700 px tall), where the right-edge handle (vertically centred) and the bottom "Ver como lista" island get close. Fine at 844/900/1080. |
| 4 | Info | Earlier remaining items 2–3 (modal URLs without an opener) unchanged. |

### Verdict: **GO**

## QA v1.5 (independent review) · 2026-12-13

**Method.** Playwright over every agent-page screen and state linked from `index.html` (agent-diagram, agent-use,
agent-edit, agent-anatomy, builder, catalogue) at 1440 dark, 1440 light, 1920 dark and 390 dark (196 loads), plus the
full capture, lint and contrast. Measurements were made by my own scripts, not only `tools/agent-page/check.mjs`.

| Item | Result |
|---|---|
| 1 Dark default | Every screen is `data-theme="dark"`; `?theme=light` and the account-menu control work; capture variants = dark 1440, light 1440, dark 390 (+ `--wide` 1920 dark). No contrast failures in either theme |
| 2 Compact nodes | Per column: width ≤ 264 px (Agente 304), ≥ 160 px, and equal to the widest node's natural width (measured with `max-content` capped at the max). 0 stretched columns on all states and viewports. One apparent hit (`agent-diagram ?state=empty`, Salida 220 px vs 176) is the "Añadir estructura o archivos" ghost button, which sets the column width by its text: not a defect. Columns strictly left to right at ≥ 960 px; run-trace and catalogue "Lienzo" included |
| 3 No list in edit | agent-edit, all 8 states + `try` at 1440/1920 (dark/light): diagram visible as stages, outline never visible. 390: outline by design |
| 4 One panel | Never more than one of Editar / Probar borrador visible, at 1280, 1440, 1680, 1920; switch keeps the form field and the draft message; Publicar stays in `try` |
| 5 Right drawer | Flush right (440 / 640 wide), `aria-expanded` + `aria-controls` on the openers, × and Esc close, focus returns to the handle or opener, Esc inside the composer does not close it, wide/narrow toggle `aria-pressed`, handle visible when closed, non-modal. Builder uses the same drawer (last step, history modal, approval dock). Sheet < 600 px with ≥ 40 % conversation. 53+ interaction checks pass |
| Run with drawer open | agent-use `starting · working · needs-you · done · failed` at 1440, 1920, 390 with the drawer open: node borders change per status (running blue, needs-you cyan, succeeded green, failed red, unused muted) |
| Lint / contrast / tokens | `lint ok (15 files)` · 104 pairs × 2 themes, 0 failing · tokens up to date |
| Full capture (`--wide`) | 73 pages/states × 3 variants = 219 loads: axe WCAG 2.2 AA **0**, overflow at 390 px **0**, external requests 0, JS errors 0, one h1 everywhere; 292 PNGs |
| `agent-page/check.mjs` | 84 PASS, 0 FAIL (includes the new strict centring check below) |

**Fixes made (coordinator's two requests).**
1. **Duplicate "Probar borrador" in agent-edit.** Removed the two bar buttons (`-try` link and `try` button) from the
   generator `tools/agent-page/screens.mjs` and regenerated; only the panel-head switch remains. `check.mjs` updated
   (asserts there is no such button in the bar; reopening goes through the switch; × returns focus to the handle).
   Docs: PATTERNS (agent page), COMPONENTS (ChatDrawer openers), proposal §4.5 table and §4.7 drawer text, generator comment.
2. **Diagram centring with an open panel or drawer.** Measured left/right gap between the diagram and the visible
   canvas (canvas minus panel or drawer): equal to ±1 px at 1440, 1920 and 2560 in agent-edit (saved, try, closed), agent-use
   (narrow, wide, closed), builder (open, closed), agent-diagram and agent-anatomy; no CSS change was needed
   (stage pads its end by the drawer width; the side panel is its own grid column). Added a strict regression check
   (±3 px, 30 combinations) to `check.mjs`. Note: at 1920 the visible area is 0–1448 with Editar open, so the diagram
   sits left of the *window* centre by half the panel width, which is the intended centring. If the coordinator saw it
   left-aligned, the cause is below 1280 px (see remaining issue 1) or stale shots.

### Remaining issues

| # | Severity | Issue |
|---|---|---|
| 1 | Low | 960–1279 px with Editar or the drawer open: the four columns (≈ 712–770 px) do not fit the free area (≈ 490–840 px), so the stage scrolls and the diagram starts at the left edge (`safe center`). Fix if wanted: collapse to the stacked layout below ~1280 px when a panel is open, or let the drawer overlay without padding there |
| 2 | Low | Earlier v1.5 items 1–3 unchanged (panel switch resets `?state=`; closing the drawer in `try` leaves only the handle; short viewports < 700 px tall unchecked) |
| 3 | Info | Mockup-only: modal URLs without an opener (v1.4 items 2–3) |

### Verdict: **GO**

Fixes made: bar duplicate removed (generator, check, docs, proposal), strict centring check added. No blocking issues.
Servers: all started by this review were stopped; 7788 untouched.

## Round v1.6 (English) · 2026-12-13

New fact from the team: the app's default language is **English**; Spanish is the translation. Every user-facing
string in the mockups is now English (`lang="en"`), with en-US formats ("10:32 AM", "1.1 s", "2,140 tokens",
"Saturday, December 12", "5 min ago", “ ” quotes).

**What changed**

| Area | Change |
|---|---|
| Screens (hand-written) | `_shell`, `agents`, `new-agent`, `new-agent-blank`, `first-use`, `builder`, `mobile`, `run`, `components` translated: text, titles, aria-labels, placeholders, `data-announce`, sr-only text, notes. Ids, classes, `data-*`, state keys untouched |
| Generated screens | `tools/agent-page/` (`lib.mjs`, `data.mjs`, `screens.mjs`, the lifted blocks of `source/*.html`, `check.mjs` assertions) translated, `between()` anchors kept in step, then regenerated: `agent-diagram`, `agent-use`, `agent-edit`, `agent-anatomy`. Unlifted parts of `source/*.html` stay Spanish (never reach the output) |
| `mock.js` + `index.html` | injected aria-labels, mockup bar, `FIXTURES` authors; gallery rows (§ refs kept), "light", "Ready" |
| Vocabulary | product terms reused from `oaf-ui/src/i18n/en.json` where the concept exists: Published, Unpublish, Try again, Sign out, Workspace, Settings, Connections, Instructions, Conversation memory, Create draft, Search agents. Run statuses follow the proposal (Queued · Starting · Working · Needs you · Done · Failed · Cancelled · Timed out), not today's `runs.status.*` (Running, Succeeded, Waiting) |
| Fixtures | Daily news (Noticias del día), Email replies, Research a topic, Meeting notes, Ticket triage, Weekly newsletter, Trusted sources, team@acme.com, “give me today’s news”; people's names kept. Shared answer block identical in agent-use, run, agent-edit and components |
| Docs | BRIEF, CONTRIBUTING-SCREENS (copy rules + fixtures table), COMPONENTS, PATTERNS, TOKENS (copy quotes only): English examples, "(es: …)" where it helps translators |
| Proposal | §2 glossary and run-status table get an **English** column (default) next to Español (translation); "Live" → "Published"; changelog "v1.6 — inglés por defecto"; §4.7 tight-range note. Rest stays Spanish |
| Neutral pronouns | the generated conflict banner said "Use his / View his version" for Luis Romero → "Use theirs / View their version / their changes" |

**Layout fix: 960–1279 px with Edit or the drawer open** (QA v1.5 remaining issue 1). Before: 4 columns ≈ 712–770 px
in ≈ 416–840 px of free canvas, so the stage scrolled from the left edge. Now, in that range only: dock and drawer take a
fixed `--oaf-canvas-panel-width-tight` (360 px; resize separator and wide/narrow toggle hidden), the canvas gutter is
`--oaf-canvas-gutter-tight` (16 px), and next to an open panel columns may narrow to
`--oaf-diagram-node-width-min-tight` (112 px) with `--oaf-diagram-link-gap-tight` (16 px). Rejected: drawer overlaying
the diagram (hides Capabilities and Output, which the run lights up); tighter nodes alone (≈ 90 px columns beside 440 px).
Measured stage overflow at 960 · 1024 · 1100 · 1200 · 1279 · 1280 · 1366 · 1440 on every agent-edit, agent-use
(incl. `drawer=wide`), agent-anatomy, agent-diagram and builder state: **0 everywhere**; columns ≥ 118 px at 960.

**Text expansion/contraction.** English is mostly shorter. One regression found and fixed: agent-anatomy `menu` at
390 px, axe `target-size` — the shorter "Use/Edit" left a 14 px sliver of "Edit" beside the open ⋯ menu. On phones the
canvas bar's ⋯ menu now spans the gutters (`.oaf-canvas__more .oaf-menu`, ≤ 599 px). Longer labels checked in shots:
"Build with the assistant", "Try again with the same input", "Unpublished changes", "Change with the assistant".

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 104 pairs × 2 themes, 0 failing |
| `node tools/build-tokens.mjs --check` | up to date (4 new v1.6 tokens) |
| `node tools/agent-page/check.mjs` | 84 PASS, 0 FAIL |
| Full capture (`--wide`) | 73 pages/states × 3 variants = 219 loads: axe **0**, overflow 390 **0**, external requests 0, JS errors 0, one h1; 292 PNGs |
| Spanish left in UI | none (scripted sweep of text + attributes; only "Ana Pérez") |

**Remaining / open**

| # | Severity | Issue |
|---|---|---|
| 1 | Resolved | Output node is now "Replies to the sender" (team decision; was "Replies to whoever started it", which left a lone "it") |
| 2 | Resolved | "Published" confirmed by the team (replaces the proposal's earlier "Live"); "Try again" kept for retry |
| 3 | Decision | Run status labels differ from today's `en.json` (`Running/Succeeded/Waiting` vs `Working/Done/Needs you`) — the proposal's change needs the i18n keys updated when built |
| 4 | Info | `tools/agent-page/source/*.html` outside the lifted blocks is still Spanish (inert input) |

Servers: all started by this round were stopped; 7788 untouched.

Follow-up (team decisions): Published kept, Try again kept, Output node → "Replies to the sender" (generator `data.mjs`, builder, CONTRIBUTING). Re-shot only `agent-*` and `builder` (51 states, 153 loads + 1920), merged into `qa/capture.md`/`.json`: 0 findings; lint ok; check.mjs 84 PASS. Servers stopped; 7788 untouched.

## Round v1.7 · 2026-12-13 — motion, one right container, Working / Done / Needs you, team decisions

**What changed**

| Area | Change |
|---|---|
| Motion tokens | `motion.duration-enter` (= slow, 200 ms) · `duration-exit` (140 ms) · `duration-swap` (= fast) · `ease-in` · `distance-sm/md` (4 / 8 px) · `scale-from` (0.96). Rules in TOKENS.md §6f, PATTERNS.md "Motion", COMPONENTS.md "Added by round v1.7"; live demo `components.html#movimiento` |
| Motion CSS | menus scale + fade from the trigger side (160 in / 120 out); sheet rises, dialog zooms, scrim fades, both ways (200 / 140); bottom sheet from the edge on mobile; side panel slides in, exits as a copy; right container slides + fades (200 / 140) and the ribbon slides in after half the exit; nav overlay and its scrim animate both ways; tab indicator / segment fill slide; tab content crossfades; last-step line rolls; `<select>` lists animate where `appearance: base-select` exists. Keyframes use `translate` / `scale`, so the sheet's centring transform is no longer replaced mid-animation (old v1.6 glitch). The stage's `padding` transition is gone |
| Motion runtime (mock.js) | `leave()` (exit via `[data-leaving]`, inert, then `hidden`), `ghost()` (fixed, aria-hidden copy for what leaves while the real element is hidden at once), `glide()` (FLIP: the diagram and the tools island move by transform when a panel, the drawer or its width changes; `.oaf-main` on rail ↔ expanded), WAAPI indicator. Nothing animates on load; reduced motion = instant, no glides/copies |
| One right container | agent-edit: Edit and Try draft are tabs (`role=tablist`, segmented look, roving tabindex, ←/→/Home/End) of the single drawer `#c4-panel`; panels `.oaf-dock__panel[role=tabpanel]` stay mounted. Ribbon label/icon follow the selected tab; it reopens on the last tab; × / Esc close the whole container and focus returns to the ribbon; bar "Edit" opens it on Edit (`data-drawer-tab`); a node link opens it on the field's tab. `?state=try` selects Try draft (`data-tab-states`). Generator `lib.mjs dock({ panels })`, `views({ tabs })` |
| Use / builder | Same container, one tab (decision: tabs only for the draft; mixing published Use with the draft would blur which version a message goes to). Ribbon "Conversation" / "Assistant" |
| Vocabulary | "In progress" → "Working" (builder + catalogue step history), first-use "Completed" → "Done"; no Running / Succeeded / Waiting labels left. Proposal §2: i18n key table for oaf-ui (`runs.status.running/succeeded/waiting/starting/failed`, `runs.run.waiting_for_person`, `runs.event.run_waiting`, `agents.tests.result_pending`) |
| Item 4 (team) | a) "Needs approval" everywhere (data, COMPONENTS, CONTRIBUTING, proposal glossary). b) node settings: one line with `side_effect: external`, the relaxing switches removed; agent-edit's `needs-confirmation` now confirms removing the recipient limit (approval can't be turned off). c) viewers: "Email · Acme account", disabled-reason names what is hidden. d) run-trace: "Ran on v2 — current is v3" + View version 2 (versions reworded so v2 and v3 share structure); Runs dock: Try draft runs only for editors |
| Checks | `tools/agent-page/check.mjs` rewritten for the container (+ viewer / version / external checks); new `tools/check-motion.mjs`; `capture.mjs` uses `reducedMotion: "reduce"` + `animations: "disabled"` |
| Docs | TOKENS §6d/§6f, PATTERNS (agent page rows, nav contract, Motion), COMPONENTS (container tabs, right container, motion hooks, ribbon), CONTRIBUTING (statuses, Needs approval, fixtures: versions, external effects, viewer), index.html rows, proposal (changelog v1.7, §2, §3.3, §4.5, §4.7 questions 2–6 decided, §5, §9 decisions 9–13) |

**Results**

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 104 pairs × 2 themes, 0 failing |
| `node tools/build-tokens.mjs --check` | up to date (7 new motion tokens) |
| `node tools/agent-page/check.mjs` | 102 PASS, 0 FAIL |
| `node tools/check-motion.mjs` | 37 PASS, 0 FAIL: computed animation/transition on open and on close for menu, container, ribbon, tabs, sheet + scrim, nav overlay + scrim, rail glide, side panel, step history, last-step line, select; exit < enter; focus/aria change before the exit ends; under `reducedMotion: reduce` all ≈ 0 ms, no glide, no copies |
| Keyboard (container) | ribbon reopens on the last tab with focus on it; Esc (on a tab or button) and × close and focus the ribbon; arrows/Home/End move + select; Esc in a text field doesn't close; each tab kept its field / message |
| Full capture (`--wide`) | 74 pages/states × 3 variants = 222 loads, animations off: axe **0**, overflow 390 **0**, external requests 0, JS errors 0, one h1; 296 PNGs |

**Remaining / open**

| # | Severity | Issue |
|---|---|---|
| 1 | Question | Runs, Versions and a node's settings still use the side panel (dock), not the right container. Fold them in as more tabs/views of the one container? |
| 2 | Low | Rail ↔ expanded: the column changes in one frame and the page glides; the sidebar background itself does not tween (by design: no width animation) |
| 3 | Low | Native `<select>` lists animate only where `appearance: base-select` is supported (Chromium); elsewhere the OS list opens unanimated |
| 4 | Info | Tabs need JS (no-JS shows the Edit tab, the default state); before v1.7 the switch was two links |
| 5 | Decision | Does the assistant need approval to *publish* an agent with no external tools (proposal §9, item 8)? |

Servers: all started by this round were stopped (8791–8794 and the capture's free port); 7788 untouched.

## Round v1.8 · 2026-12-13 — Runs, Versions and node settings in the right container; publishing always asks

**What changed**

| Area | Change |
|---|---|
| One right container, views | Everything beside the diagram is a view (`.oaf-dock__view`) of the one drawer with the edge ribbon: Use, the draft (Edit \| Try draft tabs), Runs, Versions, a run (back to Runs) and a node's read-only details. **One view per bar choice**, no extra tabs: the bar already is the view switch, and Runs/Versions as tabs inside would show the same choice twice. Each view has its own head (title or tabs, size toggle, ×); a view replacing another crossfades (`duration-swap`), the container stays put |
| Node → field | Nodes and facets are links into the container: editors get the Edit tab focused on the node's field (closed `<details>` open; the block is marked `[data-node-target]`; email.send + its recipient limit are one `[data-node-block]`). × / Esc return focus to the node; Esc also works from that field (not from a composer). Use and viewers get the node's details (`.oaf-dock__facts`; in Use, what it did in this run, back to Conversation) |
| Ribbon | named after what the container last showed (tab, else the view's `data-label`: "Edit", "Runs", "8:00 AM run", "email.send"); hidden until the container has shown something (agent-diagram on entry). `aria-current` in the bar follows the shown view (a run keeps Runs) and is absent before anything was shown |
| Removed | the side dock (grid column, resize separator, collapse toggle, `data-collapsed`, <960 sheet), the diagram's own `__panel`, keyframes `oaf-panel-in/out`, tokens `canvas.dock-width/-min/-max`, `canvas.dock-step`, `diagram.panel-width`. Old states keep working: agent-diagram `node-selected` / `run-trace` / new `viewer-node`, agent-anatomy `default` / `runs` / `versions` open the matching view (`data-open-states`, `data-view-states`, `data-state-target`) |
| Mobile < 600 | the same container and views in the bottom sheet; the handle bar carries the ribbon's label |
| Reduced motion (bug, also latent in v1.7) | the global `transition-duration: 0.01ms` left the drawer `visibility: hidden` for a frame, so focus could not move into it on open; now no transition at all on the drawer and inside it under reduce |
| Decision 8 (team) | the assistant always asks before publishing, external tools or not; draft edits never ask. builder.html: "Publish without asking" removed, the approval card says why; catalogue example with `.oaf-approval-dock__effects` ("Will be able to send email as Acme mail", one line per tool) |
| Generator | `lib.mjs`: `container({views})` replaces `dock()`, `views()` emits `data-drawer-view`/`-tab`, `diagram()` modes link/text; `screens.mjs` rewritten (FIELD map, `nodeViews`, `runsView`, `versionsView`, `draftView`); `data.mjs` viewer-node state |
| Docs | PATTERNS (agent page rows, publish approval row, swap motion), COMPONENTS (dock parts / retired, right container views, ribbon, "Added by round v1.8", ApprovalDock effects, diagram node modes), TOKENS §6d/§6f, CONTRIBUTING, index.html rows (+ viewer-node), components.html canvas section, proposal (status, changelog v1.8, §3.3, §3.5, §4.5, §4.7 question 1 + decided 7, §9 decisions 8 ✅ and 14) |

**Results**

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 104 pairs × 2 themes, 0 failing |
| `node tools/build-tokens.mjs --check` | tokens up to date (263) |
| `node tools/agent-page/check.mjs` | 133 PASS, 0 FAIL |
| `node tools/check-motion.mjs` | 40 PASS, 0 FAIL (section 7 now: node opens the container + diagram glides, Runs crossfades inside, Esc slides out faster; instant under reduce) |
| Keyboard (Playwright, in check.mjs) | node Enter → container on Edit, focus `c4-t-email`; Esc → focus back on `d1-n-email`, ribbon "Edit"; facet → `c4-model`, × → back to the facet; node in closed Advanced opens it; bar Runs → Runs view (aria-current); Esc → ribbon "Runs", Enter reopens Runs; run → run view, back → Runs; viewer node → details, Esc → node, ribbon "web_search"; Use node → details + back to conversation; mobile outline row → sheet on its field, Esc → row |
| Full capture (`--wide`) | 75 pages/states × 3 variants = 225 loads: axe **0**, overflow 390 **0**, external requests 0, JS errors 0, one h1 |

Shots reviewed: agent-diagram node-selected (desktop + mobile: form scrolled to the marked email block), viewer-node (fix: the mono tool name in a detail title now inherits the title size), run-trace (back arrow, Runs current), agent-anatomy runs.

**Remaining / open**

| # | Severity | Issue |
|---|---|---|
| 1 | Question | A clicked node only marks its field; it does not keep the `selected` border on the diagram (only `?state=node-selected` / `viewer-node` show it). Mark the node too while its field or details show? |
| 2 | Low | agent-diagram `?state=empty`: nodes link into the v3 form of the draft (the mock has one form); in the product they'd point at the empty draft's fields |
| 3 | Info | Use / Edit in the bar cross mockup files when the page lacks that view (agent-diagram has no Use view); in the product all views share one page |
| 4 | Low | v1.7 items 2–4 still stand (rail background not tweened; `<select>` lists animate only with `base-select`; tabs need JS) |

Servers: all started by this round were stopped (8795, 8791, 8792 and the capture's free ports); 7788 untouched.

## Round v1.9 · 2026-12-13 — selected node in Edit, animated flow on the edges, more air in the diagram

**What changed**

| Area | Change |
|---|---|
| Selected node (feedback 1) | A node opened from the diagram (click / Enter), in Edit as in the read-only views, keeps the selected look while its field or details show: `aria-current="true"` on its link and on its outline twin (same `href`), styled like `data-status="selected"`. Clears on ×/Esc, when the container shows another view (Runs, Versions, back to the conversation) or when another node is chosen. One selection at a time: a picked node takes over from a state's own `data-status="selected"` (agent-edit's Instructions facet). `aria-current` rather than `aria-selected`: the nodes are links into the container, not listbox options |
| Edges (feedback 2) | The connectors are SVG paths now (`svg.oaf-diagram__edges`, `aria-hidden`), one per edge between adjacent stages, each ending in an **arrowhead** on the next node's border, bending at a bus in the middle of the gap. They are drawn by mock.js from the nodes' boxes and redrawn on resize, state change and font load. Without JS and when stacked below 960 px, the CSS connectors stay. Hover / focus / selection: the node's incoming and outgoing edges get a slow dash flow (stroke-dashoffset, ~13 px/s, source → target) and the others dim slightly (still ≥ 3:1). Runs: `data-flow-by-state` (generator `data.flow`, builder by hand). Edges a state adds draw themselves in step order (`duration-slow`, staggered `duration-slow`); the edge the run is on now flows; taken edges stay highlighted and still; the edge into a failed node is red, static, and painted under the path so the shared trunk keeps the path colour. Removed nodes (draft changes) get dashed edges. Idle edges never move. The flow pauses while the tab is hidden; under reduced motion it is a static 2 px stroke + arrowheads, with no flow and no draw-in. No draw-in on page load (a run state opened by URL is already drawn) |
| Direction (decided) | One direction, the data direction, with no call-and-return arrows: inputs → agent → capabilities → output. Five return heads on the agent's bus would read as two-way traffic and double the gap; the return is told by the run steps and the outline. Output edges leave from the capabilities column (adjacent stages only, no edge crosses a column) |
| More air (feedback 3) | `link-gap` 32 → **64**, `-compact` 24 → **48**, `-tight` 16 → **32**, `node-gap` 12 → **20** px. 960–1279 px: `canvas.panel-width-tight` 360 → **320** px, so 960 px no longer breaks “Conversation” mid-word. Beside the **wide** container (640 px) the stages take the tight gap and the 112 px column minimum (it overflowed by 20 px at 1440 otherwise) |
| Tokens (new) | `diagram.edge-color-dim` / `-active` / `-failed`, `edge-width-active`, `edge-head`, `edge-radius`, `edge-dash`, `edge-dash-gap`, `edge-flow-duration` (900 ms loop), `edge-draw-duration`, `edge-draw-stagger` (274 tokens) |
| Outline | `p.oaf-diagram-outline__flow`: “The flow goes in this order: an input starts the agent, the agent uses its capabilities, and the answer goes to the output.” |
| Docs | TOKENS §6b (edge table), §6d, §6f (edges row + loop rule); COMPONENTS (connectors, tight range, `selected` row, new “Added by round v1.9”: Diagram edges + Selected node); PATTERNS (agent page rows, motion rows); CONTRIBUTING (§4 `data-node` / `data-flow-by-state`); mock.js header; components.html Canvas (two live samples: selected node, failed run path); proposal (status, changelog v1.9, §4.7 “Líneas (v1.9)”, selected node, a11y, decided question 8) |
| Demo | `shots/agent-diagram-run-trace-flow.webm` (1440 × 900, ~12 s: Runs → 8:00 AM run draws its path in order → web_search and the agent pointed at, edges flowing) and `shots/agent-diagram-run-trace-flow-strip.png` (frames at 0.12 / 0.33 / 0.9 s, pinned with the Web Animations API) |

**Results**

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 110 pairs × 2 themes, 0 failing (new: edge dim / active / failed on page and surface) |
| `node tools/build-tokens.mjs --check` | tokens up to date (274) |
| `node tools/agent-page/check.mjs` | 164 PASS, 0 FAIL. New section 11: SVG edges at 960 / 1024 / 1279 / 1440 / 1920 (agent-diagram, draft-changes, run-trace, agent-edit, agent-use, builder, agent-anatomy): every edge has line + flow + head, the tip on the node border (±1.5 px) with a straight run before it, left to right, every node reached, no horizontal scroll; run-trace and Use/builder path states; removed edges dashed; the selected node in agent-diagram and agent-edit (aria-current on node + outline twin, accent border, its edges active, one selection at a time, moves with another node, clears on Esc / × / Runs); Use details select and back clears; node-selected state; no layer below 960; gaps 64 / 20 px |
| `node tools/check-motion.mjs` | 62 PASS, 0 FAIL. New section 10 in both passes: idle edges static with arrowheads; hover / keyboard focus / selection flow (`oaf-edge-flow` 900 ms), others dim and still; pointer leaves → idle; tab hidden → paused, visible → running; Runs → run draws sched → know → search at +0 / +0.2 / +0.4 s, failed edge never animates; afterwards the path is static 2 px; Use working: the live edge flows; Use `?demo=timeline` draws edges as the run reaches them; builder test run. Reduced: highlighted static 2 px, nothing draws or flows |
| Full capture (`--wide`) | 75 pages/states × 3 variants = 225 loads: axe **0**, overflow 390 **0**, external requests 0, JS errors 0, one h1 (animations frozen: reduced motion) |

Shots reviewed: agent-diagram run-trace (1440, 960, 1024: path in the accent, red branch only into email.send), node-selected 1920 (selected node + static highlighted edges), agent-edit 1024 after clicking web_search (fix: two selections → one), agent-use done wide light (fix: the 640 px container no longer pushes the diagram off-centre), components.html canvas samples, the flow strip. Fixes during the round: the failed edge first painted over the shared trunk (now drawn under the path); the pause rule lost on specificity to the flow shorthand.

**Remaining / open**

| # | Severity | Issue |
|---|---|---|
| 1 | Question | Capability → output edges: every capability links to every output (as the old buses did), so pointing at `files.list` also lights its output edges, although only the agent writes the output. The alternative, agent → output routed around the capabilities column, would cross a column. Keep it as is? |
| 2 | Low | In agent-edit's default state the Instructions facet is `selected` by the state, so the agent's ~9 edges flow from page load (a state loop, like a Working spinner; static under reduced motion). Calm but busy: should a state's mark (not a click) highlight edges? |
| 3 | Low | The no-JS fallback keeps the v1.8 CSS connectors (one chevron per stage, not per node); the product's diagram component would always render the SVG |
| 4 | Info | The edge geometry is measured in the browser (ResizeObserver); in oaf-ui it belongs in the diagram component, with the same tokens and data (`data-node`, flow spec from the run's steps) |
| 5 | Low | v1.8 items 2–4 and v1.7 items 2–4 still stand |

Servers: all started by this round were stopped (8796, 8791, 8792 and the capture's free ports); 7788 untouched.

## Round v1.10 · 2026-12-13 — outputs leave the agent; lines move only for a person or a run

**What changed**

| Area | Change |
|---|---|
| Edge topology (team decision 1) | Capabilities connect **only to the agent**. The output edges start at the agent (`agent>format`, `agent>dest`); the capability → output edges are gone. Hovering a capability lights only agent → it; hovering an output lights only agent → it; the agent still lights all of its edges (inputs, capabilities, outputs) |
| Route | mock.js `drawEdges`: agent → output leaves the agent's right border **level with its name** (head row; well above the centre where the capability edges leave), climbs a lane of its own half way between the agent and the capability bus, crosses **above the capabilities column** (`edge-head` + `edge-radius` above its title), comes down the middle of the gap before the output and enters each output with the arrowhead on its border. Outputs share the trunk and split at their bus. New `roundedPath()` (bends at `edge-radius`, shorter where a segment is short). Inputs → agent and agent → capability unchanged |
| Run paths | Generator `data.mjs`: the answer step is `agent>format*,agent>dest*` (writing) and `agent>format,agent>dest` (done); run-trace (fails at email.send) and builder test unchanged (they never reach the output). Outline sentence unchanged and still correct (“… the agent uses its capabilities, and the answer goes to the output”) |
| Animation trigger (team decision 2) | Only a person (hover, focus, a click / Enter that chooses a node) or a run moves a line. A state's own `data-status="selected"` (agent-edit's Instructions facet, components.html sample) and the `aria-current` a state opens on (agent-diagram `node-selected`, `viewer-node`) keep the selected look and leave the edges idle; picks carry `user: true/false` in mock.js. The first paint of a state no longer fades the edge colour either (`html[data-edges-settling]` until load + 2 frames, `transition: none`) |
| Docs | COMPONENTS (connectors, Diagram edges: topology, new “Agent → output route”, direction, `active` row, motion budget, selected node); PATTERNS (how the parts connect, chosen node, new row “A state pre-selects a node”); TOKENS (§6b table, §6f edges row, page-load rule) + tokens.json descriptions of `link-gap`, `edge-color-dim`/`-active`, `edge-radius` (rebuilt, still 274 tokens, no value changed); CONTRIBUTING §4; mock.js header; components.css edge comment; components.html Canvas text + sample caption; proposal (status, changelog line, §4.7 “Líneas”, Usar path, decided question 8) |
| Demo | `shots/agent-diagram-run-trace-flow.webm` re-recorded (1440 × 900, ~13 s: Runs → the 8:00 AM run draws its path → pointing at web_search (one edge), the agent (all its edges, the output route over the capabilities), Replies to the sender (one edge)); strip re-shot at 0.12 / 0.33 / 0.9 s (Web Animations API), the output route visible above the capabilities, dim (not reached) |

**Results**

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 110 pairs × 2 themes, 0 failing |
| `node tools/build-tokens.mjs --check` | tokens up to date (274) |
| `node tools/agent-page/check.mjs` | **198 PASS, 0 FAIL**. Section 11 extended: 19 page/width cases (1440, 1920, 1024, 960; agent-diagram default / draft-changes / empty / run-trace / node-selected, agent-edit, agent-use done and working, **wide container** at 960 / 1024 / 1440 / 1920, builder testing and published, agent-anatomy): no capability → output edge, agent → every output drawn, **no edge crosses a node, an “Add” slot or a column title** (path sampled every 2 px), the output trunk never within 2 px of an agent → capability line, arrowhead tips on the node border, no horizontal scroll. New: Use done / writing end agent → output (`run` / `live`); hover files.list → only `agent>files`, hover Replies → only `agent>dest`; node-selected: marked, no active edge until clicked, then `agent>email` active; agent-edit default: Instructions selected, no edge highlighted |
| `node tools/check-motion.mjs` | **68 PASS, 0 FAIL**. New in both passes: on load, every state of agent-diagram, agent-edit, agent-use, agent-anatomy, builder and components (36 screen states): no edge animation or transition except the `oaf-edge-flow` of a live run's edge; agent-edit default all edges idle and still; node-selected still until clicked, then the one edge flows (reduced: static highlight). Selected node from a click: 1 active edge (was 3) |
| Full capture (`--wide`) | 75 pages/states × 3 variants = 225 loads: axe **0**, overflow 390 **0**, external requests 0, JS errors 0, one h1 everywhere |

Shots reviewed: agent-diagram 1440 hovering Replies to the sender (only its line, the rest dim), agent-diagram 1920 idle, agent-edit 960 (tight, container open: route clear of the two-row bar), agent-use done 1440 wide container and done light (answer path agent → both outputs in the accent), agent-diagram empty (route still around the “Add” slots), builder diagram-review (one capability), the flow strip. Fixes during the round: the first paint of a state faded edge colours on load (caught by the new on-load sweep; now `data-edges-settling`).

**Decisions**

- **Over, not under** the capabilities column: shorter (the agent and the outputs sit high in their columns), clear of the “Add capability” slot and the “View as list” switch. The line passes above the column title.
- **Exit level with the agent's name**, not its centre: the capability edges keep the centre, so the two fans never share a stroke; the lane sits half way between the agent and the capability bus (16 px from each at 64 px gap, 8 px at the tight 32 px gap).
- **A state's mark leaves edges idle** (not a static highlight): the selected node already says it; nine static accent lines around the agent would read as a run.
- Empty diagram (0 capabilities): the route still goes around the column, for one rule everywhere. *(Superseded by the follow-up below: it now goes straight.)*

**Remaining / open**

| # | Severity | Issue |
|---|---|---|
| 1 | Question | With few capabilities (builder, 1 node) the route over the column is long for what it joins; a straight agent → output line would be cleaner when the column has room below the agent's name. Keep one rule, or go straight when nothing is in the way? |
| 2 | Low | At 960 px the route runs ~16 px below the two-row floating bar; fine at 900 px tall, but on short viewports the diagram top could meet the bar (not checked under 900 px) |
| 3 | Low | No-JS fallback: the CSS connectors still join capabilities → output (v1.8 buses); the product component would always render the SVG (v1.9 item 3) |
| 4 | Info | In oaf-ui the route belongs in the diagram component (same tokens, same lanes); a capability → output data path (e.g. a tool that writes a file as the output) would need a different edge kind if it ever exists |
| 5 | Low | v1.9 items 3–5 still stand; v1.9 items 1–2 are resolved by this round |

Servers: all started by this round were stopped (8803, 8804, 8792, the agent-page check's and the capture's ports); 7788 untouched.

### Round v1.10 follow-up · 2026-12-13 — straight output lines when nothing is in the way; record-flow tool

| Area | Change |
|---|---|
| Route | mock.js: agent → output runs **straight** across the capabilities column (one bend in the gap before the output) when no title, node or “Add” slot of that column and not the capability bus lies within `edge-head` + `edge-radius` of the height it leaves the agent; otherwise it goes around, over the column (as before). Straight now: builder (all states: one capability below the agent's name) and the empty diagram; around: every Daily news v3 / v4-draft view. Answers v1.10 open question 1 |
| Checks | `check.mjs` 207 PASS (+9): asserts the route per case (builder diagram-review / published / testing at 1440 and 960, empty: straight; agent-diagram 1440 / 1920, agent-edit 960, agent-use wide 1024: around), still with no crossing or overlap |
| Tools | `tools/record-flow.mjs` (moved from a scratch script; own server on 8804, scratch in the OS temp folder, removed after) records the flow webm + strip; documented in CONTRIBUTING §8. `capture.mjs` no longer deletes `*-flow-strip.png` (the webm was never touched) |
| Results | lint ok · contrast 0 failing · tokens up to date · check-motion 68 PASS · full capture `--wide` 225 loads: axe 0, overflow 0, strip and webm kept · builder, agent-diagram-empty and components shots re-shot (builder-diagram-review checked by eye) · webm + strip re-recorded with the new tool (run-trace unchanged: still around) |

Servers: all stopped (8803, 8804, 8792, check and capture ports); 7788 untouched.

## Round v1.11 · 2026-12-13 — one panel with tabs Chat, Edit, Runs, Versions; no floating bar; animation direction

**What changed**

| Area | Change |
|---|---|
| One panel with tabs (team decision 1) | The agent page's right panel is a real tablist **Chat · Edit · Runs · Versions** (`.oaf-dock__tabs`, `button.oaf-tab[role=tab]` + `.oaf-dock__panel[role=tabpanel]`, roving tabindex, ←/→ wrap, Home/End; all panels mounted so each keeps its state). Drill-ins are views inside their tab (a run inside Runs; a node's read-only details inside Chat) with a back button. The bar's Use/Edit/Runs/Versions and the draft's Edit \| Try draft are gone. × / Esc close the whole panel from any tab; the ribbon is named after the last tab and reopens it; **the panel is closed on entry** (agent-diagram, agent-anatomy), the ribbon “Chat” shows from entry. Shortcuts **Alt+Shift+C / E / R / V** (builder: A), on `e.code`, never in a text field, modal or open nav; `aria-keyshortcuts` on tabs and ribbon |
| Chat | Replaces Use and Try draft. Editors: “Published v3 \| Draft” radio group at its top (`data-remember="oaf.chatTarget"`, each target its own pane/conversation); the composer says “To: Published v3” / “To: Draft”; Draft composer border = new token `component.composer.border-draft` (= `color.warning`, non-text contrast checked). Entering Chat from Edit with unpublished changes (agent-edit) shows a suggestion line with “Send to Draft”; it never switches by itself. Viewers: no selector |
| Permissions | Use-only viewers (agent-use/anatomy `?role=viewer`, agent-diagram `viewer`, `viewer-node`) see only **Chat and Runs** (their own runs: “Your runs”); Edit and Versions are `hidden` (absent), arrows and shortcuts skip them, a hidden selected tab hands over to the first shown |
| Nodes | Editors: a node opens Edit on its field and stays `aria-current`; viewers: its details inside Chat. Generator fix: the details' back button now targets the Chat view (it pointed at a non-existent id) |
| Widths | 440 px icon + label tabs; 960–1279 px (320 px) icon-only tabs with a tooltip on hover/focus (label = accessible name); the ribbon is icon-only there too. New token `component.canvas.ribbon-room` (112 px): while the panel is closed the stage keeps it at both ends, so the ribbon (now present on entry) never covers a node (it covered “Replies to the sender” at 1280) |
| Bar (team decision 2) | Floating bar reduced to an **identity chip** `header.oaf-canvas__chip` (h1 name · status/version · autosave · Publish · ⋯); no back (nav drawer + browser), no view switch. `?variant=` on agent-diagram and agent-edit (`<meta name="oaf-variants" content="chip panel none">`, mock bar “Variant” row, `data-variants`, `data-look-by-variant`): **chip** (default) · **panel** (chip = name + status; autosave, Publish, ⋯ in `.oaf-dock__identity` in the panel head) · **none** (chip visually hidden, its h1 kept for AT; everything in the panel head). At 960–1279 the chip now clears the floating nav button (it overlapped by the tight gutter) |
| Builder | Same panel with **Assistant · Edit**, open on Assistant; nodes and outline rows are links to a small hand-written Edit form (`#c5-e-*`); ⋯ “Edit by hand” opens the Edit tab (`data-drawer-tab`). No Runs/Versions (a never-published draft has none; its tries are in the assistant thread), no Chat (would duplicate the assistant's try) |
| Direction (team decision 3) | Fixed: `.oaf-menu--up` used the downward pop (now starts below, `--_pop-y`), the rail's account menu (opens to the right) now grows from the left (`--_pop-x`); the ribbon arrived moving left while its panel left to the right (now `oaf-ribbon-in` from −x; `oaf-ribbon-out` moving left as the panel arrives, via `[data-leaving]`); the mobile handle bar rose while the sheet fell (now `oaf-ribbon-down-in` / `oaf-ribbon-up-out`). Already right and now asserted: panel, nav drawer, bottom sheet. The panel moves with `translate` (was `transform`) |
| mock.js | Variants; tab-model panel section (`currentView` per tab panel, `showView` selects the owning tab, `openTab`, shortcuts, Chat target + suggestion, ribbon leaving); hidden tabs skipped by arrows; **bug fixed**: `ghost()` copies of a tab panel kept the radios' `name` and stole `checked` from the real Chat target |
| Generator | `lib.mjs`: `chip()`, `identityRow()`, `panel()` (replace `bar()`, `views()`, `container()`), `variants()`; `screens.mjs` rewritten for the four screens |
| Checks | `check.mjs` rewritten for tabs (ARIA wiring, roving tabindex, arrows/Home/End/wrap, Esc from every tab, ribbon name + reopen, shortcuts incl. not-in-a-text-field, each tab keeps state, Chat target remembered + border token + “To: Draft”, suggestion only from Edit, viewer Chat\|Runs + skip + own runs, closed on entry + off-screen + `visibility:hidden`, node → Edit, run path + full-page link, builder Assistant\|Edit, mobile sheet with 4 tabs). `check-motion.mjs`: new section 11 samples translate/transform at the start and end of each open and close (panel, ribbon both ways, nav drawer, menus down/up/rail, bottom sheet, handle bar) and asserts the direction; reduced motion: no moving animation. `capture.mjs`: variants `-h700` (1440×700) and `-h800` (1280×800) with axe and a fit check (canvas pages: composer, panel head, chip, approval actions, ribbon inside the viewport height), `variant` in shot names. `record-flow.mjs`: opens Runs with Alt+Shift+R; the strip page is as wide as its frames (the last frame was clipped by ~10 px) |
| Docs | PATTERNS (agent page table rewritten, v1.7 reversal, Motion direction row, glossary: Chat), COMPONENTS (Tabs, Composer, Canvas page + chip + variants, Dock parts + Chat target, Right panel, Ribbon, v1.8/v1.9 pieces), TOKENS §6d/§6e/§6f, CONTRIBUTING §4/§5/§7/§8, components.html (Canvas text, motion sample), index.html (descriptions, variant links, chat-draft states), proposal (status, changelog line, §4.1, §4.5 incl. the 5-line bar justification, §4.7, §7, §9 decisions 15–17; v1.7 “Use stays separate” recorded as reversed) |

**Results**

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 112 pairs × 2 themes, 0 failing (new pair: `composer.border-draft` on `bg-surface` / `bg-page`) |
| `node tools/build-tokens.mjs --check` | tokens up to date (276: + `composer.border-draft`, `canvas.ribbon-room`) |
| `node tools/agent-page/check.mjs` | **232 PASS, 0 FAIL** |
| `node tools/check-motion.mjs` | **102 PASS, 0 FAIL** (both passes; 15 direction asserts per pass: panel close → right, open → left; ribbon arrives → right, leaves → left; nav drawer open → right, close → left; menu below open ↓ close ↑; `--up` open ↑ close ↓; rail open → close ←; bottom sheet close ↓ open ↑; handle bar arrives ↓ leaves ↑; reduced motion: nothing moves) |
| Full capture | 79 pages/states × 5 variants (dark, light, 390 mobile, **1440×700**, **1280×800**) = 395 loads: axe **0**, overflow 390 **0**, fit at 700 / 800 **0 cut**, external requests 0, JS errors 0, one h1 everywhere (incl. `?variant=panel` / `none`) |
| `node tools/record-flow.mjs` | webm (1440×900, ~13 s, Runs via Alt+Shift+R) + strip (2950×842, three full frames) re-recorded |

Shots reviewed by eye: agent-diagram entry (closed, ribbon “Chat”), at 960 / 1280 / 1440; agent-edit default, `?variant=panel`, `?variant=none`, `?state=try` (Draft border, “To: Draft”), 1100 (icon-only tabs), mobile try (sheet with 4 tabs, chip wrapped); agent-use needs-you 1440×700 and mobile; agent-use done viewer (Chat \| Runs); agent-diagram viewer-node light; agent-anatomy runs light; builder 1440, 1440×700, mobile; the flow strip. Fixes during the round: ribbon over a node at 1280 (→ `ribbon-room`), chip under the nav button at 960–1279, diagram scroll at 960 with the ribbon (→ icon-only ribbon), segmented target wrapping on mobile, ghost radios stealing `checked`, details back button id, the fit check flagging the scrolling components catalogue (→ canvas pages only), clipped last strip frame.

**Decisions**

- **Bar: `chip` is the default** (5-line justification in proposal §4.5): the panel starts closed, so status, save state and Publish must live on the canvas; one visible h1 in a stable place; the chip wraps on mobile; back and views already exist elsewhere. Options under review: `agent-edit.html?variant=panel`, `agent-edit.html?variant=none`, `agent-diagram.html?state=draft-changes&variant=panel`, `…&variant=none`.
- **Builder: Assistant · Edit**, open on Assistant (no Runs/Versions before a first publish; no Chat, which would duplicate the assistant's try).
- **Ribbon from entry** (reverses v1.8 “no ribbon until something was shown”): with the view buttons gone it is the only visible opener besides nodes and shortcuts.
- **Shortcuts Alt+Shift+letter**: free in the four browsers and the main screen readers, mnemonic, never fired from a text field.
- **Draft border = `color.warning`** (already the “unpublished changes” tone), always with the words “To: Draft”.
- v1.7 “Use stays separate” **reversed** (recorded in PATTERNS, COMPONENTS, proposal §4.5 and §9 #15).

**Remaining / open**

| # | Severity | Issue |
|---|---|---|
| 1 | Question | Bar variant: confirm `chip` over `panel` / `none` in review |
| 2 | Question | Should the Chat target default to Draft for someone who is editing (unpublished changes) instead of only suggesting it? |
| 3 | Low | Alt+Shift+letter may clash with a few keyboard-layout switchers (Windows Alt+Shift switches the input language when pressed alone); the letter is required, so it works, but worth a user test |
| 4 | Low | Builder Edit form is a hand-written subset (name, instructions, model, tools, memory, triggers, limits, format); the product would reuse the full form |
| 5 | Info | Tooltips of icon-only tabs (960–1279) are CSS-only (hover / focus-visible); Esc closes the panel rather than dismissing only the tooltip (acceptable: the tooltip is never the only name) |

Servers: all started by this round were stopped (check 8791, check-motion 8792, record-flow 8804, scratch previews 8811 / 8812, capture's free ports); 7788 untouched.

## Round v1.12 · 2026-12-13 — identity and Publish in the panel head; the panel starts open

**What changed**

| Area | Change |
|---|---|
| Panel variant adopted (team decision 1) | The identity chip `header.oaf-canvas__chip` and the `?variant=chip\|panel\|none` options are gone (old URLs load the same page; mock.js keeps the generic `?variant=` hook, unused). **The panel head is the page header** (`.oaf-dock__identity`): row 1 the h1 (agent name, display font) with the save state under it, Publish (the one primary, only with something to publish), ⋯, Wide panel, ×; row 2 the status/version badges; then the tabs Chat · Edit · Runs · Versions. The panel comes first in the DOM (h1 first heading; Tab reaches Publish before the diagram). On the canvas: only the nav button, “View as list” and, when closed, the ribbon. Canvas grid is one row; the stage starts below the floating nav button (≥ 600 px) |
| Open on entry (team decision 2) | agent-diagram and agent-anatomy enter with the panel **open on Chat** (agent-edit on Edit, agent-use on Chat). × / Esc close it; `?drawer=closed` shows the closed page. Leaving a state-driven view (`node-selected`, `run-trace`, `runs`, `versions`…) now returns to the tab's own view without closing the panel. Closed (≥ 600 px): the h1 stays in the accessibility tree (`visibility: visible`, visually hidden) |
| Ribbon flags | `.oaf-dock__flags` under the ribbon label: “Unpublished” (pencil, warning; agent-diagram `draft-changes`, agent-edit), “1 problem” (alert, danger; `problem`), “Needs you” (hand, warning; agent-use `needs-you`, builder `needs-you` / `diagram-review`). Icon + word; at 960–1279 icon-only. One sr-only phrase + an `aria-hidden` short word, so the ribbon's name reads “Chat (Unpublished changes)” (the first markup gave “Chat , Unpublished changes”). Ribbon is an inline grid (a flex-wrap version was 198 px wide and covered a node) |
| Mobile (< 600 px) | The closed sheet is a **peek**: exactly the identity (name, save state, Publish, ⋯, expand “Open Chat” with `aria-expanded`), measured by a ResizeObserver (`--_peek`); tabs/content hidden; no ribbon bar. `data-peek-on-entry` (agent-diagram, agent-anatomy) starts there; pages that name a tab or carry a conversation open expanded. ⋯ in the peek opens upward. × focuses the expand button |
| Builder | Same head: Daily news, Draft / Published v1, save state, Publish (→ `needs-you`, focuses Approve; hidden while the approval card is up and after publishing, so the card's Approve stays the one primary), ⋯ (Edit by hand, Discard draft) above Assistant · Edit. Ribbon flag “Needs you” |
| Widths (team decision 3) | Measured: row 1 ~300 px, row 2 ~290 px. Narrow **440** and wide **640** kept; tight (960–1279) **320 → 336 px**; `diagram.link-gap-tight` **32 → 24 px** to give the columns their 16 px back; `canvas.ribbon-room` **112 → 128 px** (the flag under the label). A first layout (Publish beside the badges) needed ~384 px at tight and broke words in the diagram at 960, so it was dropped |
| Tooling | New `tools/env.mjs`: Playwright modules from `OAF_UI_MODULES` (or the nearest `node_modules/@playwright/test` above the mockups), browsers from `PW_BROWSERS` / `PLAYWRIGHT_BROWSERS_PATH`, fonts from `FONTCONFIG_FILE` (`system` = host fonts); a missing one exits 2 with a message saying what to set. No host paths in any file; the `../walk` defaults are gone. capture, check-motion, agent-page/check and record-flow use it. capture creates `shots/` if missing (still git-ignored); its fit check now covers `.oaf-dock__identity` and Publish instead of the chip. check-motion reads a `calc()` translate from the box (the peek) |
| Checks extended | `check.mjs` section 12: header contents on 12 URLs (h1 = agent name inside the panel, status badges, save state, Publish where expected, ⋯, no chip, one h1), two-row head + diagram fit (no horizontal scroll, no stage/page overflow) at 960 / 1100 / 1279 / 1280 / 1440 / 1920, panel widths 440 / 640 / 336 / 336, `?variant=` harmless, ribbon flags and their accessible names; open on entry for diagram / anatomy / viewer / menu; mobile peek on entry, × → peek, expand → sheet. `check-motion.mjs`: “bottom sheet closes to its peek” (down), peek geometry, menu in the peek opens up / closes down, “rises from its peek” (up) |
| Docs | PATTERNS (agent page table: opening, chrome = panel head, closed + flags, publishing, builder, narrow screens, ribbon, widths; v1.11 “starts closed” + chip recorded as reversed; motion direction row), COMPONENTS (Canvas page, Identity, Right panel, Ribbon, retired list), TOKENS §6d (widths and the measurement) + §6f, token descriptions, CONTRIBUTING (env vars, checks), components.html, index.html (no variant links; closed / draft-changes closed / needs-you closed states), proposal (status, changelog “v1.12 — identidad y Publish en la cabecera del panel; el panel parte abierto”, §4.5 rewritten with the sketch, §9 decision 18, 16 marked superseded) |

**Results**

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 112 pairs × 2 themes, 0 failing |
| `node tools/build-tokens.mjs --check` | tokens up to date (276) |
| `node tools/agent-page/check.mjs` | **320 PASS, 0 FAIL** |
| `node tools/check-motion.mjs` | **104 PASS, 0 FAIL** (direction asserts incl. sheet → peek ↓ and peek → sheet ↑; reduced motion: nothing moves) |
| Full capture | 78 pages/states × 5 variants (dark, light, 390 mobile, 1440×700, 1280×800) = 390 loads: axe **0**, overflow 390 **0**, fit at 700 / 800 **0 cut**, external requests 0, JS errors 0, one h1 everywhere |
| `node tools/record-flow.mjs` | webm + strip re-recorded (panel already open; Alt+Shift+R switches to Runs) |
| Generator | `node tools/agent-page/screens.mjs` reproduces the four committed screens byte for byte |

Shots reviewed by eye: agent-diagram draft-changes (1440, open on Chat, two-row head), draft-changes closed 1280×800 (ribbon “Chat” + “Unpublished”, nothing covered), draft-changes mobile (peek: name, save, Publish, ⋯, expand), builder 1440×700 (approval card, Publish stepped aside), geometry at 960 / 1100 / 1279 / 1280 / 1440 / 1920 and the mobile expanded sheet; the flow strip.

**Decisions**

- Head layout: name + save state stacked, Publish + ⋯ + panel actions on row 1, badges on row 2 (the only layout that fits two rows at 336 px without starving the diagram).
- Peek on entry only where the agent page is the destination (agent-diagram, agent-anatomy); agent-edit, agent-use and the builder open the sheet expanded on mobile because the URL names a tab or a conversation.
- Builder Publish asks through the approval card, so it hides while the card is up (one primary) and after publishing.
- The closed panel keeps its h1 for screen readers instead of moving a heading onto the canvas.

**Remaining / open**

| # | Severity | Issue |
|---|---|---|
| 1 | Question | Builder: should Publish in the head publish directly (with the sheet's checks) rather than routing through the assistant's approval card? |
| 2 | Question | Mobile peek on entry for agent-use too, or keep the conversation expanded? |
| 3 | Low | Mobile: the taller head (two rows + tabs) leaves less room for the conversation in the expanded sheet; consider collapsing the badge row while scrolling |
| 4 | Low | Long agent names wrap within ~190 px at 440 (three or more lines for very long names push the tabs down); acceptable, but worth a test with real names |
| 5 | Info | The generic `?variant=` support stays in mock.js, unused by any screen |

Servers: all started by this round were stopped (scratch 8811; check, check-motion, capture and record-flow servers end with their tools; one capture server orphaned by an early crash on a missing `shots/` was killed and the crash fixed); 7788 untouched.

## Round v1.13 · 2026-12-13 — badges beside the menu; the nav button on a Menu ribbon; ribbons where the × is

**What changed**

| Area | Change |
|---|---|
| Panel head, a row saved | `.oaf-dock__identity` row 1 is now **h1 · status/version badges · ⋯ · wide · ×**; row 2 (`.oaf-dock__draft`, new) holds the save state (start) and Publish (end) and shows **only while there is a draft**. A published agent with nothing to publish: one row before the tabs (tabs at y 52 instead of 94 at 1440). Row 1 is top-aligned on one `control-md` line, so × never moves; the first badge and the name's first line are centred on that line |
| Name | Takes what row 1 leaves (at least `--oaf-canvas-name-min`, 96 px), wraps and **stops at two lines** (`line-clamp: 2`, ellipsis). Its full text stays the h1's content (accessible name) and its `title` (`data-title-from-text`: mock.js sets the title from the shown text per state). Measured: 186 px at 440, 278 px at 640, 114 px at 336, 149 px on a 390 px phone; “Daily news” stays on one line everywhere |
| Badges | Stacked and end-aligned in the narrow panels (440, 336, the sheet); side by side in the wide one (640, at 600–959 and ≥ 1280). “Unpublished changes” shows **“Unpublished”** (same word as the ribbon flag), with “ changes” sr-only and the whole phrase in its `title`, so the stacked badges leave ≥ 96 px for the name at 336 |
| Long-name state | `agent-diagram ?state=long-name` (fixture added to CONTRIBUTING): a 124-character name; gallery links `long-name`, `long-name wide`, `long-name open`; mobile.html frame |
| Menu ribbon | In immersive views the floating nav button is `button.oaf-shell-ribbon`: a tab on the **left** edge, menu icon + “Menu” + chevron, the mirror of the panel ribbon (surface, strong border without the edge side, radius on the open side, popover shadow, medium weight). Accessible name “Menu”. The generator swaps it in for `.oaf-shell-float` (`MENU_RIBBON` in lib.mjs); builder.html carries the same markup. Ordinary pages keep the floating button below 1024 px |
| One line for open and close | New `--oaf-shell-ribbon-top` (= `space.stack-sm`): the top of both ribbons, of the nav drawer's head (its padding-top) and of the panel head (its padding-top). Each is a `control-md` row with centred controls, so the Menu ribbon's icon = the drawer's × centre and the panel ribbon's icon = the panel's × centre (26 px at desktop, 30 px on a phone), and both ribbons sit at one height. The panel ribbon moved from the middle of the right edge to the top (`position: fixed`); its first grid row is `control-md` and its flags hang below it |
| Room | New `--oaf-shell-ribbon-room` (112 px from the edge); in immersive views `--oaf-shell-offset` = room − gutter, so “View diagram” (below 600 px) starts clear of the ribbon. `canvas.ribbon-room` (128 px) unchanged |
| Motion | The Menu ribbon travels **with** its drawer (decision 17): leaves moving right over `duration-exit` as the drawer arrives, comes back moving left over `duration-enter` after half the exit; no transition under reduced motion |
| Mobile | agent-use now enters as the **peek** (`peekOnEntry`, decided). The peek shows the ribbon's essentials as badges (`.oaf-dock__peek-flag`: “Needs you” in agent-use / builder, “1 problem” in agent-diagram), only while the sheet is closed, so it never hides a pending approval. `?drawer=open` (any `?drawer=`) starts the sheet expanded; mobile.html shows R1 on entry (peek) and expanded |
| Checks extended | `check.mjs`: badges on row 1 right of the name and left of ⋯ on 12 URLs, Publish on the draft row, no second row when there is no draft, at 960–1920; long name at 440 / 640 / 336 and 390 (peek and expanded): two lines, clamped, `title` and the h1's accessible name complete, × and badges unmoved vs the short name, no overflow; **ribbon ↔ × within 1 px** for both ribbons and the two ribbons level with each other, at 1440 / 1100 / 800 on five pages, plus Menu ↔ drawer × at 390; the Menu ribbon on every immersive page (one toggle, name “Menu”, no floating button), the floating button kept on agents.html at 800; agent-use enters as the peek with “Needs you”, and Esc on the drawer focuses “Menu”. `check-motion.mjs`: Menu ribbon durations (140 out / 200 back), direction (leaves → right, returns → left), reduced motion; the sheet-to-peek test now starts from `?drawer=open` |
| Docs | PATTERNS (shell row, agent page intro + chrome / closed / opening / narrow rows, “Changed in v1.13”, motion direction), COMPONENTS (shell, new “Menu ribbon”, canvas, Identity, Right panel, Ribbon), TOKENS §6c (ribbon-top, ribbon-room), §6d (name-min, widths), §6f (nav drawer row), token descriptions, CONTRIBUTING (immersive = Menu ribbon, `?drawer=open`, long-name fixture, checks), `_shell.html` comment, components.html, index.html, mobile.html, proposal (status, changelog “v1.13 — insignias junto al menú y el botón de navegación en una cinta "Menu"”, §4.5 sketch and text, §9 decision 19) |

**Results**

| Check | Result |
|---|---|
| `node tools/lint.mjs` | lint ok (15 files) |
| `node tools/check-contrast.mjs` | 112 pairs × 2 themes, 0 failing |
| `node tools/build-tokens.mjs --check` | tokens up to date (279) |
| `node tools/agent-page/check.mjs` | **394 PASS, 0 FAIL** |
| `node tools/check-motion.mjs` | **112 PASS, 0 FAIL** (incl. Menu ribbon ↔ drawer direction; reduced motion: nothing moves) |
| Full capture | 83 pages/states × 5 variants (dark, light, 390 mobile, 1440×700, 1280×800) = 415 loads: axe **0**, overflow 390 **0**, fit at 700 / 800 **0 cut**, external requests 0, JS errors 0, one h1 everywhere |
| `node tools/record-flow.mjs` | webm + strip re-recorded (the flow is unchanged; the recording now shows the Menu ribbon) |
| Generator | `node tools/agent-page/screens.mjs` reproduces the four committed screens byte for byte |

Shots reviewed by eye: agent-edit 1440 and 1280×800 (badges stacked beside ⋯, save state ··· Publish on row 2), agent-diagram 1440 published (one row), draft-changes closed 1440 and needs-you closed 1100 (ribbons at the top of each edge, nothing covered), 800 closed, nav open 1440 (the drawer's × on the ribbons' line), long-name 1440 / 1100 / wide light / 390 peek / 390 expanded, agent-use needs-you 390 (peek with “Needs you”).

**Decisions**

- Publish moved to the second row with the save state (the “draft row”), so the badges could take its place beside ⋯. No width fits Publish, two badges and a readable name in one row at 440 or 336.
- Badges stack in the narrow panels and sit side by side only in the wide one. A flex-wrap version shrank the badge box but left the space unused, and the name got only 96 px at 440.
- “Unpublished changes” is shortened to “Unpublished” on screen in the head, with the full phrase kept for screen readers and in the title. At full length the name got 64 px at 336.
- The Menu ribbon is only on immersive views; ordinary pages keep the floating button below 1024 px, because their page header is laid out beside it.
- The peek shows “Needs you” / “1 problem” badges, because agent-use now enters as the peek and a closed sheet must not hide a pending approval.
- The panel ribbon uses `position: fixed` at the shared top instead of a grid cell centred on the edge.

**Remaining / open**

| # | Severity | Issue |
|---|---|---|
| 1 | Question | With a draft at 440 / 336 the head is 20 px taller than in v1.12: the badges stack to 52 px and the draft row is 36 px. A published agent saves 42 px. Options: accept this, use a `--sm` Publish on the draft row (−8 px), or show only the version badge and move the changes into the draft row |
| 2 | Question | “Unpublished” as the visible word of the head badge (the full phrase is in its text and title): OK for the glossary, or should the full words show at 640? |
| 3 | Low | The long-name state changes only the head's h1; the diagram's agent node, the page `<title>` and “More actions for Daily news” keep “Daily news” |
| 4 | Low | Below 600 px the expanded sheet starts just under the Menu ribbon's line and covers the “View diagram” island, as it did in v1.12 |
| 5 | Info | QA v1.12 open items 3 and 4 are solved for a published agent (one row; the name stops at two lines everywhere). With a draft, the mobile head is still two rows (name/badges, save/Publish) |

Servers: every server this round started was stopped (scratch measurement server 8823 per run; check, check-motion, capture and record-flow servers end with their tools); 7788 untouched.
