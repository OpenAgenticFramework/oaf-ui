# Tokens: which class to use

For people and LLMs writing screens and components in `oaf-ui`. The values live in
[`tokens.css`](./tokens.css); [`../index.css`](../index.css) turns them into Tailwind classes. Why each value is what it
is (rationale, motion rules, diagram and panel anatomy): the mockups'
[`TOKENS.md`](../../docs/design/ux-redesign/mockups/tokens/TOKENS.md).

## Rules

1. **Classes, not values.** Use the Tailwind classes below. No hex, `rgb()`, palette classes (`bg-red-500` does not
   exist: the palette is off), `z-[60]`, `text-[11px]`, `duration-[250ms]` or other arbitrary values. `oaf/no-raw-colours`
   fails the lint on colours.
2. **Layers.** `--oaf-ref-*` is read only by `tokens.css`. Semantic tokens (`--oaf-color-*`, `--oaf-space-*`, ...) are
   what classes map to. Component tokens (`--oaf-button-*`, `--oaf-diagram-*`, `--oaf-canvas-*`, `--oaf-shell-*`,
   `--oaf-run-status-*`) are read only by that component. Plain CSS (like `canvas/canvas.css`) reads `var(--oaf-*)`
   semantic or component tokens, never `ref`.
3. **Missing a value?** Add a token to `tokens.css` (both themes if it is a colour), map it in `index.css`, list its
   pairs in `contrast.ts`, document it here. Never write the value in place.
4. **Colour never carries meaning alone.** Every status also has an icon and a word.
5. **One accent.** `accent` is for the primary action, links, focus and the current item.
   Never decoration, headings or illustrations. Working, starting, queued, loading, saving and progress use
   `activity`, never `accent`. One named exception: the electric blue tint of `Illustration` equals the accent
   ("Illustrations" under Colour).
6. **Brand.** An installation may override only `--oaf-brand-accent`, `--oaf-brand-accent-dark`,
   `--oaf-brand-radius-scale`, `--oaf-brand-font-sans`, `--oaf-brand-font-display`. Accent hover, selected fill,
   selection and focus derive from the accent through `color-mix`.
