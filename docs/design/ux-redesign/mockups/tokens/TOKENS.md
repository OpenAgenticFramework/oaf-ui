# OAF tokens

The design tokens of the OAF redesign. They are written for people and for LLMs that generate UI.
The source is `tokens.json` (W3C DTCG). `tokens.css` and the tables at the end of this file are
generated from it. **Never edit `tokens.css` by hand.**

```sh
node tools/build-tokens.mjs        # tokens.json -> tokens.css + reference tables below
node tools/check-contrast.mjs      # every allowed pair, both themes -> results table below (exit 1 on failure)
node tools/build-tokens.mjs --check  # CI: fails if tokens.css or a derived value is stale
node tools/lint.mjs                # screens/components: no raw values, no unknown tokens/classes/icons
```

## 1. Three layers

| Layer | Prefix | Example | Who may read it |
|---|---|---|---|
| Reference (primitives) | `--oaf-ref-*` | `--oaf-ref-gray-600`, `--oaf-ref-space-4` | only other tokens (this file) |
| Semantic | `--oaf-<family>-*` | `--oaf-color-fg-muted`, `--oaf-space-stack-md`, `--oaf-z-dialog` | components and screens |
| Component | `--oaf-<component>-*` | `--oaf-button-height-md`, `--oaf-run-status-failed-fg` | only that component's CSS |
| Brand | `--oaf-brand-*` | `--oaf-brand-accent` | an installation's override, nothing else |

Rules:

1. **A screen never reads `--oaf-ref-*`.** A component never invents a value. If a value is missing, add a
   semantic token to `tokens.json`, rebuild and document it. Do not write the value in place.
2. **No raw values** outside `tokens/`. That covers colours, px/rem/em, ms, and z-index numbers. Structural
   literals are allowed: `0`, `auto`, `none`, `100%` and other percentages, `1fr`, `vw`/`dvh` for layout,
   `currentColor`, unitless flex and ratio numbers. `tools/lint.mjs` enforces this.
3. **Colour never carries meaning alone.** Every status also has an icon and a word.
4. **One accent.** `color-accent` is only for the primary action, links, focus and the current or selected
   item, plus the "Working" run state. Never use it for decoration, headings or illustrations.

## 2. Themes

`<html data-theme="light|dark">`. Any element with `data-theme` re-themes its subtree, which is how the
catalogue shows both themes side by side. Theme-dependent values live in two blocks. Derived values
(`color-mix`, aliases of themed tokens, component colours) are redeclared on `:root, [data-theme]`, so they
are recomputed inside a themed subtree.

**Dark is the default theme (v1.5).** Every screen is written `<html data-theme="dark">` and mock.js falls back to
dark; light is `?theme=light` or the "Dark theme" checkbox in the drawer's account menu (checked by default). The
token blocks did not move (`:root` still holds the light values and `[data-theme=dark]` the dark ones), so a subtree can
still be re-themed. Contrast matters most in dark: `check-contrast.mjs` checks every declared pair in both themes, and
`tools/capture.mjs` runs axe (including `color-contrast`) on the dark 1440 and the dark 390 px shots first.

Mobile and touch (`max-width: 599px` or `pointer: coarse`) swap these values: `size-control-sm/md` and
`size-target-min` become 44 px, and `space-gutter` becomes 16 px.

Breakpoints are not tokens, because media queries cannot read variables. Always use these:
**mobile < 600 px · tablet < 960 px · desktop ≥ 960 px.**

## 3. Which colour on which background

Every colour token lists its allowed backgrounds in `tokens.json` (`$extensions.oaf.text` / `nonText`).
Those exact pairs are checked in both themes (section 7). **A pair that is not listed is not allowed.** If
you need one, add it to the JSON and re-run the check.

| On… | Text | Icons / control edges (≥ 3:1) |
|---|---|---|
| `bg-page`, `bg-surface`, `bg-subtle` | `fg`, `fg-muted`, `fg-subtle` (placeholder/meta), `accent` (links), status colours | `border-strong`, `accent`, `focus`, status colours |
| `bg-hover`, `bg-inset`, `bg-selected` | `fg`, `fg-muted` (`accent` on `bg-selected`) | `border-strong`, `focus` |
| `bg-active` | `fg` only | — |
| `accent` / `accent-hover` | `fg-on-accent` | — |
| `danger` / `danger-hover` | `fg-on-danger` | — |
| `success-bg`, `warning-bg`, `danger-bg`, `info-bg` | `fg` or the matching status colour | the matching status colour |
| `bg-disabled` | `fg-disabled` (exempt from contrast; always add a DisabledReason) | — |

`color-border` is decorative: card edges and dividers. Anything a user must find, such as an input,
checkbox or composer, uses `color-border-strong`.

## 4. Text roles

Use the pair of size and line for a role together, never one alone. In CSS that is
`font-size: var(--oaf-text-ui-size); line-height: var(--oaf-text-ui-line)`, or one of the `.oaf-text-*`
and `.oaf-h1`/`.oaf-h2` classes.

| Role | Size/line | Weight | Use | Don't use for |
|---|---|---|---|---|
| `caption` | 12/16 | regular, medium in badges | badges, meta, timestamps, keyboard hints | body copy, anything essential to read |
| `ui` | 14/20 | regular, medium for labels/buttons | **default app text**: controls, labels, tables, nav | long prose |
| `body` | 16/24 | regular | messages, agent answers, prose; inputs on mobile | dense tables |
| `title` | 18/26 | semibold | h2, dialog/sheet titles | the page title |
| `heading` | 22/28 | semibold | the page `h1` (one per view) | section titles |
| `display` | 28/34 | semibold | `h1` of first-use and empty or welcome views only | ordinary pages |

## 5. Run status (proposal §2)

`--oaf-run-status-<state>-{fg,bg,icon}`. State names follow the API. The UI label is the English one; Spanish is the translation (es label in parentheses for translators).

| API state | `data-status` | Label | Icon | Tone |
|---|---|---|---|---|
| `queued` | `queued` | Queued (es: En cola) | `clock` | neutral |
| `starting` | `starting` | Starting ("Starting…" before the id exists) (es: Preparando, Iniciando…) | `loader` (spins) | neutral |
| `running` | `running` | Working (es: Trabajando) | `loader` (spins) | accent |
| `waiting` | `waiting` | Needs you (es: Te necesita) | `hand` | info |
| `succeeded` | `succeeded` | Done (es: Lista) | `circle-check` | success |
| `failed` | `failed` | Failed (es: Falló) | `circle-x` | danger |
| `timed_out` | `timed-out` | Timed out (es: Tiempo agotado) | `clock-x` | warning |
| `cancelled` | `cancelled` | Cancelled (es: Cancelada) | `ban` | neutral |

## 6. Brand (proposal §6.5)

An installation may override **only** `--oaf-brand-accent`, `--oaf-brand-accent-dark`,
`--oaf-brand-radius-scale`, `--oaf-brand-font-sans` and `--oaf-brand-font-display`.

- `color-accent`, `accent-hover` (20 % toward `fg`), `bg-selected` (12 % accent on surface), `selection`
  (30 %) and `focus` all derive from the brand accent through `color-mix`, so one override recolours the
  family.
- `fg-on-accent` stays white in light and near-black in dark. A brand accent must reach 4.5:1 against it
  and against `bg-surface` / `bg-page`: re-run `check-contrast.mjs` with the new value. The app does the
  same at load time.
- The brand never touches neutrals, status colours or danger.
- Preview any accent in a mockup with `?accent=%23RRGGBB&accent-dark=%23RRGGBB`.

## 6b. Diagram (added by the diagram round)

`component.diagram` (`--oaf-diagram-*`) is read only by `.oaf-diagram*` in components.css: `link-gap` (gap between
stages, where connectors are drawn; `link-gap-compact` in the builder pane or next to an open panel), `node-gap`,
`node-padding`, `node-radius`, `icon-tile` (fixed 28 px, does not grow on touch), `link-width`, `panel-width` (360 px side
panel), **`node-width-min` / `node-width-max` / `node-width-max-agent`** (v1.5: 160 / 264 / 304 px; a node takes its
content's width within that range and wraps at the max; a column is as wide as its widest node; never stretch nodes to
fill the canvas), and `link-color` (= `border-strong`, checked ≥ 3:1 on `bg-page` and `bg-surface`, because connectors carry the
flow). Node states reuse semantic colours (`success`, `warning`, `danger`, `info`, `accent` for "being built now" and
"selected"), always with a word next to them. Screens never read these tokens; they compose the component.

**v1.9 — edges and more air.** The connectors are SVG paths (COMPONENTS.md "Diagram edges"), so they get their own
tokens, read only by `.oaf-diagram__edge*` (and the edge layer in mock.js for the two raw px values):