7. **No font names in views.** A family is `font-sans`, `font-display` or `font-mono` (the only three: `index.css`
   resets Tailwind's others, so `font-serif` draws nothing); font names live only in `tokens.css` and `fonts/fonts.css`
   (`oaf/no-raw-font-family`, `pnpm check:font-family`; "Display face").
8. **No coloured borders.** No border, outline, ring or side stripe in a colour, anywhere in the product: a line is
   neutral (`border`, `border-strong`, the ink, a ground) or it is not drawn. A state is an icon and a word, on a tint
   when it needs one. Focus rings stay. `oaf/no-colour-borders` (class names) and `pnpm check:border-colour`
   (stylesheets) fail on one ("No coloured borders" below).

## Themes

The default follows the device. Light is the root (`:root`); dark is the `dark` class on `<html>` (`theme.tsx`).
"Follow the system" (`system`) is the theme before sign-in and for every account on `system` (oaf-api creates accounts
with it), and it tracks the system's changes live, so the Auto setting switches the app while it is open.

**The switch stays, by user decision over the HIG (2026-12-27).** The account menu keeps its theme group (Light,
Dark, Follow the system), stored per account (`PATCH /v1/me`). The HIG says otherwise: `dark-mode.md › Best
practices`, "Avoid offering an app-specific appearance setting." The user kept the switch on purpose, as an override
of the device's appearance; do not remove it. Light or dark wins over the system until the person picks "Follow the
system" again.

**First paint.** No theme is written into `index.html`. `public/theme-boot.js`, loaded in `<head>` before the
stylesheet and the app, sets the class from a light or dark choice kept on this device (`localStorage` `oaf.theme`,
written by `theme.tsx` whenever the theme changes or the account's value is adopted, and removed for "system"), or
else from `prefers-color-scheme`. So the page paints the right theme signed in or out, with no flash of the other one
in either system appearance. It is a file of this origin, not an inline script, because the CSP allows script from
`'self'` only (`security-headers.conf`); nginx serves it with `no-cache`, as the page that loads it.
`<meta name="color-scheme" content="light dark">` covers the moment before the stylesheet. The gallery
(`ds-gallery.html`) loads the same script. Other open tabs follow a change at once: `theme.tsx` listens for that
copy's `storage` event and adopts it without storing it again (the tab that changed it already did).

Write one class per role (`bg-surface`), never `dark:` overrides for colours: the token already changes. `dark:` is
only for a structural difference between themes, which should be rare.

### Increased contrast

Each theme has an increased-contrast variant, under `@media (prefers-contrast: more)` in `tokens.css`. It follows the
person's system setting (Increase Contrast on macOS and iOS, a contrast setting elsewhere); there is no switch in the
app. HIG `color.md` › Best practices: "supply light and dark variants, and an increased contrast option for each
variant that provides a significantly higher amount of visual differentiation". The classes stay the same; only these
tokens change (standard → increased, light / dark):

| Token | What changes | Light | Dark |
|---|---|---|---|
| `border` | Decorative lines take the standard control line's value | `gray-100` → `gray-450` (1.26 → 3.99:1 on surface) | `gray-800` → `gray-450` (1.24 → 4.34:1) |
| `border-strong` | Control lines get stronger | `gray-450` → `gray-600` (3.99 → 7.54:1) | `gray-450` → `gray-300` (4.51 → 7.50:1) |
| `fg`, `fg-muted` | Text steps further from the ground | `gray-900`, `gray-600` → `gray-950`, `gray-700` | `gray-75`, `gray-300` → `gray-25`, `gray-200` |
| `fg-subtle` | Takes the standard `fg-muted` value | `gray-500` → `gray-600` (5.39 → 7.54:1) | `gray-400` → `gray-300` (5.52 → 7.50:1) |
| `fg-disabled` | Still exempt, easier to see | `gray-300` → `gray-400` | `gray-600` → `gray-500` |
| `bg-page` against `bg-surface` | A card or panel stands out without its edge | `gray-25` → `gray-75` (1.04 → 1.16:1) | `gray-950` / `gray-925` → `gray-1000` / `gray-900` (1.05 → 1.21:1) |
| `bg-subtle` | One step off the page (lighter in light, so status words keep 4.5:1), so a borderless quiet fill (a chat bubble) keeps its shape | `gray-50` (1.06:1 on the `gray-75` page) | `gray-900` → `gray-850` |
| `bg-inset`, `bg-disabled` | Follow the page step | `gray-75` | `gray-1000`, `gray-900` |
| `bg-hover`, `bg-active` | Hover and pressed step further | `gray-150`, `gray-200` | `gray-800`, `gray-700` |
| `bg-selected` | More accent, so it does not read as hover | accent 12% → 30% | accent 12% → 20% |
| `accent` (`--oaf-brand-accent`, `--oaf-brand-accent-dark`) | One step further from the ground: darker in light, so accent text holds 4.5:1 on the 30% selected fill; lighter in dark | `blue-600` → `blue-700` (5.54 → 4.78:1 on selected) | `blue-300` → `blue-200` (#5fa7ff → #7db8ff; 4.88 → 5.60:1 on the 20% selected fill, 6.45 → 7.76:1 on the quiet fill) |
| `selection` | Text selection steps past the selected fill, so selected text in a selected row still shows | accent 30% → 45% | 30% (selected is 20%) |
| `activity-ring-track` | The working ring's neutral track | `border` → `border-strong` | same |
| `activity-sheen` | The working ring's head is a gap of the ground on the `border-strong` track | `fg-muted` → `bg-surface` | same |
| `diagram-edge-color-dim` | Idle edges | `gray-400` → `gray-500` | `gray-500` → `gray-400` |
| `--oaf-focus-ring-width` | A wider focus ring | 2 → 3 px | same |

The page ground's dot grid is off here (`--oaf-page-ground-image: none`, "Page ground" below); the diagram canvas keeps
its own grid, which follows `border`.

Status colours keep their values; the light accent takes one darker step (#0050d7 → #0044be, `--oaf-ref-blue-700`,
"Accent decision B" under Colour), so accent text holds 4.5:1 on the 30% selected fill; the dark accent takes one
lighter step (#5fa7ff → #7db8ff, `--oaf-ref-blue-200`). They pass on the new grounds and keep 40 degrees of hue from the accent. `pnpm check:contrast` checks every
pair below in both themes of both variants, and with increased contrast also the fill steps (`STEP_PAIRS` in `contrast.ts`, at least 1.15:1): page and surface, hover, pressed and selected against
the grounds, and selected against hover; the quiet fill against the page and the surface (`SUBTLE_STEP_PAIRS`, never
flatter than the standard theme's 1.05:1). Tinted panels have no edge in a tone in any theme ("No coloured borders"). To check a brand override with it, run `pnpm check:contrast its-brand.css`
as usual: the override is read after `tokens.css` in both variants. A brand stylesheet may set its own
increased-contrast accent inside its own `@media (prefers-contrast: more)` block; the check reads that too. To look at
it in a browser: Chromium DevTools > Rendering > "Emulate CSS media feature prefers-contrast", or Playwright
`page.emulateMedia({ contrast: "more" })` (`e2e/contrast-more.spec.ts`).

### Forced colours

Forced colours (Windows contrast themes, `forced-colors: active`) is not this variant: the browser replaces every colour
with system colours and paints every fill as the ground. [`forced-colors.css`](./forced-colors.css) gives back the
states a fill or a line colour carried: a highlighted menu or list option (Radix `data-highlighted`; a custom
listbox marks its active option `data-active`) and the current page link take `Highlight` / `HighlightText`, only
the selected tab keeps a line (the panel's tab row keeps its rule as a `CanvasText` border, since its usual rule is a
shadow), a toggle that is on gets an outline. Focus rings
are outlines and stay. A component that marks a state only with a fill or a line colour adds a `forced-colors:` rule in
system colours (`forced-colors:aria-[current=true]:border-[Highlight]`, as `CanvasOutline` does). The page ground's dots are off (`tokens.css`, "Page ground"). Never use
`forced-colors` for the increased-contrast variant, or the reverse.

## Colour

Background classes (`bg-*`), and where they go:

| Class | Use | Don't use for |
|---|---|---|
| `bg-page` | App background, main area | Inside cards or panels |
| `bg-surface` | Cards, panels, inputs, dialogs, menus | Hover or selected fills |
| `bg-subtle` | Quiet fills: table head, inline code, user bubble, skeleton | Anything that must look clickable at rest |
| `bg-surface-hover` | `hover:` of ghost/secondary controls, rows, menu items | At rest |
| `bg-surface-active` | `active:` (pressed) of neutral controls | Selection |
| `bg-inset` | Recessed: code blocks, raw technical detail | Whole sections |
| `bg-selected` | The current item: nav item, tab, option, row. The current nav item also draws its label and icon in `text-accent`: its fill alone sits 1.04 to 1.10:1 from a hovered row's | Decoration or status |
| `bg-disabled` | Disabled controls (with `text-fg-disabled`) | Read-only content |
| `bg-overlay` | Scrim behind modal dialogs and sheets | Behind popovers and menus |
| `bg-canvas` | The diagram / edit canvas ground | Anything else |
| `bg-success-bg` `bg-warning-bg` `bg-danger-bg` `bg-info-bg` | Tint behind a banner or badge of that tone | Large areas |
| `bg-activity-bg` | Tint behind something busy for the person: a working badge, a busy button, a loading label | Done or idle states |
| `bg-needs-you-bg` | Tint behind a Needs you banner or row | The Needs you badge (solid, below) |
| `bg-needs-you` | The solid Needs you badge, with `text-fg-on-needs-you` (the one solid status) | Any other status |
| `bg-blocked-bg` `bg-offline-bg` `bg-online-bg` `bg-empty-bg` | Tints of the aliases below (warning, warning, success, info) | Large areas |
| `bg-activity-track` | The track of a loading or progress bar | Anything else |
| `bg-skeleton` | A skeleton block while content loads (neutral; `fb-sheen` adds the sheen) | Empty states |

Text and icon classes (`text-*`, also `fill-*`/`stroke-*`):

| Class | Use | Don't use for |
|---|---|---|
| `text-fg` | Default text and icons | On accent or danger fills |
| `text-fg-muted` | Secondary text: hints, meta, inactive tabs, idle icons | The only copy of essential information |
| `text-fg-subtle` | Placeholders, timestamps, keyboard hints | Body copy; on hover/active fills |
| `text-fg-disabled` | Disabled controls only (contrast-exempt; add the reason) | Anything usable |
| `text-fg-on-accent` | On `bg-accent` / `bg-accent-hover` | Anywhere else |
| `text-fg-on-danger` | On `bg-danger` / `bg-danger-hover` | Anywhere else |
| `text-accent` | Links, the current item's label | Headings, decoration |
| `text-success` `text-warning` `text-danger` `text-info` | Outcome text and icons, with a word or icon | Primary actions (accent), validation before the person acted |
| `text-activity` | Working, starting, queued, loading, saving, progress: the gerund, its spinner, the bar | Done, the current item (accent) |
| `text-needs-you` | A person must act: "Needs you", the hand icon, the waiting ring | Neutral information (info) |
| `text-fg-on-needs-you` | On `bg-needs-you` only | Anywhere else |
| `text-blocked` `text-offline` `text-online` `text-empty` | Aliases: blocked and offline = warning, back online = success, empty = info. Use the alias that names the state, so a later change of tone is one token | Other meanings of that tone |

Lines: `border-border` is decorative (card edges, dividers). `border-border-strong` marks a control a person must find
(input, select, checkbox, composer; ≥ 3:1), and a selected or open item beside its tint. No line takes a tone or the
accent ("No coloured borders"). Focus:
`outline-focus` / `ring-focus`, but the global `:focus-visible` rule already draws the ring (`focus-ring` utility for a
wrapper).
A canvas step's outline is a non-text part of the interface (WCAG 2.2 SC 1.4.11, 3:1), so it is `border-strong`, never `border`:
an idle step is solid on `surface`, an unused one dashed on `page`; both measure the `border-strong` / `bg-canvas` pair.

Fills that are actions: `bg-accent hover:bg-accent-hover text-fg-on-accent` (one primary action per region),
`bg-danger hover:bg-danger-hover text-fg-on-danger` (the `danger` Button variant: only a destructive side effect the
person did not pick, or a standalone destructive button that opens its confirmation). The confirm of a destructive
action the person chose is the accent primary (oaf-ui#437, HIG `alerts.md`: "Use the destructive style to identify a
button that performs a destructive action people didn't deliberately choose"; COMPONENTS.md, "Destructive button rule").

**Allowed pairings** are exactly the pairs in [`contrast.ts`](./contrast.ts) (`TEXT_PAIRS` ≥ 4.5:1, `NON_TEXT_PAIRS`
≥ 3:1), checked in both themes by `pnpm check:contrast` and the unit test. In short:

| On | Text | Icons, control edges (≥ 3:1) |
|---|---|---|
| `page`, `surface`, `subtle`, `canvas` | `fg`, `fg-muted`, `fg-subtle`, `accent`, `success/warning/danger/info`, `activity`, `needs-you`, the aliases (not on canvas) | `border-strong`, `accent`, `focus`, status colours, `activity`, `needs-you`, every tone icon |
| `surface-hover`, `inset`, `selected` | `fg`, `fg-muted` (`accent` on `selected` and `surface-hover`: a card's title link or button while the card is hovered or focused) | `border-strong`, `fg`, `focus` |
| `surface-active` | `fg`, plus `fg-muted` and `accent` on a pressed card that is one control (template card) | `focus` |
| `accent`, `accent-hover` | `fg-on-accent` | — |
| `danger`, `danger-hover` | `fg-on-danger` | — |
| `success-bg` … `info-bg`, `activity-bg`, `needs-you-bg`, the alias tints | `fg`, `fg-muted`, the matching tone | the matching tone |
| `needs-you` (the solid badge) | `fg-on-needs-you` | none |
| `fg` (inverted chip, tooltip) | `page`, `surface` | — |

A pair that is not listed is not allowed: add it to `contrast.ts` and make it pass first.

**Distinct from the accent.** `check:contrast` also checks that `activity`, `needs-you`, `success`, `warning`, `danger`
and `info` each sit at least 40 degrees of OKLCH hue from `accent`, in both themes (today, light / dark: activity
85 / 86, needs you and info 48 / 46, success 111 / 99, danger 127 / 132, warning 165 / 176; the command prints them). An
installation checks its brand override with `pnpm check:contrast its-brand.css` (both themes, standard and increased
contrast); if a status fails, change the accent, not the status.

**Accent decision B (user, 2026-12-28).** The accent is the brighter blue: #0050d7 (light, `--oaf-ref-blue-600`),
#5fa7ff (dark, `--oaf-ref-blue-300`), and #0044be (`--oaf-ref-blue-700`) as the light accent under increased contrast,
so accent text holds 4.5:1 on the 30% selected fill (4.78; #0050d7 there gives 4.08). It replaces accent C (#2c4a9e /
#8ea9ee) in oaf-ui. The dark value is not the reference's #4bb2f6, which sits 32 degrees from the dark teal (needs you,
info); #5fa7ff sits 46. Hue distance from the accent (OKLCH, light / dark): activity 85 / 86, needs you and info 48 / 46,
success 111 / 99, danger 127 / 132, warning 165 / 176. Avatar hues and status tones are unchanged. The landing keeps
its own accent until the user decides otherwise. Installations can still override `--oaf-brand-accent` and
`--oaf-brand-accent-dark` (rule 6); `pnpm check:contrast` checks the override. The increased-contrast blue is set on
`--oaf-brand-accent` inside `@media (prefers-contrast: more)` on `:root` in `tokens.css`, so an installation's `:root`
override, read after `tokens.css`, wins there too: its accent stays the same with increased contrast unless its
stylesheet brings its own `@media (prefers-contrast: more)` value (see "Increased contrast"). With increased contrast
dark takes #7db8ff (`--oaf-ref-blue-200`, set on `--oaf-brand-accent-dark` the same way), an addition to R3 that
follows HIG `color.md` › Best practices ("an increased contrast option for each variant"): 7.76:1 on the quiet fill,
5.60 on the 20% selected fill, 10.17 on the black page, `fg-on-accent` on it 9.17; hue distance 45 from the dark teal
and 87 from activity. The standard values above are unchanged.

**Neutrals N1 (user, 2026-12-28).** The `--oaf-ref-gray-*` ramp is not a pure grey: it carries a very slight true-blue
cast (OKLCH hue 248 to 258, chroma 0.015 at most; the two lightest steps, `gray-25` and `gray-50`, read hue 264.5 at
chroma 0.003 after 8-bit rounding), never violet. Each step keeps about the relative luminance of the pure grey it
replaced, so every contrast pair holds (the closest pairs moved by 0.03 or less). `gray-0` and `gray-1000` stay white
and black. The semantic tokens map to the same steps as before, in both themes and with increased contrast.
`check:contrast` fails if a grey step has chroma above 0.015, or chroma 0.005 or more at a hue from 265 to 345 degrees
(lilac to magenta; `NEUTRAL_MAX_CHROMA`, `NEUTRAL_TINT_CHROMA`, `VIOLET_HUES` in `contrast.ts`).

### Run and node status

One vocabulary (mockups TOKENS.md §5). Each state has three colours: `run-<state>` (icon and line, ≥ 3:1), `run-<state>-bg`
(fill), `run-<state>-fg` (text on that fill).

| API state | Classes | Label | Tone | Icon and motion (reduced motion) |
|---|---|---|---|---|
| `queued` | `run-queued*` | Queued | activity | hourglass turning, `fb-spin-slow` (still) |
| `starting` | `run-starting*` | Starting | activity | spinner, `fb-spin` (still) |
| `running` | `run-running*` | Working | activity | spinner `fb-spin` (`ActivitySpinner`: still dashed circle); card `fb-sweep-ring`, node the sweep in its shape (dotted track) |
| `waiting` | `run-waiting*` | Needs you | needs you, solid: `--oaf-run-status-waiting-fill` / `-on-fill` / `-ring` | hand; `fb-ring-attention` until seen (3 px static ring) |
| `succeeded` | `run-succeeded*` | Done | success | check `fb-draw` + `fb-ring-once` (static 2 px ring for 4 s) |
| `failed` | `run-failed*` | Failed | danger | circle-x `fb-draw` + `fb-ring-once` (static 2 px ring for 4 s) |
| `timed_out` | `run-timed-out*` | Timed out | warning, its own state (not failed) | timer-off `fb-tilt-once` (none) |
| `cancelled` | `run-cancelled*` | Cancelled | neutral | none |
| (node) not reached yet | `status-waiting` (`--oaf-run-status-pending-*`) | Waiting | neutral | none |
| (node) `skipped` | `run-skipped*` | Skipped | neutral, fill dimmed | none |

Queued and starting share the activity tone with running: the icon and the word tell them apart. Needs you is the
only solid status badge: a shape cue that survives colour blindness and a rebrand.

The workflow node states keep their classes, which map onto the same tokens: `status-waiting` → pending (a step not
reached yet, neutral),
`status-running` → running, `status-done` → succeeded, `status-failed` → failed, `status-skipped` → skipped,
`status-waiting_for_person` → waiting. Use `StatusBadge` rather than composing these by hand.

Diagram lines (component use only): `stroke-diagram-link`, `-edge-dim`, `-edge-active` (the activity tone), `-edge-failed`,
`-edge-passed`. Every diagram edge is drawn with still calm dashes and an arrowhead at its target
(`--oaf-diagram-edge-flow-calm-dash` / `-gap`, 12 / 4). The dashes travel towards the target (`-calm-duration`,
1600 ms) only while the person points at or focuses the edge or one of its steps; a live run's edge into a working
step flows at `--oaf-diagram-edge-flow-duration`, 900 ms. Under reduced motion nothing moves, and the dashes, the
arrowhead and a chevron at the middle of each edge show the way (LAYOUT.md, "Diagram edges").
QR codes: `bg-qr-light` / `fill-qr-dark`, black on white in both themes on purpose.

### Agent avatars

Every agent has an avatar: the picture its makers uploaded (`avatar_file_id`), else a robot drawn from its stored
seed (`avatar_seed`; `src/ds/avatar/robot.ts`, the algorithm is written there). Use `AgentRobotAvatar` from
`src/ds/avatar` with `robotSeed`; never draw one by hand.

- **The seed is stored, and robots are unique in a workspace.** Every agent keeps `avatar_seed` (glue M06 amendment,
  OpenAgenticFramework#240). Agents made before seeds existed have their own id as seed, so their robots did not
  change; the API hands out seeds for new ones. No two live agents of a workspace have the same robot at 16 and 20 px:
  the API compares `robotKey(seed)`, hue, head, eyes, antenna and corners, the traits the small drawing has
  (`(((hue * 6 + head) * 8 + eyes) * 5 + antenna) * 12 + corners`, 20,928 robots). The key is shared with oaf-api and
  pinned by `robot_keys.json` (`robot.key.test.ts`); a trait that one day draws below 24 px would change it, and so
  needs the API and a migration too. A seed the person picked (Another robot) that another agent took just before
  is replaced by a free one, and the screen says so beside the robot. Distinct keys mean never identical, not never
  alike.
- **Where the seed comes from.** A place that holds the agent passes its `avatar_seed`; a place that knows only the
  id gets it from the agent directory with the picture (`AgentAvatarById`, `AgentStepAvatar`, `readable.ts`). For an
  id its lists do not have (an agent the person may not read, or a deleted one), `AgentRobotAvatar` asks
  `lookupAgentRobots` (`agentRobots.ts`: the ids of one moment in one request, each answer kept like the directory's).
- **Never the wrong robot first.** While the seed is not known yet (the place passes `pending` while its own read is
  out; then the lookup, for an id that read did not have), the avatar is its empty tile at the same size (`--oaf-avatar-pending-tint`, no drawing, `aria-hidden` like the
  robot), so no robot shows and then changes. An id neither knows, or a lookup that fails, draws the robot of the id,
  which is the seed of every agent made before seeds were stored.
- **Wherever an agent is named, its avatar comes first; never a generic glyph or a raw id.** The same agent shows
  the same avatar on every surface (cards, heads, diagram and canvas steps, chat, runs, approvals, Home, settings,
  connections, pickers). The lucide `Bot` glyph stays only where no single agent is named (the nav's Agents, a
  kind column, "All agents and workflows"). A place that knows only the id uses `AgentAvatarById` (the seed and the
  picture from the agent directory, the empty tile until then); a workflow step uses `AgentStepAvatar`. Names,
  seeds and pictures come from the agent directory (every agent the person may read, published or not), so one
  agent never shows two faces on one page.
- **An agent the person may not read** keeps its place with its robot (its seed from the lookup) and the words "An agent
  you can't see" (`runs.trace.agent_unnamed`), never its id and never generic words such as "Agent run", and with
  no link to a page that would refuse. While its name is being read, nothing stands in the name's place.
- **Decorative.** It sits beside the agent's name, which is always shown; it is `aria-hidden` and its `<img>` has
  `alt=""`. It never replaces the name, a status or an action. It is never hidden where its agent is named (the
  user's rule, 2026-12-28): a panel head too narrow for it at 32 px shows it at 20 px.
- **Sizes** (`size`): 16 or 20 inline (a meta line, a chat label), 24 in rows and canvas steps, 28 in the agent's
  diagram tile, 32 in cards and headers; 48 and 64 exist for an empty state or a large head.
- **Colours** are component tokens, read only by `avatar/avatar.css`: `--oaf-avatar-<0..7>-ink` (the robot) and
  `-tint` (its tile), eight hues in both themes, chosen apart from the accent's blue. They are for avatars only:
  never a status, an action, a heading or another illustration. `contrast.ts` checks each ink against its tint and
  the surfaces (`bg-page`, `bg-surface`, `bg-subtle`, `bg-hover`, `bg-selected`, `bg-canvas`), ≥ 3:1 (measured ≥ 5.3:1).
- **Agent templates** have a robot too, drawn from the template's slug (`templateRobotId`, `screens/starters`): the
  same robot on its card (in LED, inside the card's flow drawing, "Illustrations"; no avatar beside the title, user
  2026-12-30), in New agent's template choices (24) and on its form's head (32). A workflow template
  has none. The agent made from a template gets its own robot, a seed the service stores for it (template robots
  are not agents and do not count for uniqueness), and the made screen shows the new robot (48, once, `fb-pop`) and
  uses it on the agent's row (24) and its Open button (16, the button's icon size). Never a generic bot glyph.
- **Traits.** Nine, each one word of the seed's stream in this order: hue (8), head (6), eyes (8), mouth (4),
  antenna (5), ears (2), corners (12), brows (5), expression (4): 1,481,696 combinations at 24 px and up. Below
  24 px the mouth, ears, brows and expression are left out, so 20,928 combinations at 16 and 20 px
  (combinations, not a promise that each one can be told apart at a glance).
  **Corners** (added 2026-12-29) are ink pieces on the head's two top corners (round, pointed or long ears, horns,
  lugs, bolts, double spikes, four with a single piece, or none), drawn under the robot: they change its outline,
  which is what still reads at 16 px (HIG `icons.md`: "Create a recognizable, highly simplified design"), so they
  stay at every size. Same ink, no new colour. They keep about 1 unit (half a pixel at 16 px) clear of the antenna:
  in 10 head and antenna pairs that would touch, the corner moves out and down and the pieces shrink
  (`CORNER_CLEARANCE` in `robot.ts`, measured for every head, antenna and corners option by `robot.test.ts`). The
  square, tv and tall heads with two antennas draw no corners at all (pieces small enough to clear the antennas
  did not read at 16 px), and their `corners` feature is none, so telling robots apart counts them as none.
  **Brows and expression** (added 2026-12-29) are cuts in the tile's colour on the face, drawn only from 24 px
  (at 20 and 16 px a brow is under 1 px and merges with the eyes; HIG `icons.md`: "Consider reducing
  complexity in the small versions"). Brows: none, flat, arched, short, leaning; they keep about 1 unit (0.75 px
  at 24 px) from the eyes and from the head's top edge, and are left out where there is no such room (50 of the
  192 head, eyes and brows combinations, most on the low tv head and the dome). Expression: none, tilted (the
  same mouth, turned 10 degrees), surprise (a small "o") and triangle; it changes the mouth's shape, and a robot
  without a mouth has none (its `expression` is 0). Both are mostly none (about 7 in 10 draw no brows: 6 in 10
  are dealt none, and 1 in 10 more are dealt brows with no room, which their `brows` feature reports as 0; 7 in
  10 keep their mouth), so 45 % of the existing robots look different at 24 px and up and none at 16 and 20 px. Only
  calm faces: no frowning or sad brows, no alarm; a surprised mouth never gets arched brows. The face never
  stands for a run's status, which keeps its own icon and words (HIG `feedback.md`: "display status information
  in a passive way"). Every mouth keeps about 1 unit from the eyes and the head's edge (`robot.test.ts`).
- **Frozen.** The robot's option lists and their order are part of the contract: changing them changes every
  agent's face. A new look is a new style. A new trait is only ever appended as a later word of the stream and
  must leave every earlier feature and shape byte-identical, except what the trait itself is allowed to change
  (the expression swaps the mouth); `robot.golden.test.ts` pins 208 ids, in a commit of its own before each
  trait.

## Space (4 px base)

The numeric scale stays: `p-1` = 4 px, `gap-2` = 8 px, `p-4` = 16 px. Prefer the steps 1, 2, 3, 4, 6, 8, 12, 16; avoid
`.5` steps in new code. Semantic names say why a space is there and are preferred in new components:

| Class suffix | Value | Use |
|---|---|---|
| `inline-xs` / `-sm` / `-md` / `-lg` | 4 / 8 / 12 / 16 | Gaps on a line: icon–label, items in a group, control padding-x, unrelated groups |
| `stack-xs` / `-sm` / `-md` / `-lg` / `-xl` / `-2xl` | 4 / 8 / 16 / 24 / 32 / 48 | Vertical: label–hint, label–control, between fields, panel sections, page sections, empty states |
| `inset-sm` / `-md` / `-lg` | 8 / 16 / 24 | Padding: menus and compact rows, cards and banners, dialogs and panels |
| `gutter` | 32 (16 on mobile/touch) | Page padding left and right |

Examples: `gap-inline-sm`, `px-inline-md`, `space-y-stack-md`, `p-inset-lg`, `px-gutter`.

## Type

Six roles, each a size with its line height (one class sets both). Weights: `font-normal` (`font-regular`), `font-medium`,
`font-semibold`; nothing else exists. Families: `font-sans` (all UI, the system stack), `font-display` (h1/h2, IBM
Plex Sans SemiBold; set by the base layer), `font-mono` (code, ids, data only, never as a style). No view names a font:
see "Display face" and "Body face" below.

| Class | Size/line | Phone (< 600 px) | Weight | Use | Don't use for |
|---|---|---|---|---|---|
| `text-caption` | 12/16 | 12/16 | regular, medium in badges | Badges, meta, timestamps | Body copy, anything essential |
| `text-ui` | 14/20 | 17/22 | regular, medium for labels/buttons | **Default app text**: controls, labels, tables, nav | Long prose |
| `text-body` | 16/24 | 17/22 | regular | Messages, agent answers, prose | Dense tables |
| `text-title` | 18/26 | 20/25 | semibold | h2, dialog and panel titles | The page title |
| `text-heading` | 22/28 | 22/28 | semibold | The page h1 (one per view) | Section titles |
| `text-display` | 28/34 | 28/34 | semibold | h1 of first-use, empty and welcome views | Ordinary pages |

**The phone step.** Under 600 px wide the roles take Apple's default (Large) Dynamic Type sizes, so the default text is
17 px as on an iPhone and each role keeps its place in the hierarchy: caption = Caption 1, ui and body = Body, title =
Title 3, heading = Title 2, display = Title 1 (HIG `typography.md` › Ensuring legibility, "iOS, iPadOS: 17 pt" default;
› Specifications, "Large (default)"). It follows the width only, not touch: a tablet keeps the desktop roles. The class
names do not change; the step lives in `tokens.css`. Write views so a 17 px label still fits (let it wrap, or give the
row room), never by choosing a smaller role on phones.

**Kept divergence: tablets.** A tablet (600 px and wider) keeps the desktop roles, so its default text is 14 px, while
iPadOS's default is 17 pt (`typography.md` › Ensuring legibility, "iOS, iPadOS | 17 pt"). This is a known divergence
from the HIG, kept because the desktop layouts are what tablets show today; touch screens already get 16 px field text
(below). To re-check in wave 4 with a real iPad.

**Field text.** What a person types (`Input`, `Textarea`, `Select`, the chat composer, which uses `Textarea`) wears
`text-field`, the component token `--oaf-input-text-size` / `--oaf-input-text-line`: the ui role at desktop sizes, the
body role on a phone or any touch screen (17 on a phone, 16 on a tablet), so a field is never under 16 px where mobile
Safari zooms in on focus. On phone and touch the DS fields keep that size even when a view passes a smaller text class.
A raw `<input>` or `<textarea>` in a view does not get it: use the DS field.

**Scaling with the person's text size.** Every size, line height, control and icon size is `rem`, so all of it follows
the browser's text size setting (HIG `accessibility.md` › Support larger text sizes: "at least 200 percent"). Never set
a font size, line height, or the size of a control or an icon beside text in `px`; `px` is for borders, rings, hairlines,
and container and panel widths. A box that holds a label is `rem` too, so the label never clips: the navigation drawer
(`--oaf-container-sidebar`) and rail, the ribbons' room, the panel name's floor. Check a new screen at 200 % text
(`html { font-size: 200% }`): nothing clipped or overlapping, the hierarchy still readable; a row of tabs that outgrows
its panel scrolls sideways. That method scales the rem sizes but not the media queries; the browser's real text size
setting also moves the `rem`/`em` breakpoints, so Tailwind's `lg:` (64rem), where the shell docks its drawer, comes later
(at 200 %, 2048 px), while the px breakpoints (600, 960) do not move in either case. Check docking with the real
setting when a layout depends on it. The root stays the browser's own size; `font: -apple-system-body` on `html` is not used:
the WebKit we test with ignores it (the root stays 16 px, desktop and iPhone emulation), so its effect cannot be checked
here, and it is expected to follow the system body size, which on a Mac is under 16 px and would shrink the desktop
scale (not measured; to re-check on real devices).

Legacy aliases (existing screens; new code uses the role): `text-xs` = caption, `text-sm` = ui, `text-base` = body,
`text-lg` = title, `text-xl` and `text-2xl` = heading. `text-3xl` and up do not exist.

### Display face

h1 and h2 draw **IBM Plex Sans SemiBold** (user decision, 2026-12-28: "ibm plex sans, pero recuerda tokenizarlo para
poder modificarlo fácilmente si es necesario"). Body copy, labels and controls stay on the system stack (HIG
`branding.md › Best practices`: "use a custom font for headlines and subheadings while using system fonts for body copy
and captions, because the system fonts are designed for optimal legibility at small sizes").

- **The token.** One line in `tokens.css` holds the whole stack:
  `--oaf-brand-font-display: "IBM Plex Sans", "IBM Plex Sans Fallback", var(--oaf-brand-font-sans);`. It reaches the page
  through `--oaf-font-family-display`: the base layer's h1 and h2 (`index.css`), the `font-display` class and the panel
  title (`components/layout.css`). Changing the face = this line, the files and `@font-face` rules in
  `fonts/fonts.css`, and the fallback numbers.
- **Where it applies.** Only h1, h2, the panel title (`.oaf-panel-head__title`, an h1 or h2) and `font-display`.
  Never body text, labels, buttons, fields or tables. An h1 or h2 drawn at label size (`text-caption`, `text-ui` and
  their aliases `text-xs`, `text-sm`) reads as a label and keeps the system face: the base layer says so, so no view
  has to (HIG `branding.md › Best practices`, "system fonts for body copy and captions"). A heading that should carry
  the display face uses `text-title` or larger. The files carry weight 600 only, so every display-face heading draws
  semibold.
- **The files.** [`fonts/`](./fonts/) holds IBM's own split webfonts from `@ibm/plex-sans` 2.0.0
  (https://github.com/ibm/plex, `fonts/split/woff2` of the npm tarball), **unmodified**, and the package's licence:

  | File | Covers | sha256 |
  |---|---|---|
  | `IBMPlexSans-SemiBold-Latin1.woff2` (22,736 B) | latin: English, Spanish (accents, ñ, ¿, ¡, €) | `8251b7fc61b580c2f52550fa69b3c49fb94fc333815ad301ca6b1f6d15420f85` |
  | `IBMPlexSans-SemiBold-Latin2.woff2` (15,428 B) | latin-ext | `d32864469edfe58b5f5b5b4d8a31a80779a93a26fddb545b60a0774291a98df5` |
  | `IBMPlexSans-SemiBold-Latin3.woff2` (8,792 B) | latin-ext (Vietnamese) | `747963ba7905ecafa3b7d232e04b089d016a99ca9f3fcfa1ab1bdf96ce6f4238` |
  | `IBMPlexSans-LICENSE.txt` | SIL Open Font License 1.1 | `91c25c350d3cac39da2736d74f7ba37ef648f5237a4e330a240615bc8d8c4360` |

  `fonts/fonts.css` is the one place with `@font-face` rules: weight 600, `font-display: swap`, IBM's `unicode-range`
  values from the package's `css/ibm-plex-sans-all.css` (a page loads only the files its characters need; an English
  or Spanish page loads Latin1 only), and no `local()`, so every device draws the same file. Vite bundles them from
  the app's own origin: the CSP's `font-src 'self' data:` stays as it is, and no CDN is used.
  `fonts/manifest.json` lists the files with their sha256; `pnpm check:notices` and `check:licences` read it (the
  "Bundled assets" section of `THIRD_PARTY_NOTICES.md`) and fail when a file is not the one listed.
- **Do not add the npm package.** `@ibm/plex-sans` 2.0.0 runs `ibmtelemetry` on `postinstall` and depends on
  `@ibm/telemetry-js`. To update, download the tarball from the npm registry, extract it with `tar`, copy the files from
  `fonts/split/woff2/`, and update the sha256 values here and in `manifest.json`.
- **The reserved name.** The licence reserves the name "Plex". IBM's files ship unmodified and keep their name. A subset
  or any other change we make ourselves is a Modified Version under the OFL and must be renamed (no "Plex" in its
  family name); prefer IBM's own subsets.
- **The fallback face.** While the file loads (`swap`), titles draw "IBM Plex Sans Fallback": Arial Bold, Arial-BoldMT,
  Liberation Sans Bold or Helvetica Bold (`local()`), scaled to Plex's metrics, so a title keeps its width and line
  box when the file arrives. `size-adjust: 97%; ascent-override: 105.7%; descent-override: 28.4%;
  line-gap-override: 0%`. The system UI font is not used here because it is not metric-matched to Plex.
  To recompute (with fontTools: `pip install fonttools brotli`):
  - `size-adjust` = the advance width of a sample of our titles in Plex SemiBold divided by its width in Liberation
    Sans Bold (metric-compatible with Arial Bold), both in em: sum `hmtx` advances over `getBestCmap()` for every
    character, divided by `head.unitsPerEm`. The sample is every `*title` string in `src/i18n/en.json` and `es.json`;
    on 2026-12-28 it measured 96.6 % (248 titles, Liberation Sans 2.1.5), rounded to 97 %.
  - `ascent-override` = Plex `hhea.ascent` / `unitsPerEm` / size-adjust = 1025 / 1000 / 0.97 = 105.7 %.
  - `descent-override` = -`hhea.descent` / `unitsPerEm` / size-adjust = 275 / 1000 / 0.97 = 28.4 %.
  - `line-gap-override` = `hhea.lineGap` / `unitsPerEm` / size-adjust = 0 %.
  - Where none of the `local()` faces exists (Android, most Linux without Liberation), the fallback is skipped and
    the title draws the body stack at 600 until the file arrives, without metric matching: a small shift on swap.
- **Accessibility.** Titles are `rem`, so the browser's text size scales them like everything else (HIG `typography.md
  › Using custom fonts`: "If you use a custom font, make sure it implements the same behaviors"). The web has no Bold
  Text signal; the titles are already semibold. Known limit: with Bold Text on, iOS may thicken the system-face body
  while titles stay at 600; to check on a device.
- **An installation's own face.** Rule 6: override `--oaf-brand-font-display`. A web font then needs its own
  `@font-face`, served from the same origin (the CSP allows no other font source).
- **The guard.** `oaf/no-raw-font-family` fails the lint on a `fontFamily` or `font-family` value in TypeScript other
  than `var(--oaf-font-family-*)` or `inherit`, and on a `font-[...]` class. `pnpm check:font-family` (in CI) does the
  same for every stylesheet under `src/`, except `tokens.css` and `fonts/fonts.css`, the only two files that name a
  font.

### Body face

Body face: `--oaf-brand-font-sans`, the system stack (`ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto,
"Helvetica Neue", Arial, sans-serif`), read through `--oaf-font-family-sans` by the base layer and the `font-sans` class.
To switch, edit this line and add its `@font-face` to `src/ds/fonts/fonts.css`. The same guard keeps every component on
the token. Switching the body to a custom face needs the HIG answer first: `branding.md › Best practices` asks for
system fonts in body copy and captions, and `typography.md › Using custom fonts` asks a custom font to implement the
behaviours system fonts have (Dynamic Type, Bold Text). IBM Plex Sans for body would also add the 400 and 500 weights
and a fallback face for each.

### Illustrations

**Illustrations (user, 2026-12-28).** Rule 5 exception: the `Illustration` component's electric blue tint may equal
the accent. Only there: decorative, `aria-hidden`, never a control, a link or a state.

Our own line drawings, LED style (decision 7 of the visual set, "Drawings, full scope"): `Illustration` from
`src/ds/illustration` with a named drawing (`name`), or a card's flow (`flow`, below). The drawings are inline SVG drawn for oaf-ui and versioned in
`src/ds/illustration/drawings.tsx`; nothing is copied from another product or picture. Never draw one in a view.

- **Vocabulary.** OAF's diagram in miniature: steps as rounded boxes and circles, edges with a chevron, left to right
  in the data-flow direction; plus the plain objects a screen talks about (a page, an envelope, a ticket, a tray, a
  list). No people, scenes, logos or isometric views. Each drawing says something true about its screen.
- **Rendering.** Each shape is drawn twice: a faint solid trace (`--oaf-illustration-stroke` 1 px at
  `--oaf-illustration-trace-opacity` 22 %) and rows of round dots over it (`--oaf-illustration-dot-size` 1.7 px every
  `--oaf-illustration-dot-pitch` 3.2 user units). Node dots are solid: `fill="currentColor" stroke="none"` are
  attributes on each `nd` circle in `drawings.tsx`, because a stylesheet rule does not reach the copies inside
  `<use>` (they would show as a ring of dots). One or two shapes may hold a faint dot grid
  (`--oaf-illustration-fill-opacity` 45 %). One tint per drawing.
- **Panel.** Its own solid panel (`--oaf-illustration-panel`: `bg-subtle` in light; in dark the near-black page colour
  inside the raised card, `bg-surface`, of an empty state), with the card radius (`--oaf-illustration-radius`) and a
  decorative hairline (`--oaf-illustration-border`, `border`; `CanvasText` in forced colours), so no page dot falls
  inside a drawing and the panel holds its shape on any ground. Sizes, in pixels (the panel holds a picture of a
  fixed size, so larger text grows the words around it, never an empty panel): `--oaf-illustration-panel-width` by
  `-height`, 176 by 104 (160 by 96 under 600 px) for empty states, onboarding and the blocked page, the 152 by 80
  drawing at 1x on both, so the dots fall on whole pixels; `--oaf-illustration-band-height` 84, as wide as the card,
  for Home's example cards, the 120 by 56 drawing at 1.25x (150 by 70, the approved mockup); under 600 px the band is
  a thumbnail, `--oaf-illustration-thumb-width` by `-height` 76 by 44 with the drawing at
  `--oaf-illustration-thumb-drawing-width` by `-height` 72 by 34.
- **Tints** (`data-tint`, fixed per drawing, never chosen by the caller): white-grey `--oaf-illustration-line`
  (`gray-600` light, `gray-150` dark) for workflow examples, no match and every other empty state; electric blue
  `--oaf-illustration-blue` (= `accent`) for agent examples, the agents empty state and onboarding; teal
  `--oaf-illustration-teal` (= `needs-you`) only on the Needs you screen. `--oaf-illustration-tone` is the drawing's
  tint, set by `illustration.css`. On their panels (`check:contrast`, non-text, needs 3): light line 6.85, blue 6.10,
  teal 5.67; dark line 13.63, blue 7.63, teal 9.31; with increased contrast full ink, 17.21 light and 20.11 dark.
- **Glow and wash.** Dark: a soft glow, two drop-shadows in the tint (`--oaf-illustration-glow`), only on the
  drawing, never on text, controls, focus rings or the canvas. Light: no glow; a soft radial wash of the tint behind
  the drawing (`--oaf-illustration-wash` 7 %).
- **Modes.** Increased contrast: solid 2 px lines (`--oaf-illustration-stroke-more`) in full ink (`fg`), no dots, no
  grid, no glow, no wash. Forced colours: solid 2 px lines in `CanvasText` on `Canvas`, no dots, grid, glow or wash.
  Reduced transparency: no glow, no wash (the dots stay).
- **Motion.** One draw-in, left to right, over `duration-illustrate` (640 ms, `ease-out`): a mask that opens by
  `transform`. The draw-in never loops. The one loop is a card's flow drawing (`flow`): a light runs through it from
  input to output only while its card is hovered or holds the focus ("Motion" above). Nothing moves under reduced
  motion. `draw={false}` skips it where it would repeat often
  (`motion.md` › Providing feedback): `NoMatch`, which comes and goes while a person types, Home's example cards, and
  the empty states seen most often, the Needs you inbox and Runs (`EmptyState draw={false}`; `motion.md` › Best
  practices: "In apps, generally avoid adding motion to UI interactions that occur frequently").
- **Phones.** `hideOnPhone` leaves a drawing out under 600 px where it would push the task down: the onboarding
  questions (`layout.md` › Size classes: "you can change the amount of functionality that's visible onscreen as the
  amount of space changes"). Home's folded example cards keep the drawing as a 76 by 44 thumbnail beside the title
  (the approved mockup). A narrow card stacks: the kind goes under the title when the card is narrower than 22 rem
  (a 360 px phone, or larger text), and the thumbnail goes above the words under 11 rem (a phone at 200 % text), so no
  word is cut
  (`typography.md` › Supporting Dynamic Type: "consider using a stacked layout where text appears above secondary
  items").
- **A card's flow** (`flow`, `flow.tsx`; user, 2026-12-29): the strip at the top of a template card and of a
  workflow card is a drawing laid out from the card's data, never a picture per card: the input's symbol, the steps of
  the main path (a box per step, its kind inside: a dot for a tool, eyes and an antenna for an agent, a person's check
  under it for an approval, a diamond with a side route for a decision, an hourglass for a wait, two lines for a
  transform, a box behind for a repeat or a step that runs once per item, a line over a step that an earlier one feeds
  past), the output's symbol. An agent template's middle is its own robot (its avatar's traits, in LED). Repeats of
  a kind in a row draw once; more than three steps draw the first, three dots and the last, so every strip is one
  size and nothing overlaps; an incomplete draft's unclassified slots are dim, "under construction". Size `strip`:
  `--oaf-illustration-strip-height` 76, as wide as the card, the 200 by 48 drawing at 1.25x
  (`--oaf-illustration-strip-drawing-width` by `-height`, 250 by 60); under 600 px 60 high with the drawing at 1x
  (200 by 48). Tint: `line` for a workflow, `blue` for an agent. Like Home's cards, the card is the one container: the
  panel's hairline is transparent outside forced colours. The symbols live in `flowSymbols.tsx` only (a new slug
  needs its symbol there and its words in `i18n/lazy/flowTrio.json`). Its card says the flow in one sentence for a
  screen reader (`FlowSentence`, screen-reader-only text after the title), since the drawing is `aria-hidden`.
- **Meaning.** Always decoration: the panel is `aria-hidden`, never a control, a link or a state. The words beside it
  carry the meaning; a status stays on the status tokens and is written in words (the blocked page's "Can't open",
  in the blocked tone with its icon, under a neutral drawing).
- **Where** (the names in `drawings.tsx`): every `EmptyState` (the area's own drawing, `runs`, `agents`, `workflows`,
  `connections`, `templates`, `needsYou`; otherwise `empty`), every `NoMatch` (`noMatch`), the blocked page
  (`blocked`, `notFound`), onboarding (`onboarding`, then `onboardingAsk` during the questions) and Home's four example
  cards (`exampleNews`, `exampleEmail`, `exampleTriage`, `exampleNotes`; the cards are raised, `bg-surface`, so the
  dark panel reads inside them, and on phones, where the cards fold to one line, the drawing is a thumbnail), and a
  card's flow on Templates and the Workflows list (`flow`). Not on list rows, toolbars, the canvas (the
  empty canvas keeps its 56 px tile, `--oaf-feedback-tile`) or next to an agent's avatar in its place: drawings never
  replace avatars.

HIG (apple-design skill, `references/hig/`):

| Topic | HIG | What we do |
|---|---|---|
| Glow and dots | `branding.md` › Best practices: "Ensure branding always defers to content" | Only inside decorative, aria-hidden drawings on their own panel |
| Increased contrast | `color.md` › Best practices: "Make sure all your app's colors work well in light, dark, and increased contrast contexts" | Solid 2 px lines in full ink, no dots, no glow, no wash |
| Reduced transparency | `dark-mode.md` › Best practices: test "with Increase Contrast and Reduce Transparency turned on (both separately and together)" | No glow, no wash |
| Frequent screens | `motion.md` › Providing feedback: "In apps, generally avoid adding motion to UI interactions that occur frequently" | No draw-in on Home, `NoMatch`, the Needs you inbox and Runs |
| Larger text | `typography.md` › Supporting Dynamic Type: "consider using a stacked layout where text appears above secondary items" | Panels in pixels; Home's phone cards stack the kind, then the thumbnail, as text grows |
| Motion | `motion.md` › Providing feedback: "Don't add motion for the sake of adding motion" | One 640 ms draw-in, no loop; a flow drawing's light only while its card is hovered or focused; none under reduced motion |
| Colour meaning | `color.md` › Best practices: "Avoid using the same color to mean different things" | Teal only on the Needs you screen; a status never by a drawing's colour |
| Forced colours | No HIG page: a web-only mode (our judgment) | `CanvasText` solid lines |

## Page ground

**Page ground (user, 2026-12-28).** Every page shows the diagram canvas's dot grid (`--oaf-page-dot-*`: 2 px every
24 px in `border`), decided by the user on 2026-12-28. Texture only: text never sits on a dot (loose text on a plate of
`bg-page`, the rest on surfaces). Off under increased contrast, forced colours and print.

- Tokens (`tokens.css`): `--oaf-page-dot-color` = `--oaf-diagram-dot-color` (= `border`), `--oaf-page-dot-gap` 24 px,
  `--oaf-page-dot-size` 2 px, `--oaf-page-ground-image` (the gradient built from them) and `--oaf-plate-spread` 8 px.
  The same colour, size, edge and pitch as the agent page's canvas (`agentPage.css`: a 2 px full-colour core, a half
  pixel soft edge, every 24 px), so the two read as one: the same ink per dot, measured in Chromium and WebKit at 1x
  and 2x (`measurements/page-ground.md` "Dot strength"; `e2e/page-ground.spec.ts` fails below 0.8 of the canvas). The
  first grid (1 px, after React Flow's `Background` size 1) drew a fifth to a quarter of that ink and all but
  vanished on a dark 2x display (bug of 2026-12-29). Dot core on page: 1.21:1 light, 1.31:1 dark (measured): texture,
  not information.
- Where it is drawn: the root's background (`index.css`), which covers the whole document and **scrolls with it**.
  Never a fixed layer (on phone WebKit it cost 2.2 to 2.8 times the median frame time) and never a React Flow
  `Background` outside a canvas. The body, the app shell and the page are transparent so nothing hides it; the canvas
  pages keep their own ground and grid, unchanged. Cost on the document: none measurable on phone WebKit
  (`measurements/page-ground.md`).
- **The plate rule.** Text that sits straight on the page goes on a plate: `oaf-plate` gives the element the page
  colour, solid, and spreads it `plate-spread` (8 px) around the box with a shadow, so no dot falls under or right
  beside a glyph and every text pair keeps the contrast it has on the plain page (without a plate `fg-subtle` over a
  dot pixel would drop to 4.27:1 light, 4.45:1 dark). The spread is paint only: the layout does not move. Cards,
  tables, panels, empty states, banners and controls are already solid surfaces and need none. Never put a plate on
  a surface: its fill is the page colour, not the surface's.
  - Built in, so views do not repeat it: `PageHeader` (the title, what leads it and what sits beside it),
    `SectionLinks`, and `Page` at the `form` and `content` widths (a form or reading page is one plate, the grid shows
    in the work area around it; LAYOUT.md "Page widths").
  - In a view, `oaf-plate` (with `w-fit` on a block, so the plate hugs the text) on each loose line of a collection
    page: a meta line under the title, a status line, a group of lines (Home's "Since your last visit" is one plate).
- Modes: increased contrast, dots off (the `border` step there would make them 3.43:1 light, 5.27:1 dark, a strong
  texture); forced colours, dots off (the system's Canvas is the ground); reduced transparency, unchanged (the dots are
  opaque); reduced motion, nothing moves; print, no dots, no shadows and no plate spread, white paper.

## Shape, depth, layers

- Radius: `rounded-sm` 4 (badges, checkboxes, kbd), `rounded-md` 6 (buttons, inputs, menu items, tabs), `rounded-lg` 10
  (cards, dialogs, panels, toasts), `rounded-pill` / `rounded-full` (pills, avatars). Bare `rounded` = sm. Scaled by
  `--oaf-brand-radius-scale`.
- Shadow: only floating layers. `shadow-popover` (menus, selects, popovers, tooltips), `shadow-dialog` (dialogs,
  sheets), `shadow-toast`. Legacy `shadow`, `shadow-sm`, `shadow-md` = popover. Surfaces in the page are flat: a border,
  no shadow. A plate's spread (`oaf-plate`, "Page ground" above) is not a shadow: it is the page colour, with no blur.
- Material: the floating functional layer, and nothing else, wears a translucent material (Apple HIG
  `materials.md › Liquid Glass`: "Don't use Liquid Glass in the content layer", "Limit these effects to the most
  important functional elements"). It goes on four things: the floating Menu button (`shell.css`), the ribbons
  (`components/layout.css`), the workflow canvas's tools island (`.oaf-wf-page__tools` while it floats; the agent
  diagram's tools are a row in the page's flow and stay flat) and
  the bottom sheet's peek. Page surfaces, cards, panels, the raised sheet, dialogs, menus, selects and popovers stay
  flat. Plain CSS reads `--oaf-material-bg` (and `-bg-hover`), `--oaf-material-filter` (as `backdrop-filter` and
  `-webkit-backdrop-filter`), `--oaf-material-border` and `--oaf-material-shadow`; there is no Tailwind class on
  purpose, so it cannot spread to the content layer.
  - The values: the surface tint (`bg-surface`, `bg-hover` for hover) at `--oaf-material-opacity` 92 % over a
    `blur(24px) saturate(1.4)` backdrop, an adaptive hairline (`fg` at 16 %: dark on light, light on dark) and the
    popover shadow. The opacity is set by contrast, not taste: `contrast.ts` composes the tint over a pure white and a
    pure black ground (the worst any blurred ground can be) and holds `fg` and `fg-muted` text to 4.5:1 and `fg`,
    `fg-muted` icons and the focus ring to 3:1 there, in both themes. The status and accent words a view draws on it
    at rest (`MATERIAL_WORDS`: success, warning, danger, activity, offline, blocked and the accent link; the sheet's
    peek holds the panel header's save state and Working line) are held to 4.5:1 there too, which is what set 92 %
    (at 84 % light success fell to 3.70:1 over black). `fg-muted` words only at rest (a hovered ribbon draws `fg-muted`
    icons only), never `fg-subtle` on the material. Under increased contrast the material is solid, and its opacity
    reads 100 % so the check measures it that way. Status flags on a ribbon keep their own fills.
    The hairline is decorative: what sits on the material is told by its label or icon.
  - Solid fallback, the surface it replaced with the `border-strong` edge and no filter: where the browser has no
    `backdrop-filter` (`@supports not`), in WebKit for now (below), under `prefers-contrast: more` and under
    `prefers-reduced-transparency: reduce` where the browser reports that setting. The tokens switch, so components
    never test for it.
  - Cost (`measurements/material-perf.spec.ts`, emulation on a desktop host, not a phone): Chromium showed none. In
    WebKit, panning and zooming the canvas at phone size dropped about five times more frames with the material
    than without it, so WebKit (Safari, every browser on iOS) draws the solid fallback until a real iPhone shows
    otherwise (`@supports (-webkit-backdrop-filter: …)`: only WebKit still answers to the prefixed property). Keep
    material regions few and small; one material never sits on another.
- Borders: 1 px (`border`); 2 px (`border-2`) only for a selected-tab indicator (in the ink, `border-fg`), an invalid
  field's edge (the ink) and canvas nodes. Always neutral ("No coloured borders").
- z-index, never a number: `z-raised` (10, inside a component), `z-sticky` (100), `z-header` (200), `z-dropdown` (300,
  in-page, not portalled), `z-overlay` (400, scrim), `z-dialog` (410), `z-popover` (420: menus, selects, popovers; they
  are portalled and may open from a dialog), `z-toast` (500), `z-tooltip` (600).

## Sizes and widths

- Controls: `h-control-sm` / `-md` / `-lg` (28 / 36 / 44; sm and md become 44 on mobile and touch). Square icon buttons:
  `size-control-md`. Header: `h-header` (56).
- **Targets: 44 px at every pointer.** Every action has a hit region at least 44x44 px, with a mouse or trackpad as
  well as with a finger (HIG `buttons.md` › Best practices: "a button needs a hit region of at least 44x44 pt ...
  whether they use a fingertip, a pointer"). `--oaf-size-target-min` is 44 everywhere (`min-h-target`,
  `min-w-target`). Three ways to get there:
  - **A compact control keeps its look and gets a hit region.** `hit-target` (index.css) puts an invisible `::after`,
    centred on the control, at least 44x44; the control keeps its drawn 28 or 36 px with a fine pointer (44 on touch,
    as before). `Button` sizes `sm`, `md`, `icon` and `link` carry it; `lg` is drawn 44. It is clipped by
    `overflow: hidden` on the control or a parent, so it is not for a control that truncates its own text. The
    dialog and toast close buttons are drawn 28 with it, set in far enough that the region stays inside their box;
    the select trigger (36) carries it too. A native `<select>` cannot hold a `::after`, so it is drawn
    `h-control-lg` (44). The region is not drawn content: a browser check that compares a control's scroll size
    with its box switches it off first (`withoutHitRegions` in e2e/helpers.ts).
  - **In a bar, the regions touch and never overlap** (HIG `pointing-devices.md` › Best practices: "Create contiguous
    hit regions for custom bar buttons"): space compact controls with `gap-hit-sm` (16 between 28 px controls) or
    `gap-hit-md` (8 between 36 px ones). Both fall to 4 on touch, where the controls are drawn 44. The canvas zoom
    and fit island is drawn this way. Segmented options draw their own region (segmented.css): 44 tall and as wide
    as the option plus half the gap on each side, so neighbours meet; wrapped rows sit `hit-gap-sm` apart.
  - **Rows that stack are drawn 44 tall** (`min-h-target`): menu items, select options, tabs, section links, nav
    entries, list rows. A stacked row's region cannot grow past the row above or below, so the row is the region.
- **An action on its own line is a control, not inline text.** A link or text button that stands alone ("See the
  test run", "Edit the settings as JSON") has the 44 px target: `ActionLink` (patterns), `ACTION_LINK` for a plain
  `<a>`, or `Button variant="link" size="link"` (drawn as text lined up with what is around it, at least 28 tall,
  with `hit-target`). Only a link inside a sentence stays inline text, the size of its words (WCAG 2.5.8's inline
  exception).
- **The lint rule `oaf/control-target`** (eslint-rules/oaf.js) flags a `<button>`, `<a href>`, `<Link>` or a Radix
  `*.Close` or `*.Trigger` (without `asChild`) whose classes have none of `hit-target`, `min-h-target`, `h-target`,
  `size-target`, `h-control-lg`, `min-h-control-lg`, `size-control-lg`. The `-sm` and `-md` control sizes (28 and 36
  with a fine pointer) count only together with `hit-target`. The child of `<Button asChild>` is drawn with the
  button's classes, so it is not checked on its own. It is an error in `src/ds`, the shell's `AppShell.tsx` and the
  screens listed in `eslint.config.js`; a screen joins the list once it passes. A link inside a sentence, or a
  control drawn by its own CSS (a separator's band, the right panel's tabs), disables it on its line with the reason.
- Icons: `size-icon-sm` (16, in controls and text) and `size-icon-md` (20, standalone). One linear set (lucide).
- Menu selection (leading slot `--oaf-menu-indent`, 32 at the default text size): the chosen option of a
  `MenuRadioItem` group, or a `MenuCheckboxItem` that is on, carries a lucide
  `Check` at `size-icon-sm` in the item's leading slot (`menus.md › Toggled items`: "Consider using a checkmark to show
  that an attribute is currently in effect."). The state itself is `aria-checked`; the mark is `aria-hidden`.
- Widths (`max-w-*`, `w-*`): `dialog` 440, `sheet` / `form` 640, `content` 760 (default page column), `list` 1040 (1280 from 1920 px: `--oaf-layout-list-wide`, see LAYOUT.md "Page widths"), `--oaf-layout-wide` 2240 (the runs pages' one width, read by `page.css`, no utility),
  `split` 1280, `card` 320 (the least a `CardGrid` card is wide; `20rem`), `prose` 68ch, `toast` 380, `sidebar` 232 (the docked nav drawer;
  `min(14.5rem, max(232px, 22vw))`; the overlay drawer is `--oaf-shell-drawer-overlay-width`, `min(14.5rem, 85vw)`:
  it covers the page, so the window share does not cap it), `rail` 56 (`3.5rem`), and the right panel: `panel` 440 (narrow;
  `max(440px, min(27.5rem, 50vw))`), `panel-wide` 640 (`max(640px, min(40rem, 60vw))`), `panel-tight` 336 (960–1279 px;
  `max(336px, min(21rem, 40vw))`). The px are at the default text size: the boxes that hold a label (card, sidebar,
  rail, panel) are rem and grow with the text, the docked drawer and the panel up to a share of the window and never
  under their px. Tailwind's `max-w-sm` … `max-w-7xl` still exist for
  existing screens; new layouts use the names.
- Page: `--oaf-page-reserve` is set at run time by what sits fixed beside a `Page` (the run page's Explain panel): room kept
  clear at the page's end and added to its cap, read only by `patterns/page.css`.
- Run page workbench: `--oaf-bench-side` (the right panel's width, the person's kept size) and `--oaf-bench-h` (the
  grid's height) are set at run time by `RunWorkbench.tsx`, read only by `screens/m09/runWorkbench.css` (see LAYOUT.md
  "The run page's workbench"; wave 2 C4b removed the bottom panel and its `--oaf-bench-dock`).
- Ribbons and the right panel (read by `components/layout.css`, see [`LAYOUT.md`](./LAYOUT.md)):
  `--oaf-shell-avatar-size` (28 at the default text size, `1.75rem`, the account button's initials disc; not a control,
  so it does not grow to 44 on touch), `--oaf-shell-ribbon-top` (8, the top of both ribbons and of the × of what each opens, in a `control-md` row),
  `--oaf-shell-ribbon-room` (112 at the default text size, `7rem`, kept clear for the Menu ribbon),
  `--oaf-canvas-ribbon-room` (128, `8rem`, for the panel's ribbon), `--oaf-canvas-name-min` (96, `6rem`, the least the
  panel's h1 keeps beside its badges). `--oaf-sheet-peek` is set at
  run time by `BottomSheet` (its measured peek).
- Breakpoints: `tablet:` ≥ 600 px, `desktop:` ≥ 960 px (the redesign's: mobile < 600, tablet < 960, desktop ≥ 960); the
  shell docks its drawer at `lg:` (1024). Tailwind's `sm:`/`md:`/`lg:`/`xl:` still exist.

## Motion

Only to show a change of state or where something comes from or goes. Animate `transform` and `opacity` only, and
`stroke-dashoffset` to draw an icon's or an illustration's lines in (`fb-draw`) and for the diagrams' edge flow.

- Durations: `duration-fast` 120 (small exits, swaps), `duration-normal` 160 (menus enter; the default transition),
  `duration-slow` 200, `duration-enter` 200 (panels, sheets, dialogs enter), `duration-exit` 140 (they leave: exit is
  always faster), `duration-swap` 120 (tab content crossfade). Transitions never go above `duration-slow`. The numeric
  `duration-300` etc. still exist for existing screens; new code uses the names.
- Feedback durations: `duration-draw` 200 (an icon draws in), `duration-cue` 480 (a one-off gesture: one ring, a tilt,
  a shake), `duration-illustrate` 640 (an empty state's drawing). One-off gestures go up to 480 and 640 ms and play once.
- Loops: `duration-loop` 1200 and `duration-loop-slow` 2400, only while an in-progress state lasts (spinner, sweeping
  ring, dots, loading bar, skeleton sheen, a live run's edge flow), while the person points at or focuses something
  that shows a flow (a diagram edge or its step, a card with a flow drawing), and for the Needs you ring until it is seen
  (`--oaf-motion-attention-seen-after`, 4800 ms: two rings in view with the tab visible). Nothing else loops: at rest a
  diagram is still (HIG `motion.md › Providing feedback`). No luminance changes more than once a second.
- Easings: `ease-out` (entering), `ease-in` (leaving), `ease-in-out` (moving between two places), and
  `--oaf-motion-ease-emphasis` (a small overshoot, an icon's pop; CSS only).
- `prefers-reduced-motion: reduce` collapses every duration token to 0 (not `attention-seen-after`, a wait) and a global
  rule cuts any other animation: still write `motion-safe:` on decorative animations (`motion-safe:animate-spin`). No
  surface may rely on motion.
- **Every looping signal has a static twin of a different shape** under reduced motion, so the state still shows: a
  dashed ring (working), still dots, static stripes (loading bar, skeleton), a 3 px static ring (Needs you), a static
  2 px ring for 4 s (an outcome that just arrived), still dashes, the arrowhead and a mid-edge chevron (diagram edges). The classes
  below do it by themselves.
- Component CSS may read `--oaf-motion-distance-sm/md` and `--oaf-motion-scale-from` (enter from 4/8 px, scale 0.96).
- A card's flow drawing (`Illustration` with `flow`, "Illustrations" below) is still at rest and loops only while its
  card is hovered or holds the focus (`FLOW_HOST`): a light runs through it from input to output, one cycle of
  `--oaf-illustration-sweep-cycle` (`duration-loop-slow`), `transform` only. Under reduced motion nothing moves and the
  chevrons, drawn at rest, keep the direction.

### Feedback classes

[`feedback.css`](./feedback.css), imported by `index.css`: plain classes any component may put on an element. They read
only tokens. Rings draw on the host's `::after` in `--oaf-attention-ring-color` (neutral, "No coloured borders"); `fb-sweep-ring` uses
`::before` and `fb-bar-indeterminate` and `fb-sheen` use `::after`: leave that pseudo-element to the class.

| Class | What it does | Speed | Under reduced motion |
|---|---|---|---|
| `fb-spin` / `fb-spin-slow` | Turns an icon (spinner; the queued hourglass, a reconnecting icon) | loop / loop-slow | still |
| `fb-sweep-ring` | 2 px neutral ring with a darker head sweeping round a card or node; its children sit on the surface | loop-slow | 2 px dashed `border-strong` ring |
| `fb-dots` | Dots after a gerund ("Thinking"): a span with three children, lighting in turn | loop | still dots |
| `fb-bar-indeterminate` | One element: the track and a travelling activity segment, `--oaf-activity-bar-height` high | loop-slow | static stripes along the bar |
| `fb-sheen` | A neutral sheen across a skeleton block (`bg-skeleton`) | loop-slow | faint static stripes |
| `fb-enter` | Arrives: fade, 4 px rise, scale from 0.96 | enter | none |
| `fb-settle` | A mark settles from above (a lock, a blocked icon) | slow | none |
| `fb-pop` | An icon pops with a small overshoot (an error's icon) | slow | none |
| `fb-draw` (+ `fb-draw-illustrate`) | On an `<svg>` whose shapes have `pathLength="1"`: the lines draw in, 120 ms apart | draw (illustrate) | complete drawing |
| `fb-ring-once` (+ `fb-ring-large`) | One ring out from an outcome that just landed; remove the class after 4 s | cue | static 2 px ring while present |
| `fb-ring-static` | The static 2 px ring with a gap, in any mode | none | same |
| `fb-ring-attention` (+ `fb-ring-large`) | Needs you: a slow ring every 2.4 s; `data-seen` on the host or an ancestor stops it and leaves a 1 px ring | loop-slow | 3 px static ring |
| `fb-tilt-once` | A warning icon tilts once (timed out) | cue | none |
| `fb-shake-once` | A refusal shakes once (pressing a blocked control) | cue | none |

Component tokens these and the feedback patterns read: `--oaf-activity-ring-width` 2, `-spinner-size` 20, `-bar-height` 3,
`-dot-size` 6, `-track`, `-skeleton`, `-skeleton-sheen`, `-sheen`; `--oaf-attention-ring-width` 2, `-width-static` 3,
`-offset` 2, `-scale-to` 1.45, `-scale-to-large` 1.12; `--oaf-feedback-enter-distance` 8 (banner and toast enter), `--oaf-feedback-tile` 56 (the empty
canvas's tile; empty states and the blocked page draw an `Illustration`); `--oaf-toast-icon-tile` 28, `--oaf-toast-duration-default` 5000 ms; `--oaf-field-error-color` (danger), `-border` (the ink: the
invalid edge is 2 px, never red), `-icon-size` 16; `--oaf-attention-ring-color` (every attention and outcome ring, `border-strong`), `--oaf-activity-ring-track` (the working ring's track), `--oaf-canvas-node-ring-needs-you` (a canvas node's Needs you ring, the same `border-strong`; the running node's sweep reads
`--oaf-activity-ring-width` and `--oaf-activity-sheen`).

## No coloured borders

Decided by the user on 2026-12-29: coloured borders read as decoration and are banned across the product. Apple's
Human Interface Guidelines carry status with symbols and words, not with tinted outlines (`color.md` › Inclusive color,
"Avoid relying solely on color to differentiate between objects, indicate interactivity, or communicate essential
information"), and they separate content with neutral separators or space.

- **A line is neutral or absent.** `border-border` (decorative edge, divider), `border-border-strong` (a control a
  person must find; a selected or open item beside its tint), `border-fg` (the selected tab's indicator, the invalid
  field's 2 px edge), a ground colour (a gap), `transparent`. Never a status tone, an alias tone, a run status colour or
  the accent. Not a line: an expression's wavy underline under the characters with a problem (`decoration-danger`)
  marks text, like a spelling squiggle, and stays.
- **No side stripes.** No `border-s-*`/`border-l-*` bar in a colour, no inset `box-shadow` bar, no `::before` stripe.
  Banners, toasts, the failed-run alert and the chosen step have none.
- **Status is an icon and a word**, plus a tint behind them only when the block needs to stand apart: a banner is its
  tone's `-bg` tint with the tone icon and the text (`border-transparent`, so forced colours still draws an edge); a
  badge is its tint, icon and word; a card that needs you is the neutral card with the solid Needs you pill in it.
- **Selection** is the selected tint (`bg-selected`) with `border-border-strong`, plus the control's own mark (radio,
  check, `aria-current`). Where the resting edge is already `border-strong` (a secondary button pressed, the current
  input or result link), the selected one takes a 2 px edge in the ink (`border-fg` and a 1 px inset line in `fg`); a
  side list's open section is semibold. The tint is never the only cue. Hover strengthens the neutral line
  (`hover:border-border-strong`) or tints the fill.
- **An invalid field** keeps the red message and icon under it; its edge turns 2 px in the ink (an expression with a
  problem too).
- **One mark, several meanings (accepted).** The 2 px ink edge marks an invalid field, a pressed or current item, the
  open tab and the selected node. Each sits beside its own words or control mark (the error message, `aria-pressed`,
  `aria-current`, the tab's label), so the edge is never read alone; the trade is taken over a colour per meaning.
- **Focus rings stay.** The global `:focus-visible` outline in `--oaf-color-focus` (the accent), 2 px with a 2 px offset
  (3 px with increased contrast); a custom listbox's active option takes the same ring inside its edge. In classes: a
  focus variant (`focus-visible:outline-accent`, `has-focus-visible:outline-accent`). Forced colours: system colours
  (`Highlight`, `CanvasText`, `LinkText`).
- **Guards.** `oaf/no-colour-borders` fails a `border-*`, `outline-*`, `ring-*`, `ring-offset-*`, `inset-ring-*`,
  `divide-*` or `shadow-*` class in a colour that is not neutral (every side, logical ones included; outside a
  `focus-visible` variant), a tone edge class (`*-border`), Tailwind 4's `border-(--x)` and `[border-color:…]` forms, a
  colour written out (`border-[red]`), a pseudo-element's bar or line in a colour, a line class built from an
  expression (`` `border-${tone}` ``), and a style object or `style.*` property that draws a line in a colour.
  `pnpm check:border-colour` (CI, and its unit test) fails a stylesheet's `border*`, `border-image`, `outline*`,
  `box-shadow` or `column-rule` (with or without `-webkit-`) whose colour does not resolve, in every mode, to a
  neutral token (`currentColor` counts as a tone), a thin pseudo-element stripe or bar in a colour or gradient however
  its edges are written, and a diagram node shape's `stroke` and `color` (`.oaf-shape`). The focus token may draw an
  outline, shadow or shape stroke anywhere; the accent only in a selector that is focused itself (`:focus-visible`,
  `:has(… :focus-visible)`, never under `:not()` or before `~`/`+`). Diagram edges are not checked: an edge is not a
  border.
- **Status rings and diagram nodes are neutral too** (the user, 2026-12-29). The working ring (`fb-sweep-ring`, and a
  node's sweep) is a `--oaf-activity-ring-track` track (`border`) with a darker head (`--oaf-activity-sheen`,
  `fg-muted`). The track is faint on purpose (about 1.25:1 at rest, light and dark): the moving head carries the
  state (about 6:1), and with reduced motion the ring is a dashed `border-strong` ring, so it never rests on the
  track alone; the attention and outcome rings (`fb-ring-attention`, `fb-ring-once`, `fb-ring-static`, a node's Needs
  you and outcome rings) draw in `--oaf-attention-ring-color` (`border-strong`, a canvas node's Needs you ring
  too). Every node shape tone draws the `border-strong` outline: a running or failed step a 2 px stroke, a problem its
  warning icon and its note or value in words (a facet: the warning icon in place of its own, the value semibold),
  each state its badge's icon and word. A selected node is the selected surface plus a ring in
  the ink outside the outline; keyboard focus draws the focus ring outside that. Diagram edges keep their colours and
  their flow animation: an edge is not a border.

## Focus

The base layer draws a 2 px `focus` outline (3 px with increased contrast), 2 px offset, on every `:focus-visible`. Don't remove it
(`outline-none` only where the component draws its own ring with `focus-ring` or `ring-focus`).

## Changing a token

Edit `tokens.css` (and the light and dark blocks together for a colour; if the colour is one the increased-contrast
block sets, that block's light and dark values too), then run `pnpm check:contrast`, `pnpm test src/ds`, and update
this file. If you rename a class in `index.css`, keep the old one as an alias until no screen uses
it, and update `cn.ts` if the class is not a Tailwind default shape (tailwind-merge must know it).