| Token | Value | For |
|---|---|---|
| `link-gap` · `-compact` · `-tight` | 64 · 48 · 32 px (were 32 · 24 · 16) | the gap between stages: room for a visible arrowhead and a straight run before every node, also at 960–1279 px |
| `node-gap` | 20 px (was 12) | between the nodes of one column, so the edges fanning into it read apart |
| `link-color` · `link-width` | `border-strong` · 1 px | idle edge (≥ 3:1 on `bg-page`/`bg-surface`) |
| `edge-color-dim` | gray 400 light / 500 dark | an edge stepping back (not touching the pointed / chosen node, or off a run's path); still ≥ 3:1 |
| `edge-color-active` | `accent` | the edges of the hovered, focused or chosen node (v1.10: chosen by a person; a state's selected mark leaves its edges idle), and a run's path |
| `edge-color-failed` | `danger` | the edge into the node where a run failed; never animated |
| `edge-width-active` | `border.width-strong` (2 px) | highlighted, run and failed strokes, and the flow dashes |
| `edge-head` · `edge-radius` | 6 · 6 px (raw: the edge layer reads them) | arrowhead length (its half height is ¾ of it) · the bends at the bus and around the capabilities column; v1.10: the agent → output edges pass `edge-head` + `edge-radius` above the capabilities column's title |
| `edge-dash` · `edge-dash-gap` | 4 · 8 px | the moving dashes of the flow |
| `edge-flow-duration` | 900 ms | one flow cycle (dash + gap = 12 px): ≈ 13 px/s, linear, infinite; a loop like `duration-loop` |
| `edge-draw-duration` · `edge-draw-stagger` | `duration-slow` · `duration-slow` | a run edge drawing itself, and the delay between two in step order |

The contrast table checks the three new colours (non-text, ≥ 3:1, both themes).

## 6c. Shell (added by the shell round)

`component.shell` (`--oaf-shell-*`) is read only by the app shell in components.css: `drawer-width` (232 px,
expanded and overlay; overlay caps at 85vw), `rail-width` (56 px, icons only), `float-inset` (top distance of the
floating menu button), `tooltip-gap` (rail item to its tooltip). `layout-list` (1040 px) is the fourth page layout,
for collection pages. components.css also defines **`--oaf-shell-offset`** on `.oaf-app`: zero while the drawer is
docked, the floating button's width + gap in overlay and immersive modes. Screens may read it to keep their first
line clear of the floating button; they never read the other shell tokens.

**v1.13, the Menu ribbon and one line for open and close.** **`ribbon-top`** (= `space.stack-sm`) is the top of every
edge ribbon (the Menu ribbon on the left edge, `.oaf-shell-ribbon`; the right panel's ribbon, `.oaf-dock__handle`) and
of the close row of the container each one opens (the nav drawer's head with its ×, the panel head's first row with its
×). Each of those is `size.control-md` tall with its controls centred, so a ribbon's icon and the × it turns into share
one centre line, and the two ribbons sit at the same height: open and close in the same place, no number in any screen.
**`ribbon-room`** (112 px) is the room, from the left edge, the Menu ribbon keeps beside it; in immersive views
`--oaf-shell-offset` = `ribbon-room` − the gutter (the ribbon is flush to the edge). `float-inset` now serves only the
floating button of ordinary pages below 1024 px.

The shell has its own breakpoint, **1024 px** (docked drawer at or above it, overlay below). It is used only in
components.css; screens keep 600 / 960.

## 6d. Canvas and the right panel (added by the agent page round, phase 2a; v1.8; v1.11; v1.12)

`component.canvas` (`--oaf-canvas-*`) is read only by `.oaf-canvas*` and `.oaf-dock*` in components.css:
**`drawer-width` / `drawer-width-wide`** (440 / 640 px, the ONE right panel narrow and wide, v1.11 with tabs Chat · Edit
· Runs · Versions (the builder: Assistant · Edit); at 440 the tabs show icon + label; the stage pads its end by the open
panel's width, so the diagram stays centred beside it), `panel-width-tight` (v1.12: 336 px, was 320, from 960 to 1279
px; v1.11: the tabs go icon-only there, each with a tooltip and its label as the accessible name) and `gutter-tight`
(960–1279 px), **`ribbon-room`** (v1.11; v1.12: 128 px, was 112: while the panel is closed its ribbon stays on the right
edge with a flag under its name, so the stage keeps this room at BOTH ends: the ribbon never covers a node and the
diagram stays centred; from 960 to 1279 px the ribbon and its flags are icon-only and the room is a control's width),
and `dot-gap` (the decorative dot grid; it uses `color.border`, never carries meaning, and needs no contrast). The panel
lies over the canvas from the right edge, full height, with a start border. Below 600 px it becomes a bottom sheet and
these widths are not used.

**v1.13 (a row saved).** Row 1 of the head is now the h1, the status / version badges, ⋯, wide and ×; row 2, only
with a draft, the save state and Publish. **`name-min`** (96 px) is the least the name keeps on row 1; it grows into what
is left and stops at two lines (line clamp, ellipsis; title and accessible name keep the whole name). The badges stack
(end-aligned) in the narrow panels and sit side by side in the wide one; “Unpublished changes” shows “Unpublished” (its
rest for screen readers and in its title). Measured with the fixtures: the name gets 186 px at 440, 114 px at 336, 149
px on a 390 px phone, 278 px at 640 (two badges side by side); “Daily news” stays on one line at all of them. The widths
(440 / 640 / 336) do not change. `ribbon-room` (128 px) keeps its value although the ribbon moved to the top of the
edge.

**v1.12 (team decision: the panel variant).** The panel is OPEN on entry and its head is the page header: row 1 the h1
(`text-title`, display font) with the save state under it (caption), Publish, ⋯, wide and ×; row 2 the status badges;
then the tabs. Widths, measured with the fixtures: row 1 needs ~300 px (name or save state 113 · Publish 90 · ⋯ 36 · ×
37 · gaps · head padding 24), row 2 ~290 px (“Published v3” 104 + “Unpublished changes” 150 + padding). So 440 / 640
stay, and the tight width grows to 336 px, the first width where both rows fit with slack; `diagram.link-gap-tight`
drops from 32 to 24 px so the four columns get back the 16 px (checked at 960, 1100, 1279: no horizontal scroll, no word
broken mid-way). Putting Publish beside the badges instead (the first layout tried) needed ~384 px at 960–1279 and broke
words in the diagram. The v1.11 identity chip (`.oaf-canvas__chip`) and its `?variant=` options are gone.
**`component.composer.border-draft`** (v1.11, = `color.warning`, non-text contrast checked on `bg-surface` and
`bg-page`): the frame of the composer whose messages go to the Draft (Chat on Draft, the draft target). It never
stands alone: the composer also says "To: Draft".
**v1.8:** the resizable side dock (`dock-width*`, `dock-step`) and the diagram's own side panel (`diagram.panel-width`)
were removed. Screens never read these tokens; they compose the component.

## 6e. Builder steps and modals (added by the builder-steps round, phase 2b)

No new tokens. `.oaf-last-step` and `.oaf-step-history` read the run-status icon tokens
(`--oaf-run-status-{succeeded,running,waiting,failed}-icon`) for their status icons, plus `color.border*`,
`bg-surface`, `bg-hover` and the caption text role; the modals reuse `.oaf-sheet` (`--oaf-sheet-width`,
`shadow-dialog`, `bg-overlay` scrim). The builder uses the agent page's canvas (§6d): the assistant is the first tab of
the right panel (v1.11: Assistant · Edit), the diagram the canvas.


## 6f. Motion (v1.7)

Seven tokens join the four durations and two easings (`motion` table below). The rules, for people and LLMs:

| Surface | Enter | Exit | Moves | Reduced motion |
|---|---|---|---|---|
| Menu, popover, select list, tooltip | `duration-normal` + `ease-out` | `duration-fast` + `ease-in` | `scale-from` → 1, `distance-sm` from the trigger side (`transform-origin` = where the trigger is; v1.11 `--_pop-x` / `--_pop-y`: below its trigger it starts above, `--up` starts below, in the rail it starts to the left), fade; it closes back toward the trigger | instant |
| Right panel, its ribbon | `duration-enter` + `ease-out` | `duration-exit` + `ease-in` | panel: its full width from the right edge (enters moving left, leaves moving right) + fade; ribbon: `distance-md` **with** its panel (arrives moving right after half the panel's exit; leaves moving left as the panel arrives; v1.12: no ribbon below 600 px, the bottom sheet falls to its peek and rises from it); a tab replacing another crossfades in `duration-swap` | instant |
| Sheet, dialog (create agent, Publish, step history), scrim | `duration-enter` + `ease-out` | `duration-exit` + `ease-in` | sheet `distance-md` up (below 600 px, and the bottom-sheet panel: from the bottom edge, rising; falls on close); dialog `scale-from`; scrim fade | instant |
| Nav drawer (overlay), its scrim, its Menu ribbon (v1.13) | `duration-enter` + `ease-out` | `duration-exit` + `ease-in` | full width from the left edge (enters moving right, leaves moving left), fade; the Menu ribbon `distance-md` **with** its drawer (leaves moving right as the drawer arrives; comes back moving left after half the drawer's exit) | instant |
| Diagram re-centring, rail ↔ expanded nav | `duration-enter` + `ease-in-out` | — | a transform from the old place to none (FLIP) | no glide |
| Tab indicator, segment fill | `duration-normal` + `ease-in-out` | — | translateX + scaleX from the previous item | instant |
| Tab content, last-step line | `duration-swap` + `ease-out` | `duration-swap` + `ease-in` | crossfade (last step: `distance-sm` up) | instant |
| Diagram edges (v1.9) | flow: `edge-flow-duration`, linear, infinite while a node is hovered / focused / chosen by a person (v1.10: never for a state's own selected mark) or a run is on the edge; run path: `edge-draw-duration` + `ease-out`, `edge-draw-stagger` apart | — (the highlight just stops) | `stroke-dashoffset` of SVG strokes, opacity of the arrowhead; paused while the tab is hidden | static 2 px highlighted stroke + arrowheads, no flow, no draw-in |

- **Only `transform`, `translate`, `scale` and `opacity` animate.** A layout change (a panel taking a column, the stage
  making room for the drawer, the nav going to the rail) happens in one frame and the content glides from where it was.
- **Direction matches the action (v1.11).** Whatever opens from an edge enters from that edge and leaves back to it;
  what travels with it (the ribbon) moves the same way; a popover grows out of its trigger. `tools/check-motion.mjs`
  samples the start and end of every open and close and asserts the direction.
- **Exit is faster than enter** (`duration-exit` < `duration-enter`; small surfaces `duration-fast` < `duration-normal`).
- **Nothing blocks input.** State, focus and ARIA change at once; what leaves is `[data-leaving]` (inert, no pointer) or
  a visual copy (`.oaf-motion-ghost`, `aria-hidden`), removed when its animation ends.
- **`prefers-reduced-motion: reduce`:** every duration collapses (global rule in components.css) and mock.js skips
  glides, indicator slides and exit copies: everything is instant. No surface relies on motion to be understood.
- Never animate on page load (v1.10: diagram edges included; their first paint in a state does not even fade, `html[data-edges-settling]`; only a person or a run moves a line), never loop except spinners, skeletons (`duration-loop`) and, v1.9, the flow on highlighted
  diagram edges (`edge-flow-duration`), never above `duration-slow` (a run path is several edges of `duration-slow` each,
  staggered).

Generated from `tokens.json`. Each row gives the role, when **not** to use the token, and the backgrounds it
is allowed on.

<!-- generated:tokens:start -->
#### `brand`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-brand-accent` | `#2c4a9e` | Brand accent, light theme. Feeds color.accent, accent-hover, bg-selected, selection and focus. |  |
| `--oaf-brand-accent-dark` | `#8ea9ee` | Brand accent, dark theme. Must reach 4.5:1 on dark surfaces. |  |
| `--oaf-brand-radius-scale` | `1` | Multiplies radius-sm/md/lg: 0 = square, 1.5 = rounder. |  |
| `--oaf-brand-font-sans` | system stack | UI typeface. System stack by default: no web fonts, no requests. |  |
| `--oaf-brand-font-display` | system stack | Headings (h1, h2). Same as font-sans unless a brand ships its own. |  |

#### `color`

| Token | Light | Dark | Role | Don't use for | Allowed pairings |
|---|---|---|---|---|---|
| `--oaf-color-bg-page` | `#fafafa` | `#111111` | The canvas behind everything: app background, main content area. | Inside cards or panels: use bg-surface there. |  |
| `--oaf-color-bg-surface` | `#ffffff` | `#171717` | Panels, cards, inputs, dialogs, sheets, menus, the run card. | As a hover or selected fill. As text only on an fg fill (brand mark, inverted chip). | text on `color-fg` |
| `--oaf-color-bg-subtle` | `#f4f4f4` | `#1b1b1b` | Quiet fills: sidebar, user message bubble, table header, code inline, skeleton base. | For anything interactive at rest that must look clickable (use a border). |  |
| `--oaf-color-bg-hover` | `#eeeeee` | `#222222` | Hover fill for neutral interactive things. | At rest. Only :hover of ghost/secondary controls, rows and menu items. |  |
| `--oaf-color-bg-active` | `#e5e5e5` | `#2a2a2a` | Pressed fill (:active) for neutral controls; skeleton shimmer highlight. | For selection (use bg-selected). |  |
| `--oaf-color-bg-inset` | `#f4f4f4` | `#111111` | Recessed areas: code blocks, raw technical detail, the composer's tool row. | For whole page sections. |  |
| `--oaf-color-bg-selected` | `#e6e9f3` | `#252931` | Selected/current item fill, derived from the brand accent. | As decoration or for status. Only the current item: nav item, tab, menu option, list row. |  |
| `--oaf-color-bg-overlay` | `#1111114d` | `#000000a6` | Scrim behind modal dialogs and sheets. | Behind non-modal popovers or menus. |  |
| `--oaf-color-bg-disabled` | `#f4f4f4` | `#1b1b1b` | Fill of disabled controls. | For read-only (still readable) content. |  |
| `--oaf-color-fg` | `#1b1b1b` | `#eeeeee` | Default text and icons. | On accent or danger fills (use fg-on-accent / fg-on-danger). | text on `color-bg-page`, `color-bg-surface`, `color-bg-subtle`, `color-bg-hover`, `color-bg-active`, `color-bg-inset`, `color-bg-selected`, `color-success-bg`, `color-warning-bg`, `color-danger-bg`, `color-info-bg` |
| `--oaf-color-fg-muted` | `#555555` | `#ababab` | Secondary text: hints, meta lines, labels of secondary info, inactive tabs, idle icons. | For the only copy of essential information. | text on `color-bg-page`, `color-bg-surface`, `color-bg-subtle`, `color-bg-hover`, `color-bg-inset`, `color-bg-selected`, `color-success-bg`, `color-warning-bg`, `color-danger-bg`, `color-info-bg` |
| `--oaf-color-fg-subtle` | `#6b6b6b` | `#8f8f8f` | Tertiary text: placeholders, timestamps, keyboard hints. Still >= 4.5:1. | On bg-hover/bg-active, or for body copy. | text on `color-bg-page`, `color-bg-surface`, `color-bg-subtle` |
| `--oaf-color-fg-disabled` | `#ababab` | `#555555` | Text and icons of disabled controls. Exempt from contrast minimums (WCAG 1.4.3), reported only. | For anything still usable. A disabled control must also show its reason (DisabledReason). |  |
| `--oaf-color-fg-on-accent` | `#ffffff` | `#111111` | Text and icons on accent fills (primary button). A brand override must keep 4.5:1. | On anything but accent fills. | text on `color-accent`, `color-accent-hover` |
| `--oaf-color-fg-on-danger` | `#ffffff` | `#111111` | Text on the danger fill (a red button: a destructive side effect the person did not pick, or a standalone destructive button; COMPONENTS.md, "Destructive button rule"). | On anything but danger fills. | text on `color-danger`, `color-danger-hover` |
| `--oaf-color-border` | `#e5e5e5` | `#2a2a2a` | Decorative 1px lines: card and panel edges, dividers, table rules. | As the only boundary of an input, checkbox or other control that must be seen (use border-strong). |  |
| `--oaf-color-border-strong` | `#808080` | `#808080` | Boundaries that identify a control: input, select, checkbox, composer. >= 3:1. | For dividers (too loud). | ≥3:1 on `color-bg-page`, `color-bg-surface`, `color-bg-subtle`, `color-bg-hover`, `color-bg-inset` |
| `--oaf-color-accent` | `#2c4a9e` | `#8ea9ee` | THE accent: primary action fill, links, current-item indicator, the running state. Nothing else. | Decoration, headings, icons for status, more than one solid accent control per view region. | text on `color-bg-page`, `color-bg-surface`, `color-bg-subtle`, `color-bg-selected`; ≥3:1 on `color-bg-page`, `color-bg-surface`, `color-bg-subtle`, `color-bg-hover` |
| `--oaf-color-accent-hover` | `#294184` | `#a1b7ee` | Hover/pressed fill of the primary action. Derived: 20% toward fg (darker in light, lighter in dark). | At rest. |  |
| `--oaf-color-focus` | `#2c4a9e` | `#8ea9ee` | Focus ring colour (with focus.ring-width / ring-offset). | As a border at rest. | ≥3:1 on `color-bg-page`, `color-bg-surface`, `color-bg-subtle`, `color-bg-hover`, `color-bg-inset`, `color-bg-selected` |
| `--oaf-color-selection` | `#c0c9e2` | `#3b4357` | Text selection background (::selection). Text keeps fg. |  |  |
| `--oaf-color-success` | `#1d7a3e` | `#5cc98a` | Completed / succeeded: text, icon. Always with an icon or word, never colour alone. | For primary actions or 'saved' chrome that is not an outcome. | text on `color-bg-page`, `color-bg-surface`, `color-bg-subtle`, `color-success-bg`; ≥3:1 on `color-bg-page`, `color-bg-surface`, `color-success-bg` |
| `--oaf-color-success-bg` | `#edf6f0` | `#15261b` | Tint behind success content (badge, banner). |  |  |
| `--oaf-color-success-border` | `#a5cab2` | `#335e45` | Decorative edge of success banners. |  |  |
| `--oaf-color-warning` | `#8a5300` | `#e3ad4f` | Needs attention but nothing failed: timed out, unsaved, offline, slow start. | For errors that stopped something (use danger). | text on `color-bg-page`, `color-bg-surface`, `color-bg-subtle`, `color-warning-bg`; ≥3:1 on `color-bg-page`, `color-bg-surface`, `color-warning-bg` |
| `--oaf-color-warning-bg` | `#fbf3e4` | `#2a2111` | Tint behind warning content. |  |  |
| `--oaf-color-warning-border` | `#d0ba99` | `#69532d` | Decorative edge of warning banners. |  |  |
| `--oaf-color-danger` | `#b3261e` | `#f2857a` | Failed, error, destructive. Red buttons only for a destructive side effect the person did not pick and standalone destructive buttons (not the confirm of a chosen deletion, oaf-ui#437), destructive menu items, field errors, failed runs. | For validation hints before the user acted, or as decoration. | text on `color-bg-page`, `color-bg-surface`, `color-bg-subtle`, `color-danger-bg`; ≥3:1 on `color-bg-page`, `color-bg-surface`, `color-danger-bg` |
| `--oaf-color-danger-hover` | `#95241d` | `#f19a91` | Hover fill of a red button. |  |  |
| `--oaf-color-danger-bg` | `#fcefee` | `#2d1715` | Tint behind error content. |  |  |
| `--oaf-color-danger-border` | `#e1a8a5` | `#6f433f` | Decorative edge of error banners. |  |  |
| `--oaf-color-info` | `#0f6a7a` | `#5ec4d4` | Neutral information and 'needs you' (waiting for a person). | For links or primary actions (that is accent). | text on `color-bg-page`, `color-bg-surface`, `color-bg-subtle`, `color-info-bg`; ≥3:1 on `color-bg-page`, `color-bg-surface`, `color-info-bg` |
| `--oaf-color-info-bg` | `#eaf5f7` | `#11262a` | Tint behind info content. |  |  |
| `--oaf-color-info-border` | `#9fc3ca` | `#335c63` | Decorative edge of info banners. |  |  |

#### `space`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-space-inline-xs` | `4px` | Gap icon-to-label inside a control. |  |
| `--oaf-space-inline-sm` | `8px` | Gap between related inline items (badge + text, buttons in a group). |  |
| `--oaf-space-inline-md` | `12px` | Control horizontal padding; gap between groups on a line. |  |
| `--oaf-space-inline-lg` | `16px` | Gap between unrelated inline groups (title and actions). |  |
| `--oaf-space-stack-xs` | `4px` | Label to its hint. |  |
| `--oaf-space-stack-sm` | `8px` | Label to control; items inside a card. |  |
| `--oaf-space-stack-md` | `16px` | Between fields; between messages. |  |
| `--oaf-space-stack-lg` | `24px` | Between sections of a panel. |  |
| `--oaf-space-stack-xl` | `32px` | Between page sections; header to content. |  |
| `--oaf-space-stack-2xl` | `48px` | Empty states and first-use breathing room. |  |
| `--oaf-space-inset-sm` | `8px` | Padding of menus, compact rows. |  |
| `--oaf-space-inset-md` | `16px` | Padding of cards, run card, banners, toasts. |  |
| `--oaf-space-inset-lg` | `24px` | Padding of dialogs, sheets, panels. |  |
| `--oaf-space-gutter` | `32px` | Page padding left/right of the main area. |  |

#### `font`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-font-family-sans` | system stack | All UI text. |  |
| `--oaf-font-family-display` | system stack | h1/h2 only. |  |
| `--oaf-font-family-mono` | system stack | Code, ids, raw technical detail. Never as a style. | To look 'technical'. Only code, ids, data. |
| `--oaf-font-weight-regular` | `400` | Body, values. |  |
| `--oaf-font-weight-medium` | `500` | Labels, buttons, tabs, nav. |  |
| `--oaf-font-weight-semibold` | `600` | Headings, emphasis in markdown. |  |

#### `text`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-text-caption-size` | `0.75rem` | Caption 12/16: badges, meta, timestamps, keyboard hints. |  |
| `--oaf-text-caption-line` | `1rem` | = `--oaf-ref-line-height-16` |  |
| `--oaf-text-ui-size` | `0.875rem` | UI 14/20: controls, labels, tables, nav, cards. The default app text. |  |
| `--oaf-text-ui-line` | `1.25rem` | = `--oaf-ref-line-height-20` |  |
| `--oaf-text-body-size` | `1rem` | Body 16/24: messages, agent answers, prose, form inputs on mobile. |  |
| `--oaf-text-body-line` | `1.5rem` | = `--oaf-ref-line-height-24` |  |
| `--oaf-text-title-size` | `1.125rem` | Title 18/26: h2, dialog and sheet titles, card section titles. |  |
| `--oaf-text-title-line` | `1.625rem` | = `--oaf-ref-line-height-26` |  |
| `--oaf-text-heading-size` | `1.375rem` | Heading 22/28: the page h1. |  |
| `--oaf-text-heading-line` | `1.75rem` | = `--oaf-ref-line-height-28` |  |
| `--oaf-text-display-size` | `1.75rem` | Display 28/34: first-use and empty-state h1 only. |  |
| `--oaf-text-display-line` | `2.125rem` | = `--oaf-ref-line-height-34` |  |

#### `radius`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-radius-sm` | `4px` | Badges, checkboxes, inline code, kbd. |  |
| `--oaf-radius-md` | `6px` | Buttons, inputs, menu items, tabs. |  |
| `--oaf-radius-lg` | `10px` | Cards, run card, composer, dialogs, sheets, toasts. |  |
| `--oaf-radius-pill` | `999px` | Avatars, status dots, switch track. Not buttons. |  |

#### `shadow`

| Token | Light | Dark | Role | Don't use for |
|---|---|---|---|---|
| `--oaf-shadow-popover` | `0px 4px 16px #00000024` | `0px 4px 16px #00000066` | Menus, popovers, tooltips, the command palette. | On cards or panels at rest. |
| `--oaf-shadow-dialog` | `0px 12px 40px #00000024` | `0px 12px 40px #00000099` | Dialogs and sheets. |  |
| `--oaf-shadow-toast` | `0px 6px 20px #00000014` | `0px 6px 20px #00000066` | Toasts and the pinned approval on mobile. |  |

#### `z`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-z-base` | `0` |  |  |
| `--oaf-z-sticky` | `100` | Sticky composer, sticky table header, pinned approval. |  |
| `--oaf-z-header` | `200` | Docked sidebar (expanded or rail) and the floating menu button. The overlay drawer uses z.dialog. |  |
| `--oaf-z-dropdown` | `300` | Menus, popovers, select lists. |  |
| `--oaf-z-overlay` | `400` | Scrim. |  |
| `--oaf-z-dialog` | `410` | Dialogs, sheets, mobile nav drawer. |  |
| `--oaf-z-toast` | `500` | Toasts (above dialogs). |  |
| `--oaf-z-tooltip` | `600` | Tooltips. |  |

#### `motion`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-motion-duration-fast` | `120ms` | Hover, press, small colour changes. |  |
| `--oaf-motion-duration-normal` | `160ms` | Menus, tabs indicator, run card state change. |  |
| `--oaf-motion-duration-slow` | `200ms` | Dialog/sheet enter, toast, answer appearing. The maximum. |  |
| `--oaf-motion-duration-loop` | `1200ms` | One turn of a spinner or skeleton shimmer. Loops only; stopped under prefers-reduced-motion. |  |
| `--oaf-motion-ease-out` | `cubic-bezier(0.2, 0, 0, 1)` | Things entering or changing state. |  |
| `--oaf-motion-ease-in-out` | `cubic-bezier(0.4, 0, 0.2, 1)` | Things moving between two positions. |  |
| `--oaf-motion-duration-enter` | `200ms` | v1.7 · Large surfaces arriving: the right container (drawer), its ribbon, sheets, dialogs, the nav drawer, and the diagram gliding to its new centre. | Hover and press feedback (duration-fast); loops (duration-loop). |
| `--oaf-motion-duration-exit` | `140ms` | v1.7 · Large surfaces leaving: slightly faster than enter, so a closed thing never lingers under the next action. Small surfaces (menus, popovers, select lists) leave in duration-fast and enter in duration-normal. | Entering (duration-enter). Never longer than duration-enter. |
| `--oaf-motion-duration-swap` | `120ms` | v1.7 · Content swapped in place: tab panels crossfading, the last-step line rolling to the next step. | Surfaces that open over others (duration-enter). |
| `--oaf-motion-ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | v1.7 · Things leaving: they accelerate out of view (pair with duration-exit). | Entering or moving between two places (ease-out, ease-in-out). |
| `--oaf-motion-distance-sm` | `4px` | v1.7 · Travel of small surfaces: menus, popovers, tab content, the last-step line. | Layout spacing (space-*). Large surfaces (distance-md). |
| `--oaf-motion-distance-md` | `8px` | v1.7 · Travel of panels, sheets and the panel ribbon as they fade in or out (drawers slide their full width instead). v1.11: the ribbon travels with its panel: in moving toward the edge as the panel leaves, out moving away from it as the panel arrives. | Layout spacing (space-*). |
| `--oaf-motion-scale-from` | `0.96` | v1.7 · Start scale of a menu or popover growing from its trigger (transform-origin = the trigger side). | Panels, drawers and sheets (they slide, never scale); text-heavy content. |

#### `size`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-size-control-sm` | `28px` | Compact controls inside cards and toolbars. |  |
| `--oaf-size-control-md` | `36px` | Default control height. |  |
| `--oaf-size-control-lg` | `44px` | Prominent single actions (first use, empty state). |  |
| `--oaf-size-icon-sm` | `16px` | Icons inside controls, badges, lists. |  |
| `--oaf-size-icon-md` | `20px` | Navigation, empty states, banners. |  |
| `--oaf-size-target-min` | `24px` | Minimum hit area (WCAG 2.5.8); 44 px on mobile. |  |
| `--oaf-size-header` | `56px` | Minimum height of panel headers. There is no app top bar (shell round). |  |

#### `container`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-container-sm` | `440px` | Dialogs, auth, first-use steps. |  |
| `--oaf-container-md` | `640px` | Sheets, one-screen forms. |  |
| `--oaf-container-conversation` | `760px` | Conversation column, run page answer. |  |
| `--oaf-container-lg` | `1040px` | Lists and settings pages. |  |
| `--oaf-container-xl` | `1280px` | Two-pane editors. |  |
| `--oaf-container-sidebar` | `232px` | App sidebar width. |  |
| `--oaf-container-prose` | `68ch` | Max line length of prose and answers. |  |

#### `layout`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-layout-form` | `640px` | Form layout: one-screen forms and step flows (new agent, first use). Narrow so a label, its field and the primary action read in one column. |  |
| `--oaf-layout-content` | `760px` | Content layout (default): lists, the conversation, the run page. Page actions sit at the right edge of this column, next to the content they act on. |  |
| `--oaf-layout-list` | `1040px` | List layout (shell round): collection pages whose list is the main component (agents, runs). Wide enough for the author, status and activity columns on one line. |  |
| `--oaf-layout-split` | `1280px` | Split layout: editor + side panel (agent editor, builder, agent page with its conversation list). Two equal columns; one column below 960px. |  |

#### `border`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-border-width` | `1px` | Every border, divider and control outline. |  |
| `--oaf-border-width-strong` | `2px` | Selected-tab indicator, current-step marker. Never a whole box outline. |  |

#### `focus`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-focus-ring-width` | `2px` | Focus ring thickness. |  |
| `--oaf-focus-ring-offset` | `2px` | Gap between control and ring. |  |

#### `opacity`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-opacity-disabled-media` | `0.5` | Only for images/illustrations inside a disabled item. Text uses fg-disabled, never opacity. |  |

#### `component.button`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-button-height-sm` | `28px` | = `--oaf-size-control-sm` |  |
| `--oaf-button-height-md` | `36px` | = `--oaf-size-control-md` |  |
| `--oaf-button-height-lg` | `44px` | = `--oaf-size-control-lg` |  |
| `--oaf-button-padding-x` | `12px` | = `--oaf-space-inline-md` |  |
| `--oaf-button-gap` | `4px` | = `--oaf-space-inline-xs` |  |
| `--oaf-button-radius` | `6px` | = `--oaf-radius-md` |  |

#### `component.input`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-input-height` | `36px` | = `--oaf-size-control-md` |  |
| `--oaf-input-padding-x` | `12px` | = `--oaf-space-inline-md` |  |
| `--oaf-input-radius` | `6px` | = `--oaf-radius-md` |  |
| `--oaf-input-border` | `#808080` | = `--oaf-color-border-strong` |  |

#### `component.run-card`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-run-card-padding` | `16px` | = `--oaf-space-inset-md` |  |
| `--oaf-run-card-gap` | `8px` | = `--oaf-space-stack-sm` |  |
| `--oaf-run-card-radius` | `10px` | = `--oaf-radius-lg` |  |

#### `component.composer`

| Token | Light | Dark | Role | Don't use for | Allowed pairings |
|---|---|---|---|---|---|
| `--oaf-composer-min-height` | `96px` | `96px` |  |  |  |
| `--oaf-composer-radius` | `10px` | `10px` | = `--oaf-radius-lg` |  |  |
| `--oaf-composer-border-draft` | `#8a5300` | `#e3ad4f` | v1.11 · Frame of a composer whose messages go to the Draft (Chat tab, target "Draft"): a different border from the published one, together with the words "To: Draft" (never the colour alone). | Warnings and states (use color.warning); the published composer (color.border-strong). | ≥3:1 on `color-bg-surface`, `color-bg-page` |

#### `component.link`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-link-underline-offset` | `0.2em` | Gap between text and link underline (em: follows the text size). |  |

#### `component.sheet`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-sheet-width` | `640px` | = `--oaf-container-md` |  |

#### `component.dialog`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-dialog-width` | `440px` | = `--oaf-container-sm` |  |

#### `component.toast`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-toast-width` | `380px` |  |  |

#### `component.run-status`

| Token | Light | Dark | Role | Don't use for | Allowed pairings |
|---|---|---|---|---|---|
| `--oaf-run-status-queued-fg` | `#555555` | `#ababab` | = `--oaf-color-fg-muted` |  | text on `run-status-queued-bg` |
| `--oaf-run-status-queued-bg` | `#f4f4f4` | `#1b1b1b` | = `--oaf-color-bg-subtle` |  |  |
| `--oaf-run-status-queued-icon` | `#555555` | `#ababab` | = `--oaf-color-fg-muted` |  | ≥3:1 on `run-status-queued-bg`, `color-bg-surface` |
| `--oaf-run-status-starting-fg` | `#555555` | `#ababab` | = `--oaf-color-fg-muted` |  | text on `run-status-starting-bg` |
| `--oaf-run-status-starting-bg` | `#f4f4f4` | `#1b1b1b` | = `--oaf-color-bg-subtle` |  |  |
| `--oaf-run-status-starting-icon` | `#555555` | `#ababab` | = `--oaf-color-fg-muted` |  | ≥3:1 on `run-status-starting-bg`, `color-bg-surface` |
| `--oaf-run-status-running-fg` | `#2c4a9e` | `#8ea9ee` | = `--oaf-color-accent` |  | text on `run-status-running-bg` |
| `--oaf-run-status-running-bg` | `#e6e9f3` | `#252931` | = `--oaf-color-bg-selected` |  |  |
| `--oaf-run-status-running-icon` | `#2c4a9e` | `#8ea9ee` | = `--oaf-color-accent` |  | ≥3:1 on `run-status-running-bg`, `color-bg-surface` |
| `--oaf-run-status-waiting-fg` | `#0f6a7a` | `#5ec4d4` | = `--oaf-color-info` |  | text on `run-status-waiting-bg` |
| `--oaf-run-status-waiting-bg` | `#eaf5f7` | `#11262a` | = `--oaf-color-info-bg` |  |  |
| `--oaf-run-status-waiting-icon` | `#0f6a7a` | `#5ec4d4` | = `--oaf-color-info` |  | ≥3:1 on `run-status-waiting-bg`, `color-bg-surface` |
| `--oaf-run-status-succeeded-fg` | `#1d7a3e` | `#5cc98a` | = `--oaf-color-success` |  | text on `run-status-succeeded-bg` |
| `--oaf-run-status-succeeded-bg` | `#edf6f0` | `#15261b` | = `--oaf-color-success-bg` |  |  |
| `--oaf-run-status-succeeded-icon` | `#1d7a3e` | `#5cc98a` | = `--oaf-color-success` |  | ≥3:1 on `run-status-succeeded-bg`, `color-bg-surface` |
| `--oaf-run-status-failed-fg` | `#b3261e` | `#f2857a` | = `--oaf-color-danger` |  | text on `run-status-failed-bg` |
| `--oaf-run-status-failed-bg` | `#fcefee` | `#2d1715` | = `--oaf-color-danger-bg` |  |  |
| `--oaf-run-status-failed-icon` | `#b3261e` | `#f2857a` | = `--oaf-color-danger` |  | ≥3:1 on `run-status-failed-bg`, `color-bg-surface` |
| `--oaf-run-status-cancelled-fg` | `#555555` | `#ababab` | = `--oaf-color-fg-muted` |  | text on `run-status-cancelled-bg` |
| `--oaf-run-status-cancelled-bg` | `#f4f4f4` | `#1b1b1b` | = `--oaf-color-bg-subtle` |  |  |
| `--oaf-run-status-cancelled-icon` | `#555555` | `#ababab` | = `--oaf-color-fg-muted` |  | ≥3:1 on `run-status-cancelled-bg`, `color-bg-surface` |
| `--oaf-run-status-timed-out-fg` | `#8a5300` | `#e3ad4f` | = `--oaf-color-warning` |  | text on `run-status-timed-out-bg` |
| `--oaf-run-status-timed-out-bg` | `#fbf3e4` | `#2a2111` | = `--oaf-color-warning-bg` |  |  |
| `--oaf-run-status-timed-out-icon` | `#8a5300` | `#e3ad4f` | = `--oaf-color-warning` |  | ≥3:1 on `run-status-timed-out-bg`, `color-bg-surface` |

#### `component.diagram`

| Token | Light | Dark | Role | Don't use for | Allowed pairings |
|---|---|---|---|---|---|
| `--oaf-diagram-link-gap` | `64px` | `64px` | Gap between two stages (v1.9: 32 -> 64 px). The SVG edges are drawn inside it: from each node a straight run to the bus at the middle of the gap, then a straight run and the arrowhead into the next node (at least edge-head + space.inline-sm of straight line before every node). v1.10: the agent -> output edges use a lane of their own in the gap after the agent (half way to the capability bus) and the middle of the gap before the output, going over the capabilities column. |  |  |
| `--oaf-diagram-link-gap-compact` | `48px` | `48px` | Stage gap of the compact diagram: builder pane, or beside the open right container (v1.9: 24 -> 48 px). |  |  |
| `--oaf-diagram-link-gap-tight` | `24px` | `24px` | ADDED IN v1.6 (v1.9: 16 -> 32 px; v1.12: 32 -> 24 px, giving the four columns back the 16 px the wider tight panel takes, 320 -> 336 px). Stage gap when the right container is open between 960 and 1279 px, so the four columns still fit left to right without horizontal scroll and every edge keeps a visible arrowhead with a short straight run before the node. |  |  |
| `--oaf-diagram-node-gap` | `20px` | `20px` | Vertical gap between two nodes of one stage (v1.9: 12 -> 20 px, so the edges fanning into a column read apart). |  |  |
| `--oaf-diagram-node-padding` | `12px` | `12px` | Inner padding of a node. The compact diagram uses space.inset-sm. |  |  |
| `--oaf-diagram-node-radius` | `10px` | `10px` | = `--oaf-radius-lg` |  |  |
| `--oaf-diagram-icon-tile` | `28px` | `28px` | Square behind a node's icon (the workflow canvas's kind tile). Fixed: not a control, so it does not grow on touch. |  |  |
| `--oaf-diagram-link-width` | `1px` | `1px` | Idle edge stroke (and the CSS connectors drawn without JS). |  |  |
| `--oaf-diagram-link-color` | `#808080` | `#808080` | Idle edge stroke and arrowheads (and the CSS connectors drawn without JS). >= 3:1: the flow carries meaning, it is not decoration. | For anything but connectors and arrowheads. | ≥3:1 on `color-bg-page`, `color-bg-surface` |
| `--oaf-diagram-node-width-min` | `160px` | `160px` | ADDED IN v1.5. Narrowest node: a column never gets thinner than this, even when its nodes are short. Nodes take the width their content needs between node-width-min and node-width-max; every node of a column takes the column's width (its widest node) so the connector bus stays straight. |  |  |
| `--oaf-diagram-node-width-min-tight` | `112px` | `112px` | ADDED IN v1.6. Narrowest node when the right container is open between 960 and 1279 px (text wraps more; the diagram grows down, never sideways). Never use it with the full canvas. |  |  |
| `--oaf-diagram-node-width-max` | `264px` | `264px` | ADDED IN v1.5. Widest node of the Entradas, Capacidades and Salida columns: longer text wraps at this width. Never stretch a node to fill the canvas. |  |  |
| `--oaf-diagram-node-width-max-agent` | `304px` | `304px` | ADDED IN v1.5. Widest Agente node (it carries the facets: instrucciones, modelo, memoria, límites). |  |  |
| `--oaf-diagram-edge-color-dim` | `#8f8f8f` | `#6b6b6b` | ADDED IN v1.9. An edge stepping back: the edges that do not touch the hovered, focused or chosen node (v1.10: chosen by a person, not a state's mark), and the edges a run did not take. Slightly fainter than link-color, still >= 3:1. | Idle edges (link-color), or anything but an edge stepping back while another node is pointed at, selected, or a run shows its path. | ≥3:1 on `color-bg-page`, `color-bg-surface` |
| `--oaf-diagram-edge-color-active` | `#2c4a9e` | `#8ea9ee` | ADDED IN v1.9. Highlighted edge and its arrowhead: the incoming and outgoing edges of the hovered, focused or chosen node (v1.10: chosen by a person, not a state's mark), and the path a run took (accent = the current item and the Working state). | Idle edges; a failed edge (edge-color-failed). | ≥3:1 on `color-bg-page`, `color-bg-surface` |
| `--oaf-diagram-edge-color-failed` | `#b3261e` | `#f2857a` | ADDED IN v1.9. The edge into the node where the run failed, and its arrowhead. Static: no flow, no draw-in; the node says what happened in words. | Anything but the edge into the node where a run failed. Never animated. | ≥3:1 on `color-bg-page`, `color-bg-surface` |
| `--oaf-diagram-edge-width-active` | `2px` | `2px` | ADDED IN v1.9. Stroke of a highlighted, run or failed edge, and of the moving dashes (2 px; idle edges keep link-width). |  |  |
| `--oaf-diagram-edge-head` | `6px` | `6px` | ADDED IN v1.9. Arrowhead length at the end of every edge (its half height is 3/4 of it), tip on the node border. Raw px: the edge layer reads it to build the SVG. |  |  |
| `--oaf-diagram-edge-radius` | `6px` | `6px` | ADDED IN v1.9. Radius of the two bends of an edge at the bus, and of the four bends of an agent -> output edge around the capabilities column (smaller when the run between them is shorter). Raw px: read by the edge layer. |  |  |
| `--oaf-diagram-edge-dash` | `4px` | `4px` | ADDED IN v1.9. Dash of the moving flow drawn over a highlighted edge (stroke-dasharray, with edge-dash-gap). |  |  |
| `--oaf-diagram-edge-dash-gap` | `8px` | `8px` | ADDED IN v1.9. Gap between two flow dashes. One dash + gap = the distance the flow moves in edge-flow-duration. |  |  |
| `--oaf-diagram-edge-flow-duration` | `900ms` | `900ms` | ADDED IN v1.9. One cycle of the flow on a highlighted edge: the dashes travel edge-dash + edge-dash-gap (12 px) in this time, about 13 px/s, in the data direction (left to right). A loop like duration-loop: linear, infinite, paused while the tab is hidden, off under reduced motion. | Anything that is not this loop; never under prefers-reduced-motion (static highlighted stroke instead). |  |
| `--oaf-diagram-edge-draw-duration` | `200ms` | `200ms` | ADDED IN v1.9. An edge of a run path drawing itself from its start to its arrowhead when the run reaches it (stroke-dashoffset). |  |  |
| `--oaf-diagram-edge-draw-stagger` | `200ms` | `200ms` | ADDED IN v1.9. Delay between two edges of a run path drawing in, so the path reads in step order. Nothing waits for it: state, text and the live region change at once. |  |  |

#### `component.shell`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-shell-drawer-width` | `232px` | Expanded drawer, docked or overlay (overlay caps it at 85vw). |  |
| `--oaf-shell-rail-width` | `56px` | Collapsed rail: icons only, a tooltip names each item. |  |
| `--oaf-shell-float-inset` | `8px` | Distance of the floating menu button from the viewport top; its left edge follows space.gutter. v1.13: ordinary pages below 1024 px only; immersive views (the canvas) use the Menu ribbon (shell.ribbon-top). |  |
| `--oaf-shell-ribbon-top` | `8px` | ADDED IN v1.13. One line for opening and closing: the top of every edge ribbon (the Menu ribbon on the left edge, the right panel's ribbon on the right edge) AND of the close row of the container each one opens (the nav drawer's head with its ×, the panel head's first row with its ×). Each of those rows is size.control-md tall with its controls centred, so a ribbon's icon and the × it turns into share one centre line, and both ribbons sit at the same height. Read only by components.css (.oaf-shell-ribbon, .oaf-sidebar, .oaf-dock__head, .oaf-dock__handle). |  |
| `--oaf-shell-ribbon-room` | `112px` | ADDED IN v1.13. Inline room, from the left edge, that the Menu ribbon (icon + “Menu” + chevron, flush to that edge) keeps free beside it in immersive views: --oaf-shell-offset is this room minus the page gutter there, so the canvas's first line (below 600 px: “View as list”) starts clear of it. Fits the English and Spanish word (“Menu”, “Menú”) with a gap. |  |
| `--oaf-shell-tooltip-gap` | `8px` | Gap between a rail item and its tooltip. |  |

#### `component.canvas`

| Token | Value | Role | Don't use for |
|---|---|---|---|
| `--oaf-canvas-panel-width-tight` | `336px` | ADDED IN v1.6 (v1.9: 360 -> 320 px, giving the diagram back the room its wider edge gaps take; v1.12: 320 -> 336 px, so the panel head (the page header) keeps two rows: name / save state, Publish, ⋯, × on the first, both status badges on the second; diagram.link-gap-tight 32 -> 24 px pays for it). Fixed width of the right panel (narrow and wide) between 960 and 1279 px: the diagram keeps four readable columns beside it, no word broken mid-way at 960 px. No wide/narrow toggle in that range; v1.11: its tabs are icon-only there, each with a tooltip and its name as the accessible name. |  |
| `--oaf-canvas-dot-gap` | `24px` | Spacing of the decorative dot grid behind the diagram (the canvas surface). Decoration only: never carries meaning. |  |
| `--oaf-canvas-gutter-tight` | `16px` | ADDED IN v1.6. Canvas gutter between 960 and 1279 px (instead of space.gutter), the room the diagram needs beside an open panel. |  |
| `--oaf-canvas-drawer-width` | `440px` | ADDED IN v1.5. The right panel, narrow (default): slides in from the right edge over the canvas (>= 600 px); v1.11: its tabs show icon + label at this width. The diagram is centred in what it leaves free. v1.12: kept at 440 px: with the save state under the name, the head fits in two rows here with ~190 px left for the name (longer names wrap, never truncated), and the diagram keeps its 1280 px layout. |  |
| `--oaf-canvas-drawer-width-wide` | `640px` | ADDED IN v1.5. The right panel, wide (the head's wide/narrow toggle; remembered). Long answers and tables read without wrapping; the diagram keeps its compact width at 1440 px. v1.12: unchanged (the head fits in two rows with room to spare). |  |
| `--oaf-canvas-ribbon-room` | `128px` | ADDED IN v1.11 (v1.12: 112 -> 128 px, the ribbon now carries a flag under its name: “Unpublished”, “Needs you”, “1 problem”). While the right panel is closed (>= 960 px) its ribbon stays on the right edge: the stage keeps this much room at BOTH ends, so the ribbon never covers a node and the diagram stays centred on the canvas. v1.13: the ribbon moved from the middle of the edge to the top (shell.ribbon-top, level with the panel's ×); the room is unchanged. |  |
| `--oaf-canvas-name-min` | `96px` | ADDED IN v1.13. The least width the agent's name (the h1 in the panel head) keeps on the head's first row, beside the status / version badges, the ⋯ menu and the panel's own buttons. The name grows into whatever the row leaves, wraps, and stops at two lines (line clamp + an ellipsis; its full text stays the h1's accessible name and its title). The badges never move for it: they stack (one under the other, end-aligned) in the narrow panels (440, 336, the mobile sheet) and sit side by side in the wide one (640). |  |

#### `ref` (primitives — never in a screen or component)

- **gray**: `0` `#ffffff` · `25` `#fafafa` · `50` `#f4f4f4` · `75` `#eeeeee` · `100` `#e5e5e5` · `200` `#d0d0d0` · `300` `#ababab` · `400` `#8f8f8f` · `450` `#808080` · `500` `#6b6b6b` · `600` `#555555` · `700` `#3d3d3d` · `800` `#2a2a2a` · `850` `#222222` · `900` `#1b1b1b` · `925` `#171717` · `950` `#111111` · `1000` `#000000`
- **ink**: `300` `#8ea9ee` · `600` `#2c4a9e`
- **green**: `300` `#5cc98a` · `700` `#1d7a3e` · `bg-light` `#edf6f0` · `bg-dark` `#15261b`
- **amber**: `300` `#e3ad4f` · `700` `#8a5300` · `bg-light` `#fbf3e4` · `bg-dark` `#2a2111`
- **red**: `300` `#f2857a` · `700` `#b3261e` · `bg-light` `#fcefee` · `bg-dark` `#2d1715`
- **teal**: `300` `#5ec4d4` · `700` `#0f6a7a` · `bg-light` `#eaf5f7` · `bg-dark` `#11262a`
- **alpha**: `scrim-light` `#1111114d` · `scrim-dark` `#000000a6` · `shadow-light` `#00000014` · `shadow-light-strong` `#00000024` · `shadow-dark` `#00000066` · `shadow-dark-strong` `#00000099`
- **space**: `0` `0px` · `1` `4px` · `2` `8px` · `3` `12px` · `4` `16px` · `5` `20px` · `6` `24px` · `8` `32px` · `10` `40px` · `12` `48px` · `16` `64px`
- **font-size**: `12` `0.75rem` · `14` `0.875rem` · `16` `1rem` · `18` `1.125rem` · `22` `1.375rem` · `28` `1.75rem`
- **line-height**: `16` `1rem` · `20` `1.25rem` · `24` `1.5rem` · `26` `1.625rem` · `28` `1.75rem` · `34` `2.125rem`
- **radius**: `4` `4px` · `6` `6px` · `10` `10px` · `full` `999px`
- **size**: `16` `16px` · `20` `20px` · `24` `24px` · `28` `28px` · `36` `36px` · `44` `44px` · `56` `56px`
<!-- generated:tokens:end -->

## 8. Contrast results

WCAG 2.2 AA: text ≥ 4.5:1 (1.4.3), non-text ≥ 3:1 (1.4.11). Every declared pair is checked in both themes.
Disabled pairs are listed for information only, since WCAG exempts them.

<!-- generated:contrast:start -->
112 pairs × 2 themes · all pass · generated by `node tools/check-contrast.mjs`

| Foreground | Background | Kind | Min | Light | Dark |
|---|---|---|---|---|---|
| `color-bg-surface` | `color-fg` | text | 4.5 | 17.22 ✓ | 15.45 ✓ |
| `color-fg` | `color-bg-page` | text | 4.5 | 16.50 ✓ | 16.28 ✓ |
| `color-fg` | `color-bg-surface` | text | 4.5 | 17.22 ✓ | 15.45 ✓ |
| `color-fg` | `color-bg-subtle` | text | 4.5 | 15.66 ✓ | 14.85 ✓ |
| `color-fg` | `color-bg-hover` | text | 4.5 | 14.85 ✓ | 13.71 ✓ |
| `color-fg` | `color-bg-active` | text | 4.5 | 13.67 ✓ | 12.37 ✓ |
| `color-fg` | `color-bg-inset` | text | 4.5 | 15.66 ✓ | 16.28 ✓ |
| `color-fg` | `color-bg-selected` | text | 4.5 | 14.20 ✓ | 12.57 ✓ |
| `color-fg` | `color-success-bg` | text | 4.5 | 15.62 ✓ | 13.66 ✓ |
| `color-fg` | `color-warning-bg` | text | 4.5 | 15.62 ✓ | 13.67 ✓ |
| `color-fg` | `color-danger-bg` | text | 4.5 | 15.35 ✓ | 14.54 ✓ |
| `color-fg` | `color-info-bg` | text | 4.5 | 15.50 ✓ | 13.56 ✓ |
| `color-fg-muted` | `color-bg-page` | text | 4.5 | 7.14 ✓ | 8.22 ✓ |
| `color-fg-muted` | `color-bg-surface` | text | 4.5 | 7.46 ✓ | 7.81 ✓ |
| `color-fg-muted` | `color-bg-subtle` | text | 4.5 | 6.78 ✓ | 7.50 ✓ |
| `color-fg-muted` | `color-bg-hover` | text | 4.5 | 6.43 ✓ | 6.93 ✓ |
| `color-fg-muted` | `color-bg-inset` | text | 4.5 | 6.78 ✓ | 8.22 ✓ |
| `color-fg-muted` | `color-bg-selected` | text | 4.5 | 6.15 ✓ | 6.35 ✓ |
| `color-fg-muted` | `color-success-bg` | text | 4.5 | 6.76 ✓ | 6.90 ✓ |
| `color-fg-muted` | `color-warning-bg` | text | 4.5 | 6.76 ✓ | 6.91 ✓ |
| `color-fg-muted` | `color-danger-bg` | text | 4.5 | 6.65 ✓ | 7.35 ✓ |
| `color-fg-muted` | `color-info-bg` | text | 4.5 | 6.71 ✓ | 6.85 ✓ |
| `color-fg-subtle` | `color-bg-page` | text | 4.5 | 5.11 ✓ | 5.84 ✓ |
| `color-fg-subtle` | `color-bg-surface` | text | 4.5 | 5.33 ✓ | 5.54 ✓ |
| `color-fg-subtle` | `color-bg-subtle` | text | 4.5 | 4.85 ✓ | 5.33 ✓ |
| `color-fg-disabled` | `color-bg-disabled` | disabled (exempt) | — | 2.09 | 2.31 |
| `color-fg-disabled` | `color-bg-surface` | disabled (exempt) | — | 2.30 | 2.40 |
| `color-fg-on-accent` | `color-accent` | text | 4.5 | 8.14 ✓ | 8.15 ✓ |
| `color-fg-on-accent` | `color-accent-hover` | text | 4.5 | 9.62 ✓ | 9.46 ✓ |
| `color-fg-on-danger` | `color-danger` | text | 4.5 | 6.54 ✓ | 7.56 ✓ |
| `color-fg-on-danger` | `color-danger-hover` | text | 4.5 | 8.24 ✓ | 8.79 ✓ |
| `color-border-strong` | `color-bg-page` | non-text | 3 | 3.78 ✓ | 4.78 ✓ |
| `color-border-strong` | `color-bg-surface` | non-text | 3 | 3.95 ✓ | 4.54 ✓ |
| `color-border-strong` | `color-bg-subtle` | non-text | 3 | 3.59 ✓ | 4.36 ✓ |
| `color-border-strong` | `color-bg-hover` | non-text | 3 | 3.40 ✓ | 4.03 ✓ |
| `color-border-strong` | `color-bg-inset` | non-text | 3 | 3.59 ✓ | 4.78 ✓ |
| `color-accent` | `color-bg-page` | text | 4.5 | 7.80 ✓ | 8.15 ✓ |
| `color-accent` | `color-bg-surface` | text | 4.5 | 8.14 ✓ | 7.73 ✓ |
| `color-accent` | `color-bg-subtle` | text | 4.5 | 7.40 ✓ | 7.43 ✓ |
| `color-accent` | `color-bg-selected` | text | 4.5 | 6.71 ✓ | 6.29 ✓ |
| `color-accent` | `color-bg-page` | non-text | 3 | 7.80 ✓ | 8.15 ✓ |
| `color-accent` | `color-bg-surface` | non-text | 3 | 8.14 ✓ | 7.73 ✓ |
| `color-accent` | `color-bg-subtle` | non-text | 3 | 7.40 ✓ | 7.43 ✓ |
| `color-accent` | `color-bg-hover` | non-text | 3 | 7.01 ✓ | 6.86 ✓ |
| `color-focus` | `color-bg-page` | non-text | 3 | 7.80 ✓ | 8.15 ✓ |
| `color-focus` | `color-bg-surface` | non-text | 3 | 8.14 ✓ | 7.73 ✓ |
| `color-focus` | `color-bg-subtle` | non-text | 3 | 7.40 ✓ | 7.43 ✓ |
| `color-focus` | `color-bg-hover` | non-text | 3 | 7.01 ✓ | 6.86 ✓ |
| `color-focus` | `color-bg-inset` | non-text | 3 | 7.40 ✓ | 8.15 ✓ |
| `color-focus` | `color-bg-selected` | non-text | 3 | 6.71 ✓ | 6.29 ✓ |
| `color-success` | `color-bg-page` | text | 4.5 | 5.15 ✓ | 9.15 ✓ |
| `color-success` | `color-bg-surface` | text | 4.5 | 5.38 ✓ | 8.69 ✓ |
| `color-success` | `color-bg-subtle` | text | 4.5 | 4.89 ✓ | 8.35 ✓ |
| `color-success` | `color-success-bg` | text | 4.5 | 4.88 ✓ | 7.68 ✓ |
| `color-success` | `color-bg-page` | non-text | 3 | 5.15 ✓ | 9.15 ✓ |
| `color-success` | `color-bg-surface` | non-text | 3 | 5.38 ✓ | 8.69 ✓ |
| `color-success` | `color-success-bg` | non-text | 3 | 4.88 ✓ | 7.68 ✓ |
| `color-warning` | `color-bg-page` | text | 4.5 | 6.06 ✓ | 9.31 ✓ |
| `color-warning` | `color-bg-surface` | text | 4.5 | 6.33 ✓ | 8.84 ✓ |
| `color-warning` | `color-bg-subtle` | text | 4.5 | 5.75 ✓ | 8.49 ✓ |
| `color-warning` | `color-warning-bg` | text | 4.5 | 5.74 ✓ | 7.82 ✓ |
| `color-warning` | `color-bg-page` | non-text | 3 | 6.06 ✓ | 9.31 ✓ |
| `color-warning` | `color-bg-surface` | non-text | 3 | 6.33 ✓ | 8.84 ✓ |
| `color-warning` | `color-warning-bg` | non-text | 3 | 5.74 ✓ | 7.82 ✓ |
| `color-danger` | `color-bg-page` | text | 4.5 | 6.26 ✓ | 7.56 ✓ |
| `color-danger` | `color-bg-surface` | text | 4.5 | 6.54 ✓ | 7.18 ✓ |
| `color-danger` | `color-bg-subtle` | text | 4.5 | 5.94 ✓ | 6.90 ✓ |
| `color-danger` | `color-danger-bg` | text | 4.5 | 5.83 ✓ | 6.76 ✓ |
| `color-danger` | `color-bg-page` | non-text | 3 | 6.26 ✓ | 7.56 ✓ |
| `color-danger` | `color-bg-surface` | non-text | 3 | 6.54 ✓ | 7.18 ✓ |
| `color-danger` | `color-danger-bg` | non-text | 3 | 5.83 ✓ | 6.76 ✓ |
| `color-info` | `color-bg-page` | text | 4.5 | 5.98 ✓ | 9.28 ✓ |
| `color-info` | `color-bg-surface` | text | 4.5 | 6.24 ✓ | 8.81 ✓ |
| `color-info` | `color-bg-subtle` | text | 4.5 | 5.68 ✓ | 8.47 ✓ |
| `color-info` | `color-info-bg` | text | 4.5 | 5.62 ✓ | 7.74 ✓ |
| `color-info` | `color-bg-page` | non-text | 3 | 5.98 ✓ | 9.28 ✓ |
| `color-info` | `color-bg-surface` | non-text | 3 | 6.24 ✓ | 8.81 ✓ |
| `color-info` | `color-info-bg` | non-text | 3 | 5.62 ✓ | 7.74 ✓ |
| `composer-border-draft` | `color-bg-surface` | non-text | 3 | 6.33 ✓ | 8.84 ✓ |
| `composer-border-draft` | `color-bg-page` | non-text | 3 | 6.06 ✓ | 9.31 ✓ |
| `run-status-queued-fg` | `run-status-queued-bg` | text | 4.5 | 6.78 ✓ | 7.50 ✓ |
| `run-status-queued-icon` | `run-status-queued-bg` | non-text | 3 | 6.78 ✓ | 7.50 ✓ |
| `run-status-queued-icon` | `color-bg-surface` | non-text | 3 | 7.46 ✓ | 7.81 ✓ |
| `run-status-starting-fg` | `run-status-starting-bg` | text | 4.5 | 6.78 ✓ | 7.50 ✓ |
| `run-status-starting-icon` | `run-status-starting-bg` | non-text | 3 | 6.78 ✓ | 7.50 ✓ |
| `run-status-starting-icon` | `color-bg-surface` | non-text | 3 | 7.46 ✓ | 7.81 ✓ |
| `run-status-running-fg` | `run-status-running-bg` | text | 4.5 | 6.71 ✓ | 6.29 ✓ |
| `run-status-running-icon` | `run-status-running-bg` | non-text | 3 | 6.71 ✓ | 6.29 ✓ |
| `run-status-running-icon` | `color-bg-surface` | non-text | 3 | 8.14 ✓ | 7.73 ✓ |
| `run-status-waiting-fg` | `run-status-waiting-bg` | text | 4.5 | 5.62 ✓ | 7.74 ✓ |
| `run-status-waiting-icon` | `run-status-waiting-bg` | non-text | 3 | 5.62 ✓ | 7.74 ✓ |
| `run-status-waiting-icon` | `color-bg-surface` | non-text | 3 | 6.24 ✓ | 8.81 ✓ |
| `run-status-succeeded-fg` | `run-status-succeeded-bg` | text | 4.5 | 4.88 ✓ | 7.68 ✓ |
| `run-status-succeeded-icon` | `run-status-succeeded-bg` | non-text | 3 | 4.88 ✓ | 7.68 ✓ |
| `run-status-succeeded-icon` | `color-bg-surface` | non-text | 3 | 5.38 ✓ | 8.69 ✓ |
| `run-status-failed-fg` | `run-status-failed-bg` | text | 4.5 | 5.83 ✓ | 6.76 ✓ |
| `run-status-failed-icon` | `run-status-failed-bg` | non-text | 3 | 5.83 ✓ | 6.76 ✓ |
| `run-status-failed-icon` | `color-bg-surface` | non-text | 3 | 6.54 ✓ | 7.18 ✓ |
| `run-status-cancelled-fg` | `run-status-cancelled-bg` | text | 4.5 | 6.78 ✓ | 7.50 ✓ |
| `run-status-cancelled-icon` | `run-status-cancelled-bg` | non-text | 3 | 6.78 ✓ | 7.50 ✓ |
| `run-status-cancelled-icon` | `color-bg-surface` | non-text | 3 | 7.46 ✓ | 7.81 ✓ |
| `run-status-timed-out-fg` | `run-status-timed-out-bg` | text | 4.5 | 5.74 ✓ | 7.82 ✓ |
| `run-status-timed-out-icon` | `run-status-timed-out-bg` | non-text | 3 | 5.74 ✓ | 7.82 ✓ |
| `run-status-timed-out-icon` | `color-bg-surface` | non-text | 3 | 6.33 ✓ | 8.84 ✓ |
| `diagram-link-color` | `color-bg-page` | non-text | 3 | 3.78 ✓ | 4.78 ✓ |
| `diagram-link-color` | `color-bg-surface` | non-text | 3 | 3.95 ✓ | 4.54 ✓ |
| `diagram-edge-color-dim` | `color-bg-page` | non-text | 3 | 3.10 ✓ | 3.54 ✓ |
| `diagram-edge-color-dim` | `color-bg-surface` | non-text | 3 | 3.23 ✓ | 3.36 ✓ |
| `diagram-edge-color-active` | `color-bg-page` | non-text | 3 | 7.80 ✓ | 8.15 ✓ |
| `diagram-edge-color-active` | `color-bg-surface` | non-text | 3 | 8.14 ✓ | 7.73 ✓ |
| `diagram-edge-color-failed` | `color-bg-page` | non-text | 3 | 6.26 ✓ | 7.56 ✓ |
| `diagram-edge-color-failed` | `color-bg-surface` | non-text | 3 | 6.54 ✓ | 7.18 ✓ |
<!-- generated:contrast:end -->
