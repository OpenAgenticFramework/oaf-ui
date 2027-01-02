# Layout primitives

For people and LLMs building pages, the app shell and the agent page in `oaf-ui`. The components live in
[`components/`](./components/) and are exported from `src/ds/components`; their CSS is
[`components/layout.css`](./components/layout.css) (tokens only). The design they implement: the mockups'
`COMPONENTS.md` (Right panel, Ribbon, Identity, App shell, Menu ribbon, Canvas page), `PATTERNS.md` (Agent page,
Motion) and decisions 15, 17, 18 and 19 of the proposal (`docs/design/ux-redesign/`). A live preview:
`ds-gallery.html?layout` (`?layout=closed` starts closed) in the dev server.

| Component | Use it for | Not for |
|---|---|---|
| `RightPanel` + `PanelHeader` | The ONE right panel of an immersive view (agent page: Chat · Edit · Runs · Versions; builder: Assistant · Edit). Its head is the page header. Also beside an ordinary page for what must be read with the page in view (the run page's Explain: a fixed full-height host, `PanelHeader level={2}`). Below 600 px it becomes a bottom sheet by itself, without mounting its contents again | A second panel; a settings drawer on an ordinary page; a modal |
| `Ribbon` | The tab on a screen edge that reopens a container. `RightPanel` and `NavDrawer` render theirs; use it directly only for a new edge container | A floating icon button; a toolbar button |
| `NavDrawer` | The main navigation: docked from 1024 px on ordinary pages, overlay (modal) below that and in every immersive view, opened by the Menu ribbon | Page actions; anything but navigation |
| `BottomSheet` | A phone (< 600 px) container that folds to a peek of its head. `RightPanel` shares its behaviour (`useSheet`) | Desktop layouts; a modal task (use `Dialog`) |

## Page widths (ordinary pages)

Every ordinary page is a `Page` (`src/ds/patterns/Page.tsx`, `page.css`) and **picks a width, never writes one**
(decision 25, the mockups' CONTRIBUTING-SCREENS §1). **The column is centred in the work area** (the space right of
the drawer, less the shell's gutter): as wide as the work area up to its cap, with the same room on its left and its
right beyond that, with the drawer docked full, as the rail, or closed (user request, 2026-12-16; it replaces
decision 25's shared left edge). The cap follows what the page is:

| `width` | Cap | For |
|---|---|---|
| `form` | 640 (`--oaf-layout-form`) | One-screen forms and step flows: account, password, a policy, sign-up, import/export |
| `content` | 760 (`--oaf-layout-content`, the default) | Reading and detail pages, the conversation, settings sections that are forms, Home's provider form, model picker and onboarding |
| `list` | 1040; **1280 from 1920 px** (`--oaf-layout-list`, `--oaf-layout-list-wide`) | Collection pages whose table or list of rows is the main component: connections, people, settings' frame; and **Home's own view** (Home only, below) |
| `wide` | 2240 (`--oaf-layout-wide`), at every screen width | The runs pages, one width for the family: the runs list, every run (agent, assistant and workflow, and the run's loading state), the pending requests and one request |
| `grid` | none (the work area) | Collection pages drawn as a `CardGrid` (agents, workflows, templates): more columns on a wider screen, never empty space |
| `full` | none (the work area) | A page whose main component is a diagram: the builders' split views; like the canvas pages |

**The page ground** (TOKENS.md "Page ground"): every page sits on the canvas's dot grid, drawn on the root. A `form`
or `content` page is one plate (`Page` adds `oaf-plate`): its labels, hints, details and notes sit straight on the
page, so the whole column takes the page colour and the grid shows in the work area around it. A `list`, `wide` or
`grid` page keeps the grid between its cards, rows and sections and plates its loose lines one by one (`PageHeader`
and `SectionLinks` do it for themselves; a meta line or a status line under the title takes `oaf-plate w-fit`). A
`full` page is a diagram with a ground of its own. A frame that is not a `Page` (the signed-out and setup frames, the
health page) plates its narrow column the same way.

**Why the runs pages are `wide`** (runs redesign step 1, the user's decision of 2026-12-23). Going from the runs list to
a run made the column shrink (984 to 760 px at 1280, 1280 to 760 at 1920 for an agent run), and a workflow run opened
at 760 and then jumped to the whole area once its kind was known. So the list, every run of any kind, a run still
being read (`RunPage`'s fallback, `RunView` before the run is read) and the pending pages ask for the same width: the
work area, as wide as a diagram, a trace and its payloads need, and the same edges from a row to its run. It stops at
2240 only where a very wide screen gives more (2560 px: 2264 docked, 2440 as the rail), centred like every page, so
a row's status and its name never sit a whole 2560 px screen apart. The 1280 list cap below does not hold for runs:
a run's whole row opens the run (`TableRow rowLink`, "Tables on phones"). An empty or no-match box inside a `wide` page keeps the reading width
(`CardGridEmpty`).

**Why Home is `list`, and only Home** (Home v2, the user's decision of 2026-12-26). Home's own view (`screens/home/HomeView.tsx`)
puts the start (New agent, New workflow, the examples) and "Since your last visit" side by side from 1200 px, and at 760
that left a narrow column in empty space on a large screen. So Home takes the `list` cap (1040; 1280 from 1920 px),
centred like every page; no other page changes width, and no width token changes. Inside it, the room above the page,
between the two columns and between blocks grows with the window between existing steps (`home.css`: a `clamp()` of
`stack-lg` to 2 x `stack-2xl` with a `vh` or `vw` middle term), and on a desktop window at least 1200 x 700 the content
sits a third of the way down the spare height. Type does not scale. The two columns also need the room: when the view is
narrower than 48 rem (768 px at the default text size, so larger text such as 200 % counts as less room), they fold to one
column, and links and the heading wrap rather than push the page sideways (WCAG 1.4.10, oaf-ui#403). Home's other states (the provider form, the model
picker, the onboarding conversation) keep `content`.

**Why 1280 from 1920 for a list.** A table with row actions reads worse the wider it gets: the actions drift away from
the name they act on. Below 1920 px the work area beside the docked drawer is at most 1624 (1280 px screen: 984), so
1040 already fills or nearly fills it. From 1920 px (work area 1624 docked, 1800 as the rail) the list takes the
existing `container-xl` (1280) and stops there, leaving equal room on both sides; the breakpoint is the viewport's,
since media queries cannot read the drawer's width. Content (760) and form (640) keep their reading caps at any width.

Measured at 1920 / 2560 px, drawer docked (room left = room right): list 172 / 492, content 432 / 752, form 492 / 812,
wide 0 / 12; with the rail: list 260 / 580, content 520 / 840, form 580 / 900, wide 0 / 100. Below the cap (1280 px docked, a list) the page fills
the work area; on a phone (390) every page fills it, as before.

**A panel beside a page** (the run page's Explain, `RightPanel` in a fixed host) sets `--oaf-page-reserve` to the
panel's width on the `Page` (ExplainPanel.css). `page.css` adds it to the cap and pads the page's end by it, so the
column keeps its width where it fits and is centred between the drawer and the panel's edge. A run page (`wide`)
fills what the panel leaves, with the gutter on both sides (at 1920 px docked: 1624 less the 440 panel, 1184).
Nothing passes under the panel. Below 960 px the panel lies over the page.

**Only the outer page centres.** A `Page` drawn inside another `Page` keeps its cap but starts at its container's
left edge, like the sections beside it (`[data-page] [data-page]` in `page.css`): centred, it would sit inset by half
the difference of the two caps and move when one goes from one section to the next. Better still, a section inside a
frame draws only its content, not a `Page` of its own.

```tsx
<Page width="wide">
  <PageHeader title={t("runs.title")} />
  <RunsTable />
</Page>
```

**The shell's gutter.** The shell pads `#main` (the work area every ordinary page sits in) with the `gutter` token on
both sides (32 px; 16 on phones and touch), `stack-lg` (24) on top and `stack-2xl` (48) at the bottom, as the
mockups' `.oaf-page`. A page adds no padding of its own around itself; the canvas pages (`data-canvas-page`, immersive)
take none and stay edge to edge.

Don't put `max-w-*`, `w-*` or `mx-*` on a `Page` (pass `width`; centring is `page.css`'s), and don't use `Page` for a
canvas page (agent, workflow): those are
full bleed (`data-canvas-page`) with the right panel. A page with sections of different kinds (Settings) picks per
section.

**A page's rhythm.** A `Page` spaces its children `stack-xl` (32) apart, `stack-lg` (24) below 600 px, as the
mockups' `.oaf-page`; a page never sets its own gap (no `className="gap-*"` on a `Page`). So each child is one
section, and what belongs together is grouped in one child with a smaller step. One other rhythm exists, named on the
`Page`: `rhythm="workbench"` (the run page) spaces its head, its one-line failure and the workbench `stack-md` (16)
apart at every width, so the workbench starts high and the page fits the window (wave 2 run-1; HIG `layout.md ›
Visual hierarchy`: "place the most important items near the top"):

| Group | Inside it | Example |
|---|---|---|
| The page's head: back link, `PageHeader`, meta or intro line | `stack-xs` (4) | Run, template form, My notifications |
| Section links (tabs) and the section they open | `stack-md` (16) | Connections (not in the head: on a phone the head keeps room beside the menu button) |
| A search or filter and the list it narrows | `stack-md` (16) | Agents, Workflows, Export, Runs, Needs you |
| A list of link cards | `stack-md` (16) | Your account |

**Nothing here, nothing matches.** One box for both (`EMPTY_BOX`, the mockups' `.oaf-empty`): `inset-lg` (24) at the sides,
`stack-2xl` (48) above and below, `stack-md` (16) between its parts, a dashed edge. `EmptyState` (what goes here, with
its offers) and `NoMatch` (a search or filter found nothing, with one way out) both wear it, and so does the empty
canvas's card; a new page does not draw its own (a few older boxes remain: the Runs no-match and the Runs tabs'
empty boxes, Alert rules, Upgrade check). Above the title sits a line drawing on its own panel (`Illustration`, 176
by 104, 160 by 96 on a phone; TOKENS.md "Illustrations"): the area's own (`illustration`: `runs`, `agents`, `workflows`,
`connections`, `templates`, `needsYou` on the Needs you inbox), else `empty`; `NoMatch` draws `noMatch`. It is
decoration (`aria-hidden`), the box's first part, centred, `stack-md` above the title, and draws in once (still on
the often seen Needs you inbox and Runs, `draw={false}`); the words carry the meaning. In dark the box is the slightly raised card (`bg-surface`) and the drawing's panel the
near-black page colour. The empty canvas's card keeps its 56 px icon tile (no drawing on the canvas). On a page wider than
reading width (`grid`, and a `list` page such as Connections) wrap it in `CardGridEmpty`, which keeps it at 760 and centred.

**`PageHeader` is as tall as a control** (`min-h-control-md`: 36, 44 on phones and touch) whether or not it has an
`action`, so what comes after it sits at the same height on every section of a frame. Don't wrap it to reserve
that height.

**`PageHeader` puts its title on a plate** (`oaf-plate`, TOKENS.md "Page ground"): the title, its `leading` part and
the `children` beside it sit on the page colour, spread 8 px, so the page's dot grid never runs under the title; the
`action` is a control and needs none. Paint only, the header's layout is unchanged. A page head that is not a
`PageHeader` (the run page's) plates itself the same way.

**On a phone (below 600 px) its `action` takes a row of its own** under the title (`page.css`), starting at the
page's left edge: the first row of a page keeps room beside the menu button, and `shell.css` gives that room back to
the action's row, as the mockups' `.oaf-page-header__actions`. Pass the actions as one element (a `div` of buttons,
or one button): that element is the row.

**A header that is wrapped with other rows on a phone** (a title, a meta line and an action, as Runs): the wrapper is the
page's first child, so the shell keeps the menu button's room (`--oaf-shell-offset`) for all of it, and the room grows
with the text. Two hooks, both in `shell.css`, keep that from squeezing it:
`data-phone-edge` on the action under the wrapped header gives that room back and takes the page's width (below
600 px), as a header's own `action` does; `data-menu-drop` on the wrapper drops the whole block under the menu button
once the page is under 12 rem wide (the page is a container named `menu-drop`, so its width in rem follows the text
size; 12 rem leaves about 9 rem beside the button), and the action's icon marked `data-drop-icon` is hidden then so its
words and count share a line. A 320 px phone is 18 rem wide at the default text size, so nothing moves there; text
at 150 % drops it on a 320 px phone, 175 % on 390 px and 200 % up to about 430 px. Mark only a header whose words can be long (a Spanish title);
`e2e/runs-header-large-text.spec.ts` is the check. The Connections header (title and intro) marks itself too, since a word of
its intro outgrew the room at 320 px and 200 % (oaf-ui#468; `e2e/extension-row-text-size.spec.ts`). The run page's header (`data-offset-first-row`, below) marks itself too: its first
row, the way back and the path to what ran, starts at the page's edge under the button instead of beside it, and the
icons marked `data-drop-icon` in it (Continue, the Result row's wait) go, so a word never needs more than the page's
width; `e2e/run-back-link-large-text.spec.ts` is the check (320 px, 200 %).

## A collection as cards: CardGrid

A collection page whose items are things a person opens (a name, a status, a few facts) is a grid of cards
that uses the whole work area: `Page width="grid"` (no cap) and `CardGrid` (`src/ds/patterns/CardGrid.tsx`).
Agents, workflows and templates use it.

```tsx
<Page width="grid">
  <PageHeader title={t("agents.list.title")} action={actions} />
  {/* search, filters */}
  {items ? (
    <CardGrid label={t("agents.list.title")}>
      {items.map((agent) => (
        <LinkCard
          key={agent.id}
          href={`/agents/${encodeURIComponent(agent.id)}`}
          title={agent.name}
          status={<AgentStateBadge state={agent.state} />}
          facts={[
            { label: t("card_facts.created_by"), value: author },
            { label: t("card_facts.last_run"), value: <LastRun of={{ agentId: agent.id }} date={date} /> },
            { label: t("card_facts.last_changed"), value: <time>…</time> },
          ]}
        />
      ))}
    </CardGrid>
  ) : (
    query.isPending && <CardGridLoading label={t("shell.loading")} />
  )}
</Page>
```

- **Columns by `auto-fill`** at the least card width, `--oaf-container-card` (320 px; `cardGrid.css`): no
  breakpoint, three columns at 1440 px, four at 1920, six at 2560 with the drawer docked, two on a tablet, one on a
  phone (a box narrower than one card is one column as wide as the box). Cards in a row are as tall as the tallest.
- **`LinkCard` is one link.** The title's link is stretched over the card (`after:inset-0`): a click anywhere opens
  the item, Tab stops once per card, a screen reader reads the link by the item's name and then the status and the
  facts. The card draws the link's focus ring around itself and darkens its border on hover. The title is an `h2`
  (`level={3}` under a section heading) and wraps on up to two lines (in full on a narrow card, below). **Nothing else interactive inside**: a second
  link or a button would sit under the stretched link. A card whose one control is a button (an agent template opens
  New agent) keeps its own markup inside `CardGrid`'s `li`, as Templates does, with the same rule: its title is the
  only control (a link or a `button`), stretched over the card, named by the item; the card answers hover and press
  with its surface (`bg-surface-hover`, `bg-surface-active`), never a coloured border, and shows the control's focus
  ring around itself. No separate "Use" button (user, 2026-12-29).
- **A card's flow drawing** (`FlowStrip`, user 2026-12-29): a workflow card and a template card start with the LED
  drawing of their flow (`Illustration` with `flow`, TOKENS.md "Illustrations"), one size for all (76 px high, 60 on a
  phone), so titles line up; decorative, under the stretched control, with the flow in words after the title for a
  screen reader (`FlowSentence`). Beside cards with a drawing, a card without one keeps the space, empty
  (`FlowStripSpace`), on a wide screen only: a phone's one column has no row to line up with (`layout.md` › Size
  classes). No picture beside a template's title: an agent template's robot is in its drawing (user, 2026-12-30).
- **Facts are named** (`dt`/`dd`, labels muted): a card has no column header. Leave a fact out when there is nothing
  to say, rather than an empty line.
  An agent's and a workflow's card show the same three facts, in this order and these words: Created by, Last run,
  Last changed (oaf-ui#104, `screens/shared/cardFacts.tsx`). The one interactive thing a fact may hold is a pointer
  shortcut, as `action` is: Last run's date opens that run with a mouse (user, 2026-12-31), above the stretched link,
  out of the Tab order and `aria-hidden`, its words said once more as text for a screen reader; by keyboard the run is
  a step away on the item's page. Mouse only (`(hover: hover) and (pointer: fine)`): on a touch screen the date is
  plain text and a tap anywhere opens the card, so no target under 44 px sits inside the card's own.
- **At a large text size a card reflows, it does not squeeze** (oaf-ui#361, `typography.md` › Supporting Dynamic
  Type: "Keep text truncation to a minimum as font size increases", "consider using a stacked layout"). `LinkCard` is
  its own container, measured in rem, so it narrows as the text grows: below 14rem inside (a 320 px phone at 200%;
  a phone at the default size is untouched) the status drops under the title, each fact is its label with the value
  under it, and the title loses its two-line cut, so no word of a name is hidden. Spec: `card-text-size.spec.ts`.
- **Loading:** `CardGridLoading` waits 300 ms (`LOADING_DELAY_MS`), then draws the 3 px activity bar on its top
  edge and `Skeleton` cards (neutral, slow sheen; faintly striped and still under reduced motion, out of the
  accessibility tree) under one busy `status` with its words ("Loading agents"), only before the first page
  arrives; paging keeps the page on screen (`keepPreviousData`).
- **Empty:** the page's `EmptyState` or `NoMatch` inside `CardGridEmpty`: reading width (`max-w-content`, 760)
  and centred, since the page has no cap. The grid is not drawn empty.

Not for a matrix compared across columns, rows with inline actions (connections, people), or a time-ordered log
(runs): those stay a `Table stack` in a `list` page (the runs list in a `wide` one).

## A page's sections: SectionLinks

One page whose sections each have their own address (Settings, Connections, Server): the route tabs of the mockups
(`nav.oaf-tabs > a.oaf-tab[aria-current="page"]`, COMPONENTS.md "Tabs"), under the `PageHeader`. Shown in the
gallery ("Section links").

```tsx
<Page width={LIST_WIDTH.has(current) ? "list" : "content"} className="gap-6">
  <PageHeader title={t("operator.frame.title")} action={action} />
  <SectionLinks
    label={t("operator.frame.sections")}
    current={current}
    links={OPERATOR_SECTIONS.map((s) => ({ id: s.id, href: s.path, label: t(`operator.frame.section.${s.id}`) }))}
  />
  {children}
</Page>
```

Props: `label` (the `nav`'s name) · `links` (`{ id, href, label }`) · `current` (the open section's `id`) ·
`overflow` (`wrap`, the default, or `scroll`) · `layout` (`row`, the default, or `side`) · any `nav` prop (`className`,
`data-testid`). Links, not tab buttons: history, a new tab, a bookmark and a reload land on the same
section, and `aria-current="page"` marks the open one (fg text and a 2 px accent bar on the bottom rule). They
**wrap instead of scrolling** by default, so at 390 px none is cut off or hidden in any language; every row has its own rule
under it (each item draws it, the last stretches to the row's end), so a wrapped row's accent bar sits on a line.
**They may be more than five**: the mockups' five-tab limit (COMPONENTS.md, "Tabs") is for in-page tabs; a page's
sections (Settings' eight, Server's nine) may exceed it. A section a person may not use
is left out, never disabled. Each link is drawn 44 px tall and at least 44 wide (`min-h-target min-w-target`). Not for in-page views without an address (Radix
`Tabs`, the right panel's tabs) nor for a choice among two or three (`Segmented`).

**The open section does not repeat its link's name as a visible heading.** The link already says it, in the row
above; the same words as an `h2` were a line that told nobody anything new (Connections). Keep the heading in the
page's outline for assistive technology (`sr-only` `h2`: h1 the page, h2 the section) and draw only what the section
adds: its one-line intro and its one primary action (Connections' `SectionHead`).

**`overflow="scroll"`** keeps them on one row that scrolls sideways (the rule under the whole row; the open link is
scrolled into view when the section opens, and Tab scrolls each link into view). **`layout="side"`** makes them a
list of sections beside the page from 960 px (`desktop`): one link per line on a rule at the start edge, the open one
on the selected tint (no bar: TOKENS.md "No coloured borders"; in the row, the open link's bar is in the ink), sticky while the section scrolls; below 960 px it is the row `overflow` names. Put the
list and the section in `SECTION_LINKS_SIDE_FRAME` (one column, then a 12rem column beside the section). Settings
uses both (oaf-ui#135): eight sections are a side list on a desktop and one scrolling row on a tablet or a phone.

## PushList: a grouped list that pushes a page in place

```tsx
const [open, setOpen] = useState<string | null>(null);
{open ? (
  <section aria-labelledby="section-title">
    <PushedHead back={t("agent_page.sections.back")} title={t(current.labelKey)} titleId="section-title" onBack={() => setOpen(null)} />
    {current.render()}
  </section>
) : (
  <PushList id="sections" label={t("agent_page.edit_sections")} items={[{ id: "memory", label: "Memory", summary: "No memory", icon: Brain }]} onOpen={setOpen} />
)}
```

The parts of one thing as one grouped list (`src/ds/patterns/PushList.tsx`, `pushList.css`), like iOS Settings: each
row a 44 px button with an icon, its name, a one-line summary (cut with an ellipsis) and a chevron. A row pushes that
part's page **in the same place** (the caller swaps the list for the page under `PushedHead`: Back named after the
list, and the page's title as an h2), never a modal. Focus goes to the title when a row pushed the page and back to
the row on Back (`pushRowId(listId, itemId)`). Each row's name is its label (`aria-labelledby`) and its summary its
description, so names stay exact. A part a person may not use is left out. Use it where a row of tabs would wrap (the
agent page's Edit sections in the 440 px panel, agent-detail-4); views with their own address stay `SectionLinks`.
HIG: `lists-and-tables.md`, "iOS Settings uses a hierarchy of lists to help people choose options".

## Tables on phones

`Table stack` turns each row into a card when the table's **own box** is under 600 px (a container query: a phone,
or the right panel's 440 / 336 px). The card: the `title` cell, the `status` cell at the end of the same line, one
line per `meta` cell after its `label`, then the `actions`. The header row stays for assistive tech, out of sight;
the parts take explicit table roles so a card row is still announced as a row of cells.

```tsx
<Table stack aria-label={t("runs.list.title")}>
  <TableHeader>…</TableHeader>
  <TableBody>
    <TableRow rowLink>
      <TableCell slot="title"><TableRowLink href={…}>{title}</TableRowLink></TableCell>
      <TableCell slot="status"><StatusBadge state={run.state} /></TableCell>
      <TableCell label={t("runs.list.started")}><time>…</time></TableCell>
      <TableCell slot="actions"><Button size="sm">…</Button></TableCell>
    </TableRow>
  </TableBody>
</Table>
```

`TableRow` props: `rowLink` (below). `TableCell` props: `slot` (`title` once per row · `status` · `meta`, the default · `when`, a time with no label that shares the
last line with the `status` cell placed after it, which drops to a line of its own when both do not fit · `actions`) · `label` (the column's
name, shown before the value only in a card; pass the same words as the header). Use `stack` for any list people
read on a phone (runs, Needs you, connections, usage, people, versions); leave it off for a matrix compared across
columns (the roles table), which scrolls sideways in its box instead.

**A row that opens something is one target** (`TableRow rowLink`; audit runs-1 and runs-2). Its title cell holds one
`TableRowLink`, whose box is stretched over the whole row, or the whole card on a phone (`::after`, inset 0, on the
positioned row; the pattern `LinkCard` uses). A click or tap anywhere on the row opens it; it stays one real link, so
Tab stops once per row, it opens in a new tab, and a screen reader reads it by the title. Under a pointer (not after a tap on a touch screen) the row
takes `bg-hover` and the title underlines; keyboard focus draws the 2 px ring on the stretched box, around the whole
row. Every other link, button or field in the row, and text marked `data-row-raised` (an id to select), sits above
the stretched link (`z-raised`), each with its own 44 px target (`hit-target`), and spaced so their targets do not
meet. Nothing else in the row paints over the stretched box: it sits at `z-index: 1`, above a positioned or animated
badge or icon, so a click on the status still opens the row. Text under it can show no tooltip, so a cell that would
truncate wraps instead (the "Started by" name; HIG `typography.md › Supporting Dynamic Type`: "Avoid truncating text in
scrollable regions unless people can open a separate view to read the rest of the content"). On a card a chevron at the trailing edge, on the title's line, says the card opens, and the `actions` cell takes
its own 44 px line under a hairline (an empty one draws nothing). Opt-in: a row without `rowLink` is drawn as before,
and a row that only shows data (no single place it opens) leaves it off. Checked in Chromium and WebKit
(`e2e/runs-row-targets.spec.ts`). HIG: `buttons.md › Best practices` ("a button needs a hit region of at least 44x44
pt"), `accessibility.md › Mobility` ("Consider spacing between controls as important as size"),
`lists-and-tables.md › Best practices` ("Provide appropriate feedback when people select a list item").

Every container is **controlled or uncontrolled**: pass `open` + `onOpenChange` (or `value`, `wide`, `expanded` with
their `on…Change`) to own the state, or `defaultOpen` etc. to let the component keep it. **No text inside**: every
label is a prop (`labels`, `label`, `title`, tab labels), translated by the caller with `useT()`.

## Where they go

The right panel, the ribbons and the sheet are `position: absolute` against the nearest positioned ancestor: put
them in a `relative` host that fills the view (the immersive canvas page, `h-dvh`). The overlay drawer is portalled
and `fixed`. Everything that opens and its × share `--oaf-shell-ribbon-top`, in a `control-md` row: the Menu ribbon
and the drawer's ×, the panel's ribbon and the panel's ×, all on one line.

**The floating layer wears the material** (TOKENS.md › Shape, depth, layers): the ribbons, the floating Menu button,
the workflow page's tools island while it floats over the canvas, and the bottom sheet's peek are translucent over a
blurred backdrop, so the canvas or page behind them shows through. The right panel, the drawer, the raised sheet and
everything in the page stay flat. A material never sits on another; the solid fallback (no backdrop filter, WebKit
for now, more contrast, less transparency) is the surface they replaced.

## RightPanel

```tsx
const t = useT();
const [tab, setTab] = useState("chat");
const tabs: PanelTab[] = [
  { value: "chat", label: t("agent.tab.chat"), icon: MessageSquare, shortcut: "C", content: <Chat /> },
  { value: "edit", label: t("agent.tab.edit"), icon: Pencil, shortcut: "E", content: <EditForm /> },
];
const tabLabel = tabs.find((x) => x.value === tab)!.label;

<div className="relative h-dvh">
  <RightPanel
    label={t("agent.panel")}
    tabs={tabs}
    value={tab}
    onValueChange={setTab}
    labels={{ close: t("agent.close_panel"), wide: t("agent.wide_panel"), tabList: t("agent.views"), expand: t("agent.open_tab", { tab: tabLabel }) }}
    ribbon={{ flags: hasDraft ? [{ id: "draft", icon: Pencil, label: t("agent.flag.unpublished"), description: t("agent.flag.unpublished_long"), tone: "warning" }] : [] }}
    returnFocus={() => lastNodeRef.current}
    header={
      <PanelHeader
        title={agent.name}
        badges={<Badge>{t("agent.published", { v: 3 })}</Badge>}
        actions={<AgentMenu />}
        below={hasDraft ? <><SaveState /><Button className="ms-auto">{t("agent.publish")}</Button></> : undefined}
      />
    }
  />
  <Diagram />
</div>
```

Props: `label` (region name) · `header` (a `PanelHeader`) · `tabs` (`{ value, label, icon?, shortcut?, count?, content }`)
· `value` / `defaultValue` / `onValueChange` · `open` / `defaultOpen` (**true**) / `onOpenChange` · `wide` /
`defaultWide` / `onWideChange` · `labels` (`close`, `wide`, `tabList`, `expand`) · `ribbon` (`label?` and `icon?`
default to the selected tab's, `flags?`) · `returnFocus?` · `initialFocus?` · `peekOnEntry` (true) ·
`onPeekHeightChange?` · `id?`.

`PanelHeader` props: `title` (full name) · `level?` (1, the page header; 2 beside an ordinary page with its own h1) · `badges?` (beside the title, stacked when narrow) · `actions?` (⋯ menu; the panel appends wide and × itself) ·
`below?` (row 2: save state, the one primary; only pass it when there is something to show) · `titleId?`.
A panel whose title must keep its width (the agent builder, oaf-ui#170: its long, assistant-made names) passes no
`badges` and puts its state badges first in row 2, ahead of the save state, in one wrapping row; row 2 is then always
there. Badges stacked beside the title cut a name to a word or two in the 336 and 440 px panels.
On the agent page row 2 is always there for a published agent: "Runs Published vN" and **Run**, the page's one primary
(Publish beside it, secondary, while there are changes to publish); a never-published draft has Try (secondary) beside
Publish instead, and no Run. Whoever may edit has **Edit** (secondary, first in the row) while Edit is not the tab
shown: it opens the Edit tab and puts focus on it. Row 2 holds its buttons' room while their code loads, so nothing
under the head moves (oaf-ui#344). In a `BottomSheet`'s peek its buttons share the full width at the 44 px touch size,
under the toggle; a button never shrinks below its icon and label, so at large text (200 %) the row wraps and the
buttons on the next line share it.
When the name's floor and the actions do not fit on one line (large text), the actions wrap to a second line at its
end, never past the panel's edge; the agent's avatar shrinks to 20 px before it would leave.
In a short window at large text the head and the tabs can take most of the window (451 px or more at 200 %). The docked
panel's content then keeps a floor of 8 rem and the panel scrolls as a whole, head included, so the request under the
head is reached by scrolling and by keyboard focus (WCAG 1.4.10 Reflow, oaf-ui#405). At 200 % this applies up to about
720 px tall, not only at 844 x 390. The panel is then the one scroller: the view stops scrolling and lays out at its full
height (a container query on the content's own height), so the wheel or a finger on the view moves the panel (HIG Scroll
views: no scroll view inside another of the same orientation). A request that arrives is brought on screen in whichever
box scrolls (the view, or the panel), and Approve and Reject stay pinned at the foot while the request is in view. The
tabs share the panel's scroll position there; with room to spare each view scrolls on its own and the panel does not.

- **Widths:** 440 (narrow) / 640 (`wide`) / one 336 between 960 and 1279 px (no wide toggle there; tabs and the ribbon go
  icon-only with a tooltip, the label stays the accessible name). It lies over the host; the host's main component
  pads its end by the panel's width while it is open: read `[data-state="open"]` and `[data-wide]` on the panel
  (`:has()`), or keep `open` / `wide` in state.
- **Larger text:** the three widths are those px at the default text size and grow with the text (rem) up to half the
  window (60 % wide, 40 % between 960 and 1279 px), never narrower than the px; a row of tabs that still does not fit
  scrolls sideways. Read the width from its token, never as a number.
- **Phone (< 600 px):** a bottom sheet with the header as its peek and the tabs and content when expanded; no ribbon,
  no wide toggle. It is the same element tree as the docked panel (`useSheet` gives it `BottomSheet`'s peek, grabber,
  toggle and Esc): a view that crosses 600 px, a phone turned, only switches classes and the sheet's own controls, so
  nothing in the head or the tabs is mounted again (the Chat being written, an open dialog; oaf-ui#151). Uncontrolled, it starts as the peek (`peekOnEntry`); `open` means expanded. There the tabs are drawn
  as a segmented control (words only, equal segments on an inset track, the chosen one raised with a strong edge and
  semibold), still a tablist: HIG `segmented-controls.md › Best practices`, "no more than about five segments on
  iPhone".
- **Tabs** are Radix tabs: ←/→ wrap, Home/End, roving tabindex, automatic activation. Every tab's content stays mounted
  (state kept) and scrolls on its own. A tab a person may not use is **left out** of `tabs`, never disabled.
  `shortcut: "E"` binds Alt+Shift+E (matched on `e.code`, so Option+Shift on a Mac): it opens the panel on that tab and
  focuses it; never from a text field or while a modal is open; announced with `aria-keyshortcuts`.

## Ribbon

```tsx
<Ribbon side="right" label="Chat" icon={MessageSquare} expanded={open} controls="agent-panel"
        flags={[{ id: "draft", icon: Pencil, label: "Unpublished", description: "Unpublished changes", tone: "warning" }]}
        onClick={() => setOpen(true)} />
```

Props: `side` (`left` | `right`) · `label` · `icon?` · `flags?` (`{ id, icon, label, description?, tone? }`, tones
`neutral` `info` `warning` `danger`) · `expanded` · `controls` (the container's id) · `keyshortcuts?` · `ref` and any
button prop. Its name is the label then each flag's `description`: "Chat (Unpublished changes)". Each flag shows an icon
and a short word (never colour alone). While `expanded` it is `inert` and slides away with its container. It wears the
floating layer's material; its flags keep their own fills.

## NavDrawer

```tsx
<NavDrawer immersive label={t("shell.nav")} labels={{ close: t("shell.close_nav") }} ribbon={{ label: t("shell.menu") }} header={<Brand />}>
  <MainNav />
</NavDrawer>
```

Props: `label` · `header?` · `children` · `open` / `defaultOpen` (false) / `onOpenChange` · `immersive` · `labels.close`
· `ribbon?` (`label`, `icon?`; omit it and bring your own trigger with `aria-controls={id}` and `returnFocus`) ·
`returnFocus?` · `id?`.

- **Docked** (≥ 1024 px and not `immersive`): an `<aside>` landmark in the page flow, 232 px at the default text size (`w-sidebar`, 14.5rem, so its labels grow with the text, up to 22 % of the window and never under 232 px); place it in
  the shell's grid. No ×, no ribbon. The rail (56 px, 3.5rem) and the collapse toggle are the shell's (C2).
- **Overlay** (below 1024 px, or `immersive`): a modal dialog named `label`, `min(14.5rem, 85vw)` wide
  (`--oaf-shell-drawer-overlay-width`): it covers the page, so unlike the docked drawer it has no 22 % cap and its
  names and labels keep their room at large text. Opening focuses its ×, Tab is trapped, the
  rest is hidden from assistive tech, Esc / the scrim / × close it, focus returns to the ribbon (or `returnFocus`).

## BottomSheet

```tsx
<BottomSheet label="Agent panel" peek={<PanelHeader title={name} />} labels={{ expand: "Open Chat", collapse: "Close panel" }}>
  <Tabs />
</BottomSheet>
```

Props: `label` · `peek` · `children` · `expanded` / `defaultExpanded` (false) / `onExpandedChange` · `labels`
(`expand`, `collapse`) · `onPeekHeightChange?` (keep that much room at the bottom of the page) · `id?`. A **grabber**
(36 x 5, in a full-width strip on top, part of the peek; the strip stands in for the head's top padding, so the
sheet gives up little of its height to it) raises the sheet on a drag up of 24 px or more, folds it on
a drag down, and switches it on a tap; it is a pointer shortcut, hidden from assistive technology, and the expand and
× buttons stay the controls (HIG `sheets.md › Mobile (iOS, iPadOS)`: "Include a grabber in a resizable sheet"). The peek's height
is measured with a `ResizeObserver` (`--oaf-sheet-peek`; the header height until measured). Folded to its peek it
wears the floating layer's material over the canvas; raised, it holds a whole panel of text and covers the stage, so it
turns solid (`bg-surface`) and every pairing on the surface holds inside it.

## The run page's workbench

A run page (`/runs/:id`, `src/screens/m09/RunWorkbench.tsx`, `runWorkbench.css`) is not an immersive view and has
no `RightPanel`: under its header it lays out **two panes** in a grid, the main pane and the right panel. **Each part
of the page has one place**; a second copy of anything is a bug. There is no bottom panel (wave 2 C4b: HIG
`layout.md › Desktop (macOS)`, "Avoid placing controls or critical information at the bottom of a window").

| Pane | Workflow run | Agent run |
|---|---|---|
| Main | The diagram (Drawing / List), its h2 "Steps" | The answer, once, at the top; then the trace, each step a button. The pane is as tall as what it holds, up to the workbench's height (`fit`, run-9) |
| Right (`run-side`, `RunSidePanel`) | "This run": tabs **Summary** (**Step** while a step is chosen), **Timeline**, **Logs** | "This run": tabs **Summary** (**Step**), **Events** |

- **The page's head, first screen** (wave 2 run-1): one way back and a path, "← Runs › Lead triage flow" (a
  `nav` "Breadcrumb"; run-8: never two Back arrows; the link's name says what it is, "Workflow: Lead triage flow").
  Then the h1 and its status, the Input and Result rows, the meta line, and the actions. A failure is **one line**
  (`ApiErrorBanner compact`, `role="alert"`): its icon, the words in bold, the cause, then Explain, Copy report and a
  "Details" disclosure that holds the technical layer. At 1440 x 900 the workbench starts near y = 208 and the
  diagram shows every step of a four-step run; the page's rows sit `stack-md` apart (not the usual `lg` / `xl`), so
  the whole page fits the window with nothing to scroll (`Page rhythm="workbench"`, "A page's rhythm"). On a phone the secondary action ("Open on the canvas", "Show
  on the diagram") moves into a More (…) menu beside the primary; with no primary (an ended run with no Try again) More
  sits at the end of the way-back row instead, as a navigation bar's trailing button, never alone on a row. Only that
  first row sits beside the floating Menu button (`data-offset-first-row`, shell.css); the title, its facts and the
  failure start at the page's edge, and Input and Result keep their label beside the value. The failure's actions and
  Details keep one row under its sentence. A phone at 390 x 844 shows the failed step of a four-step run in the first
  screen (the mockup's measure; `e2e/run-first-screen.spec.ts`).
- **The right panel's tabs** are a segmented control (`SegmentedTabsList`, "Segmented" below), under a head: the
  panel's title "This run" (its h2 and F6 stop), or, while a step is chosen, the step's head (`StepPanelHead`:
  "‹ Summary" to go back, Previous / Next, the step's name as the h2, its kind, "Step N of M" with its state and
  time). The first tab is **Summary** while nothing is chosen and **Step** while a step is (decision 20: in the panel,
  never a modal). Choosing a step opens its Step tab; Back, Escape and browser Back return to the tab it was chosen
  from, and focus to what chose it. "Show in timeline" (a failure) and "Show only these" (a step) open Logs (Events).
  Every tab stays mounted while hidden, so the log keeps its place. After a failure the panel opens on Summary (the
  user's answer, 2026-12-28).
- **The log's tools head the tab they act on**: Timeline has "Only the selected step" and Download; Logs (Events)
  has "Only the selected step", Wrap and Download. "Only the selected step" is off while no step is chosen.
- **The Summary tab**: an instruction in `text-ui` `text-fg-muted` (run-6: 14 px on a desktop, 17 on a phone, never a
  caption), then only what no other place shows: totals, files, the run's details.
- **One selection**, the address's `?step=` (`runSelection.ts`): the diagram's node (drawing and list), the
  timeline's row, the log's step links and the trace's step all read and set it, and carry `aria-current`. Choosing
  from nothing pushes a history entry, moving between steps replaces it; Back to the summary, Escape and browser Back
  clear it, and focus returns to what opened it. A step id from an older link maps to its node. An agent run's
  Events name the step only on the first event of each step (run-9), not on every row.
- **The chosen step's Step tab**: compact facts, then ONE Input | Output box (`IoBox`, ARIA tabs with roving focus and
  a filled active tab). The box opens on Output, on Input while the step runs with no output yet, and keeps the
  person's choice across steps (`?io=`).
- **Size**: the right panel's width (336 to 640, default 440, 336 when the page is under 1100 px) is dragged on its
  separator (`role="separator"`, arrows, Home / End to the least and most, double click to the default) and kept in
  `localStorage` (`oaf.runs.workbench`, `{ side }`; an older record's bottom panel height and fold are dropped). The
  separator draws a 4 px grip and takes a 24 px hit band centred on the 16 px gap, so 4 px over each pane's edge,
  where it is above what the pane draws there. The grid reads `--oaf-bench-side` and `--oaf-bench-h` (set at run time).
- **F6 / Shift+F6** move between the header, the main pane ("Steps", or the agent's answer and trace) and the right
  panel (its heading) (`[data-pane-stop]`).
- **Below 960 px** the panes stack (main, then the right panel with the same tabs) and the separator goes; a chosen
  step is a pushed view that replaces the main pane, never a modal (decision 20). **Every width opens on the
  drawing** (wave 2 M2, the user's answer of 2026-12-28; it opened on the List below 600 px): a phone draws it in
  bands one step wide, so the steps stack top to bottom with a connector between each, and the List is one press
  away. On a phone the diagram's Legend sits in the Steps head, after Drawing / List (`Canvas legendTarget`), so it
  never covers a step.
- **The clock** that words a working step's time lives in `RunStepsProvider` (`runStepWords.tsx`): only what reads a
  step's words redraws each second.
- **The header's Input and Result rows** (`RunIoRows.tsx`, runs step 2b): a labelled row for each, a line of the
  value and a bordered link with the step's name and an arrow to the one place that holds it (accessible name
  "Input: open the step intake"). Workflow run: Input links to the first step, Result to the last end step not skipped (a
  note "Appears when ... ends" and no link before that). Agent run: Input links to the step that received it (its
  Input tab), Result to the answer's heading (`#run-answer-heading`, focus moves there), never the answer's words. A
  plain click chooses the step in place (on the tab named) and marks the link `aria-current`; a new-tab click keeps
  its `?step=&io=` address. Two rows below 960 px of viewport, **one line from 960 px** (wave 2 M1, the user's answer
  of 2026-12-28; it was 1600 px); each link has a 44 px hit
  region at every pointer (TOKENS.md "Sizes", HIG first: this replaces the 24 px links for a fine pointer of the user's
  decisions of 2026-12-24); with a fine pointer it may stay drawn compact and take the region from `hit-target`.
- **The header's slots** (`RunHeaderSlotsContext`, `InHeader`): the header draws the places, under the title for the
  rows and under the actions for a moving workflow run's "Step n of m"; the agent and workflow views fill them
  through a portal, with data only they read.

## Pieces for the panel and the canvas

What the agent and workflow pages need around the right panel, and the answer they show. Each shows in the ds gallery (`ds-gallery.html`;
the canvas's one click in `ds-gallery.html?canvas=click`).

### Segmented

One choice among two or three, side by side: the Chat target and the workflow's Run target ("Published v3 | Draft").

```tsx
<Segmented
  label={t("agent_page.chat.target_group")}
  value={target}
  onValueChange={pick}
  options={[
    { value: "published", label: t("agent_page.chat.target_published", { version }), icon: CircleCheck },
    { value: "draft", label: t("agent_page.chat.target_draft"), icon: FilePen },
  ]}
/>
```

Props: `label` (the group's name) · `options` (`{ value, label, icon? }`) · `value` · `onValueChange` · `name?` ·
`iconOnly?` · any `div` prop (`data-testid`, `className`). A `radiogroup` of native radios: arrows move and pick, the
label is what is seen; the checked segment has the surface fill, a strong edge, semibold and an accent icon (never
colour alone); full width below 600 px. `iconOnly` (a tool row with no room for words, the agent diagram's
Diagram | List) shows only the icons, keeps the words as the radios' names and their tooltips, and keeps its own size
on a phone. Controlled only: the caller owns and remembers the choice. Not for actions, not for more than three, not for
views with their own address (those are links, `aria-current`).

**Tabs drawn as a segmented control** (`SegmentedTabsList`, `SegmentedTabsTrigger` from `tabs.tsx`, with Radix `Tabs`
and `TabsContent`): two or three views that swap a panel's content in place, such as the run page's right panel
(Summary, Timeline, Logs). ARIA tabs, not radios: each tab controls its panel, arrows move between them. The same
look as `Segmented` (the active tab has the surface fill and the strong edge, semibold), as wide as its panel, each
segment a 44 px region. HIG `segmented-controls.md › Best practices`: "Use a segmented control to provide closely
related choices that affect an object, state, or view." A count goes after the label in `text-caption` ("Logs 17").
The segments share the width but never shrink below their words: at large text (200 %) they wrap onto a second row, and
a label wider than the control wraps inside its segment (`accessibility.md › Vision`). When the shown tab changes by
code (a step chosen from a Timeline or Logs row shows Step), the tab list is drawn anew so its one Tab stop is the
selected tab (WCAG 2.4.3); a tab the person picks keeps the list and its focus.

### LockLine

Somebody else's edit lock in row 2 of a panel head (decision 23): a lock icon and "Luis Romero is editing", Take over
at the end of the row.

```tsx
<PanelHeader title={name} below={<LockLine message={t("workflowCanvas.lock_holder", { name })}
  takeOver={mayTakeOver ? { label: t("workflowCanvas.take_over"), onClick: takeOver } : undefined} />} />
```

Props: `message` · `takeOver?` (`label`, `onClick`, `disabled?`; leave it out for a person who may not) · any `p` prop
(`data-testid`, on the line). A fragment of two row items (the `status` line and the button, `ms-auto`), so it lays out
with the rest of the row. On an ordinary page use the taller `EditLockBanner`.

### AgentPicker

Choose one published agent by name, where a setting holds an agent's id: the workflow's agent step (`agent_id`,
workflow-2). People never type or paste `agt_…`; the id shows only in "Edit the settings as JSON" and in the not-found
state.

```tsx
<AgentPicker label={t("workflows.setting.agent_id")} value={settings.agent_id} agents={choices}
  disabled={!editable} onChange={(id) => setSetting("agent_id", id)} />
```

Props: `label` · `value` (the agent's id; `undefined` or `""` is none) · `agents` (`AgentChoice`: `id`, `name`,
`robotSeed?` (the stored robot seed the avatar is drawn from, #339), `pictureFileId?`, `published`, `version`; `undefined` while the list is read) · `onChange(id)` · `disabled?` ·
`pageSize?` (8). The screen reads the list (the workflow step uses the shared agent directory,
`ds/avatar/directory.ts`, the read that also names the step on the canvas) and decides what a failed read shows: the
step falls back to the text box it had.

- **The button** is a field (strong border, field radius, 52 px tall with its 32 px `AgentRobotAvatar`): the chosen
  agent's avatar, name and "Published vN". Every agent shows its own avatar, the one the agent cards show (`AgentRobotAvatar` with the uploaded
  picture, else its robot), on the button and on every row, drafts included; never a generic glyph or an initial.
  None chosen: an empty dashed slot (there is no agent to show), "Choose an agent" and the field error
  "Required. Choose an agent so the step can run." (`aria-invalid`). A saved id the list does not hold: "Agent not
  found" with the robot its id draws (as the canvas tile), the id in mono and a warning note under the button; nothing changes until another agent is chosen
  (like `StepToolPicker`). A saved agent that is a draft now: its name, "Draft" and a note to publish it or choose
  another. Its accessible name is everything it shows (WCAG 2.5.3): the label, the agent and its second line ("Agent
  Lead triage Published v1").
- **The list** opens under the button: a search field ("Find an agent", narrows by name as you type), **Published**
  (avatar, name, "Published vN", a check on the chosen one), then **Drafts: publish them to use them here**, greyed
  (`aria-disabled`, muted text that keeps its contrast, the avatar at half opacity) and never chosen, then
  "4 of 9 agents" and Show more. Each group is ordered by name, so the hidden rows are predictable. From 600 px it
  floats over what follows (`z-popover`, the popover shadow); on a phone it sits in the page's flow, so it never
  covers the panel or needs a sheet.
- **Keys** as `WhatRanPicker`: ↓ or ↑ on the button opens it; in the search field (a `combobox` with
  `aria-activedescendant`) ↑ ↓ Home End move over the agents that can be chosen, Enter picks; Esc closes. Picking or
  Esc puts focus back on the button; Esc works wherever focus is inside the list (the field or Show more). Show more
  puts focus back in the search field (the button goes with the last page). A press outside or focus leaving the
  picker closes it; a press inside it that is not on a row (the count, the search icon) keeps it open (HIG
  `popovers.md`: a popover closes on a press outside it or on a choice).
- Rows and Show more keep the 44 px target. The canvas node of an agent step reads "Agent · <name>", "Agent · choose
  one" with none, and "Agent · not found" once the list is in and the agent is not in it (both in the warning tone).

Not for a short fixed list (a `select` or `Segmented`), not for choosing several agents.

### Badge tones and props

`Badge` tones: `neutral` · `ok` · `warning` (paused, waits for something; the timed-out triple) · `danger`, always with
an icon and a word. Any other prop goes to the chip (`data-testid`, `title`, `aria-*`): no wrapping `span`.
`StatusBadge` stays the one for run and node states.

**Unpublished changes are always `warning`** with the `PencilLine` icon ("Unpublished", "Unpublished changes"), the
tone and icon of the ribbon's Unpublished flag: on the agents list, the agent page and the workflow page. Draft is
`neutral` (`FilePen`); Published vN is `ok`.

### Canvas: one click and the selected step

```tsx
<Canvas graph={graph} kinds={kinds} mode={editable ? "edit" : "readonly"} label={name}
  onNodeClick={(id) => open({ type: "node", id })}
  onEdgeClick={editable ? (index) => open({ type: "edge", index }) : undefined}
  selected={openStepId}
  onOpen={open} />
```

- `onNodeClick(id)`: one click on a step, **in every mode** (decision 14: one click opens a step). React Flow sends no
  click after a drag, and a click on a control inside the step (its "+", a link, a port) stays that control's. Given,
  it replaces the read-only one-click `onOpen`; a double click still calls `onOpen`.
- `onEdgeClick(index)`: the same for a connection.
- `selected`: the step drawn as selected, the one open in the panel. A new value replaces the selection (the person's
  clicks still select in between); `null` clears it; left out, the canvas keeps its own.
- `current` (read-only, the run page): the chosen step, marked `aria-current` in the drawing and the outline.
- `nodeStatus` (read-only): each step's state words ("Done · 2.4 s"), added to its accessible name ("Step triage,
  Quick agent, Done · 2.4 s"). A read-only canvas's keyboard help never mentions Delete or moving a step.

- `ref` (`CanvasHandle`): `focusNode(id)` focuses a drawn step (React Flow pans to it) and returns its element, `null`
  when it is not drawn (list view, a removed step). It is what a panel's `returnFocus` calls to give focus back to the
  step that opened it:

```tsx
const canvas = useRef<CanvasHandle>(null);
<Canvas ref={canvas} … />
<RightPanel returnFocus={() => (lastStep.current ? canvas.current?.focusNode(lastStep.current) ?? null : null)} … />
```

Don't find steps in the canvas's DOM (`.react-flow__node[data-id]`) to open or focus them: use these.

### Diagram edges: still at rest, flowing while live or pointed at

The rule for **every** diagram (the workflow canvas in each mode: the workflow page, the builder, a run; and the
agent diagram, `src/screens/m06/AgentDiagram.tsx`, at every width, including the stacked layout below 960 px):
each edge always shows the direction the data goes, from its source to its target, and it
moves only when there is a reason to. HIG: `motion.md › Providing feedback`, "In apps, generally avoid adding motion
to UI interactions that occur frequently"; `accessibility.md › Cognitive`, reduce "automatic and repetitive
animations". This replaced the earlier rule that every edge always shows a looping flow (2026-12-27).

- **At rest: still.** Every edge is drawn with the calm dashes, `--oaf-diagram-edge-flow-calm-dash` (12) / `-gap`
  (4), standing still. `Canvas` gives every edge the class `oaf-edge-flow` (`canvas.css`); the agent diagram draws
  `.oaf-ad__line` the same way (`agentPage.css`). The rest look is the reduced-motion look, so turning motion on adds
  movement and never changes the drawing.
- **An arrowhead** at the target of every edge, always (`MarkerType.ArrowClosed` in the line's colour on the canvas,
  the `-head` markers on the agent diagram). The arrowhead alone carries the direction at rest.
- **The flow: while the person points or focuses.** The dashes travel along the line towards the target, one cycle
  every `--oaf-diagram-edge-flow-calm-duration` (1600 ms), linear, looping, only while the pointer is over the edge or
  one of the steps it joins, or keyboard focus is on either (`:focus-visible`). On the canvas: `:hover` and
  `:focus-visible` on the edge, and `oaf-edge-lit`, which `Canvas` sets on the edges into and out of the step pointed
  at or focused. On the agent diagram: the lines of the node pointed at or focused (`data-active`, the highlight they
  already take). Only those edges move, never the whole diagram: the canvas fills the work area and the pointer
  rests on it while a person builds, so a whole-diagram hover would keep every edge moving through the most frequent
  interaction there is.
- **The flow: while a run is live** (canvas `mode="run"` with `states`): an edge feeding a working step (or one
  waiting for a person) takes the activity tone, 3 px, and the faster flow, `--oaf-diagram-edge-flow-duration`
  (900 ms) (`oaf-edge-running`). An edge items have passed along takes the done colour, 2.5 px (`oaf-edge-passed`),
  and is still. Each has its own arrowhead colour. A finished run (succeeded, failed, cancelled, timed out) has no
  working step, so its diagram is still. The agent diagram keeps its run marks: taken (highlighted, still), live
  (a solid line with its own fast dashes, `.oaf-ad__flow`, for as long as the run is on it) and failed in red.
  Colour is never the only sign: the steps' badges say their state in words.
- **Reduced motion** (`prefers-reduced-motion: reduce`): nothing moves, ever: not on hover or focus, not in a live
  run. Every flow rule sits inside `@media (prefers-reduced-motion: no-preference)`, and the reduce block sets
  `animation: none` as well. The dashes stay, still, the arrowhead stays, and a chevron at the middle of each edge
  points towards the target; the run colours and widths stay (the agent diagram's live edge keeps still dashes too).
  The chevron is drawn only under reduced motion: at rest without it the arrowhead is enough, and there the chevron
  stands in for the flow that hover, focus and a live run would add. It is an open "›" path at the edge's midpoint,
  turned along it, in the edge's colour, drawn by the shared `EdgeMidChevron` (`src/ds/canvas/edgeMid.tsx`, exported
  from `src/ds/canvas`): give it the edge's path (`<EdgeMidChevron d={edge.d} className="oaf-ad__mid" />` on the
  agent diagram), or none, and it measures the sibling `.react-flow__edge-path` (the canvas wraps every edge type, a
  caller's `edgeComponent` too, with `withMidChevron`). `oaf-edge-mid` on the canvas (`canvas.css`), `oaf-ad__mid`
  on the agent diagram (`agentPage.css`).
- **A connection with a problem** (oaf-ui#380): when the last save reports a problem fixed on the connection
  itself (`CONNECTION_REASONS` in `src/ds/canvas/problems.tsx`: an agent step's missing `task` or `input`), the
  canvas draws a circled alert at the middle of that edge (`oaf-edge-problem`, `canvas.css`): the icon in the
  danger colour on a neutral surface disc with the strong neutral border, never a coloured border or a coloured
  line. It is 28 px with a 44 px hit region and, where the page opens connections, a button named "Problem on the
  connection from a to b: open it" (words, not an arrow a screen reader reads as "right arrow") that opens the connection, a larger target than the line. Elsewhere it only marks the
  line. It covers the reduced-motion chevron at that point; the arrowhead still gives the direction. Colour is not
  the only sign: the icon, its name, and the step's problem count and panel say it in words.

- **Stacked stages** (DS-8; the agent diagram below 960 px, where its four stages stack top to bottom): **one
  directed connector between each pair of stacked stages** (inputs → agent → capabilities → output), a straight
  line down the middle from the end of one stage to the heading of the next, drawn as every edge: still calm
  dashes and an arrowhead at rest; lit and flowing while a node of either stage is pointed at or focused; while a
  run is on the diagram it takes the strongest mark of the node edges it stands for (failed, then live, then taken),
  and a connector before a marked one is taken (the run passed that way), so only the connector into the stage the
  run is in flows. A connector stands for edges both ways only between the agent and its capabilities (calls go
  down, results come up): it flows down for a live call; a live result alone draws it lit and still, so its dashes
  never run against the data. Under reduced motion it is still and its mid chevron points down. The connectors are measured
  from the stages (`--oaf-ad-lines: stacked` in `agentPage.css`), never hidden: HIG `layout.md › Size classes`,
  "Keep functionality the same as size classes change". Checked at 390 px in `e2e/diagram-flow.spec.ts`.

A new diagram keeps this: draw each edge as one path from its source to its target, with the still calm dashes and
an arrowhead; run the calm flow from these tokens only on hover or focus of the edge or its step and, faster, on a
live run's edge, inside `prefers-reduced-motion: no-preference`; and under reduced motion add the mid-edge chevron.
Checked by `src/ds/canvas/edgeFlow.test.ts` and `e2e/diagram-flow.spec.ts`; shown in the gallery (`ds-gallery.html`,
"Diagram edges", and `?canvas`, `?canvas=run`).

### Canvas: node shapes and legend

The shape of a step says what it does (canvas design note, section 1). Every diagram draws it: the workflow canvas
(`Canvas` in each mode, so the builder and the run page too) and the agent diagram (`src/screens/m06/AgentDiagram.tsx`).
The table is `src/ds/canvas/shapes.ts` and nowhere else.

| Role | Shape (outline) | Workflow kinds | Agent diagram nodes |
|---|---|---|---|
| `start` | Left end fully rounded, right corners square | `trigger.*` | Conversation, API, every trigger |
| `agent` | Rounded rectangle with an inner frame line | `agent.*` | The agent, sub-agents |
| `tool` | Rectangle with a bar inside each side | `tool.call`, `logic.subworkflow` | Tools, allowed hosts |
| `decision` | Hexagon, pointed left and right | `logic.if`, `logic.switch` | none |
| `control` | Octagon (cut corners) | `logic.loop`, `logic.merge`, `logic.wait` | none |
| `data` | Parallelogram (sides slanted 12 px) | `data.*` | Knowledge |
| `human` | Trapezoid, wider at the top | `human.*` | none |
| `end` | Right end fully rounded, left corners square | `output.*`, `logic.stop_error` | Output format, reply |
| `step` | Rounded rectangle | a kind that is not installed | none |

```tsx
// Inside any node box that is `position: relative`: the outline behind its content.
<div className="relative oaf-shape-focus" tabIndex={0} style={{ paddingInlineStart: 16 + SHAPE_PADDING[role].start }}>
  <NodeShape role={roleOf(kind)} state={state} problem={problems.length > 0} unused={unused} selected={selected} />
  …name, kind, badge…
</div>
<CanvasLegend roles={rolesDrawn} states={statesShown} edges={edgeMarksShown} />
```

- **`roleOf(kind)`**: by slug, then by group (`trigger` start, `agent` agent, `tool` tool, `logic` control, `data`
  data, `human` human, `output` end); `undefined` (not installed) is `step`. `shapePath(role, width, height, inset)`
  gives the outline as one closed path; `shapeDetail` the agent's inner frame and the tool's bars.
- **`NodeShape`** draws the outline as an SVG behind the content, sized to its parent with a `ResizeObserver`
  (layout sizes, so zoom does not distort it), `vector-effect: non-scaling-stroke`. Tones (`data-tone`) never colour
  the outline (TOKENS.md "No coloured borders"): every tone is `border-strong` on `surface`; unused dashed on `page`;
  skipped on its dimmed fill; a running or failed step a 2 px stroke. The state is the node's badge (icon and word),
  a problem its note. `selected` adds a ring in the ink as a second path, on the selected fill. **Run rings** (feedback
  states), stacked outwards after the selection ring, each in the node's own shape and neutral: running, the sweep (a
  2 px `border` track with a darker head going round, `data-ring="sweep"`); waiting for a person, the attention ring
  (`canvas-node-ring-needs-you`, `border-strong`, a slow ring until seen, `useSeen`, then 1 px); done or failed, one
  `border-strong` ring as the outcome lands (only on a change, for 4 s). Under reduced motion: the sweep's track stays,
  dotted in `border-strong`, its head hidden; the attention ring is a static 3 px line; the outcome ring a static one. `stroke` is 2 on the canvas, 1 on the agent diagram.
- **Run words in a node**: the badge says "Needs you" (not "Waiting for a person") on one line, never wrapped into a
  circle (`StatusBadge ringless`: the node's ring is the motion, not the badge's). `CanvasProps.looks` (step id ->
  `StatusLook`, e.g. `timed_out`) refines a step's state for its badge, tone and the legend.
  The host's own box draws no border, background or rectangular ring.
- **Padding**: add `SHAPE_PADDING[role]` to the node's inline padding on each side, so text never touches a
  slanted, pointed or round side.
- **`ShapeGlyph`**: the 16 px glyph beside the icon in the outline view (`CanvasOutline` rows). Decorative.
- **`CanvasLegend`**: a "Legend" disclosure button (`aria-expanded`, `aria-controls`) and a panel after it in the
  DOM (not a modal, not a popover, no focus trap; Esc closes it and focus returns to the button). `placement`:
  `down` (below the button), `up` (above it, by position only) or `inline` (in the flow). It lists only the roles
  present, glyph and word; in a run also the states shown (`StatusBadge`, with `stateLabels` where the diagram's
  badges use other words) and the edge marks ("Passed", "Working now", "Failed here"). `Canvas` shows it by default
  in a React Flow panel at the **top right, opening downward**, so it never meets the zoom controls, a page's
  bottom tools island; below 600 px it opens in the canvas's full width. With `legendTarget`
  (an element), `Canvas` portals the Legend into that slot instead, in a pane's head, so it never covers a step:
  the run page does this on a phone (its Steps head, after Drawing / List). `CanvasOutline` shows the same toggle
  at the top of the list (`inline`), so the list view has it too (the workflow page opens on the list on a phone;
  the run page opens on the drawing at every width). Both take
  `legend` (default on; `legend={false}` leaves it out). The agent diagram puts it at the end of its tools row
  (`.oaf-ad__tools`, `align="end"`, `down`); on a phone the row has no Legend button and the Legend is the first
  item of the page's More (⋯) menu: `toggle={false}` with `open` / `onOpenChange` drops the button, gives the panel
  a Close button, moves focus into the panel when it opens, and `returnFocus` names where focus goes when it closes
  (the ⋯ button). The workflow page's tools island (`.oaf-wf-page__tools`) wears the floating layer's material while
  it floats over the canvas; on a phone it sits in the list's flow, in the content layer, and is flat there.
- **The agent diagram's tools row** (agent-detail-2): the run picker, Diagram | List (`Segmented iconOnly`) and the
  Legend are one row above the diagram, in the page's flow on the ribbons' line, never over the diagram; the
  diagram scrolls below it (`.oaf-ad__scroll`). It sits on the canvas with no material (nothing floats). Below 960 px
  the ribbons float over the stage's edges, so the row starts after the Menu ribbon's room and, while the panel is
  closed (600 to 959 px), ends before the panel ribbon's: nothing in it is under a ribbon. On a phone the picker never
  shrinks below its words: when the row cannot hold it beside Diagram | List (320 px) the row wraps onto a second line,
  and the picker fills what is left of its line. With large text (the stage narrower than 18 rem: 150 % and up at
  390 px) the row goes below the Menu button, across the stage, instead of beside it (a rem container query, so it
  follows the text size). Only with the Legend in the More menu does its
  panel leave the row's flow (`data-legend-in-menu`); elsewhere (the builder) the Legend button stays in the row.
  Opening the Legend from More folds the sheet to its peek first, so the panel is never behind it. Between 600 and
  959 px, while the panel lies open over the stage, the row ends at the panel's leading edge and the Legend is in the
  panel's More too (opening it closes the panel; on close, focus goes to the row's Legend button); closed, the Legend
  button is back in the row. When the room left of the open panel cannot hold the row's controls (600 to 639 px at
  100 % text, up to about 768 px at 200 %: narrower than the run picker), the panel covers the stage up to the Menu
  ribbon's room, as the sheet does on a phone, and the stage is hidden (`data-panel-covers` on `.oaf-agent-page`,
  measured from the row, so it follows the text size and the run's name): no control is ever drawn under the panel,
  and Close panel brings the row and the diagram back. HIG `split-views.md › Phone (iOS)`: in a compact width "it's
  difficult to display multiple panes without wrapping or truncating the content"; `layout.md › Size classes`: "you
  can change the amount of functionality that's visible onscreen as the amount of space changes". HIG: `layout.md › Visual hierarchy`, "Group related items to clearly express related information or
  functions".
- **Zoom** (WF-5): by default `Canvas` fits the whole graph (zoom 1 at most). With `startReadable` (the workflow
  page's canvas and a run drawn on it) it opens at the reading size instead, zoom 0.9 to 1 (`readableViewport`,
  `viewport.ts`): a graph that fits is centred, one that does not opens at its start (left, where the data flow
  begins) and is panned, and a wider screen shows more of it at the same size. "Fit the workflow on screen" then
  shows all of it however small, and the control after it ("Back to the reading size") returns to the reading size.
  `readableZoom` (the run page) keeps fitting, never below 0.6.
- **Wheel and pinch** (`Canvas`): the mouse wheel pans the canvas (a sideways wheel, or Shift + wheel outside a
  Mac, pans sideways); Ctrl + wheel or Cmd + wheel zooms, and so does a trackpad pinch (the browser sends it as a
  wheel with Ctrl). The zoom controls and the keyboard are unchanged. A pan or a zoom by wheel or pinch is the
  person's move, like a drag.
- **The step that needs attention** (`attend`, with `states`: a run on the workflow page and on the run page): the
  canvas brings into view the step that failed, else the one waiting for a person, else the one running, else the
  last one finished (`attentionStep`, `attention.ts`; ties go to the earliest in reading order). It does so once on
  opening (a jump, from the reading size when `startReadable`) and again whenever that step changes (a glide of
  0.4 s, a jump under `prefers-reduced-motion`), centring the step on the axis it was out of view on at the zoom
  the view has (`revealViewport`); a step already in view moves nothing. Once the person moves the view while a run
  is shown (drags, scrolls, pinches, uses a zoom or Fit control, tabs to a step, or picks a step by a click or by
  Enter or Space, a click on a control inside the step included) the canvas does not move it again
  for that run; a run with another id (`attendKey`) is followed afresh, and a move made while no run is shown
  (editing) counts for none (`follow.ts`). Keyboard focus is never moved.

Accessibility contract:

- The shape is never the only cue. Every node writes its kind in words, and a canvas step's accessible name is
  "name, kind" (`canvas.node_label`); an agent diagram node's button is described by its kind line. The shape and
  the glyph are `aria-hidden` and add no ARIA.
- **Focus follows the shape.** The focusable host has the class `oaf-shape-focus` (a canvas step's React Flow
  wrapper; an agent diagram node, whose button has `oaf-shape-focus-target`). On `:focus-visible` the shape draws a
  third path outside the outline by `--oaf-focus-ring-offset`, in `--oaf-color-focus` at `--oaf-focus-ring-width`,
  and the host's rectangular outline is turned off. Only hosts that draw a shape turn it off. On a selected step
  the focus ring is drawn outside the selected ring (one more offset and ring out), so focus always shows a
  change (WCAG 2.4.7); selection never replaces a problem's or a run state's outline colour.
- **Ports** sit on the outline at their height (`edgeInsetAt(role, width, height, y, side)`), and their labels
  clear it by 8 px, on slanted and pointed sides too.
- The stroke colours are the ones `check:contrast` already holds to 3:1 on `bg-canvas`; no new token.

To add a kind: nothing to do if its group's role fits (a new `logic.*` is `control`, a new `output.*` is `end`).
Otherwise add its slug to `BY_SLUG` in `shapes.ts`, then the row in the table above; `shapes.test.ts` checks that
every kind the service serves (`src/api/fake.nodeKinds.json`) has a role other than `step`. A new role needs its
path in `shapePath`, its padding in `SHAPE_PADDING`, its word in `canvas.shape.*` (en and es) and a row here.
Shown in the gallery (`ds-gallery.html`, "Node shapes"; `?canvas=run` for the legend in a run).

## Create modals and choice cards

The short form that makes something (New agent, New workflow): mockup `.oaf-sheet` and `.oaf-choice` (COMPONENTS.md,
"Dialog and Sheet", "Fields", "Create agent modal"). Decision 20: a modal only for a short form or a confirmation,
never for runs, traces or anything that needs the diagram. Shown in the gallery ("Choice cards and the create modal").

### CreateDialog

```tsx
<CreateDialog
  title={t("agents.new_agent.title")}
  description={t("agents.new_agent.body")}
  bodyLabel={t("agents.new_agent.title")}
  bodyRef={bodyRef}
  busy={busy}
  status={busy ? submitLabel : ""}
  onClose={close}
  onSubmit={() => void submit()}
  footer={<><Button variant="secondary" onClick={close} disabled={busy}>{t("ds.cancel")}</Button>
          <Button type="submit" aria-busy={busy} disabled={busy}>{submitLabel}</Button></>}
>
  <Field label={t("agents.new_agent.name")} mark={t("agents.new_agent.required")}>{(p) => <Input {...p} autoFocus />}</Field>
  <fieldset>…ChoiceCards…</fieldset>
</CreateDialog>
```

Props: `title` · `description?` · `bodyLabel` (the body region's name: the title's words) · `onClose` · `onSubmit`
(Enter or the submit button; the event's default is prevented) · `footer` (Cancel, then the one primary, `type="submit"`)
· `children` (the body) · `busy?` (Esc and a click outside do not close it; disable the buttons yourself) · `status?`
(a polite live region, mounted empty) · `bodyRef?` (scroll an error into view) · `bodyTestId?`.

- **Fixed header and footer, one scrolling body**: the primary is always in view. The body is reachable from the
  keyboard (`tabIndex=0`) and a region named as the modal is.
- **Desktop**: hung `stack-2xl` from the top, at the sheet width (640). **Below 600 px a bottom sheet** (the ds's one
  phone breakpoint, as the mockup's `.oaf-sheet`: `max-tablet:` in classes, `MOBILE_QUERY` in code; never `sm`):
  full width, the footer above the safe-area inset, the buttons stacked with the primary on top. `DialogFooter`
  stacks below the same 600 px in every dialog.
- Mount it while open (it is always `open`); give focus back to the opener in `onClose` when the opener is not a
  Radix trigger. For a confirmation keep `Dialog` + `DialogContent`.

`Field`'s `mark` puts "(required)" / "(optional)" after the label, muted and regular (COMPONENTS.md, Fields); it is
part of the label's accessible name.

### ChoiceCard

```tsx
<fieldset className="grid gap-2">
  <legend className="mb-stack-sm text-sm font-medium text-fg">{t("agents.new_agent.how")}</legend>
  <div className="grid gap-2 sm:grid-cols-2">
    {WAYS.map((way) => (
      <ChoiceCard key={way} name={`${ids}-way`} checked={picked === way} onChange={() => pick(way)}
        disabled={busy || why[way] !== null}
        title={t(`agents.new_agent.${way}`)} description={why[way] ?? t(`agents.new_agent.${way}_body`)} />
    ))}
  </div>
</fieldset>
```

Props: `name` (the group's) · `checked` · `title` (the accessible name) · `description` (its description; for a
disabled card, **the reason**, never disabled without one) · `onChange` (optional on a read-only card) · `disabled?` ·
`readOnly?` (text, not a radio; see below) · `side?` (a trailing badge or
icon) · `value?` · `className?`. A native radio inside a label: the whole card is the hit area, arrows move and pick
within the group. Checked: accent edge, selected fill, filled radio. One per option of a "pick one, then confirm"
group (how to start, a template, an agent to copy); not for actions or navigation (links), not for two or three short
options side by side (`Segmented`).

**Read-only is not disabled** (DS-5). Someone who may see a choice but not change it (Settings → Web access for
anyone but an admin) gets the current choice as text, not the group with its radios disabled: disabled radios cannot
be focused, and their greyed value fails 4.5:1 (`text-fg-disabled` is contrast-exempt, for unavailable controls
only). `ReadOnlyChoice` keeps the question as the group's name, shows the current option as `<ChoiceCard readOnly>`
(title in `text-fg`, its line in `text-fg-muted`, no radio, no `bg-disabled`) and says who can change it as the
group's description, as Settings → Models does for its values:

```tsx
<ReadOnlyChoice legend={t("settings.web_access.question")} reason={t("settings.web_access.admins_only")}>
  <ChoiceCard readOnly value={current}
    title={t(`settings.web_access.mode.${current}`)} description={t(`settings.web_access.mode_help.${current}`)} />
</ReadOnlyChoice>
```

A read-only `ChoiceCard` takes no `name`, `checked`, `onChange` or `disabled` (the type refuses them); an interactive
one must have all of `name`, `checked` and `onChange`.

**Read-only fields** (DS-5, any control, not only choices). Decide first which case it is:

- **The person's role means they can never change it here** (a viewer, a builder on an admin setting): read-only.
  Show the value as text in `text-fg` beside its label (a `Details` row, or the label above the value), never a
  disabled control, and say once, near the top of the section, who can change it ("Only an admin can change this.").
  Nothing in it is focusable. Settings → Models and Web access are the reference.
- **A temporary lock** (someone else is editing, a save is in flight, the step is not chosen yet, a live run): keep
  the control, disabled, with the reason next to it or in the section's banner (the DisabledReason rule). It will be
  usable again in this session, so it keeps its shape.
- **Both at once** (the control is locked until the person takes Edit, and only people with edit rights can): treat
  the person without the right as read-only (text), and the person who has it as a temporary lock (disabled, with
  "Choose Edit to change this").

Still drawn disabled for everyone, to move to this pattern in wave 3 (each mixes the role and the edit lock): the
agent page's engine, memory and summary switches and output choice (`m06/EngineSettings.tsx`, `OutputSection.tsx`,
`RunSettingsSection.tsx`), and the workflow editor's step mode, connection and mapping name (`m08/NodePanel.tsx`,
`StepConnection.tsx`, `EdgeMappingPanel.tsx`).

## Feedback and detail patterns

From `src/ds/patterns` (mockup `components.css`: `oaf-banner`, `oaf-disclosure`, `oaf-activity`; COMPONENTS.md). Shown
in the gallery (`ds-gallery.html`, "Banner"; `&technical_level=technical` opens the technical layer).

### Banner: the two-layer error

A situation that affects the whole surface and may need a decision: a page that failed, offline, a conflict, a lock
lost, no model available. Its failure form is **the two-layer error** of proposal §4.6: the message once, as the
title; the next step as the body and its actions; the operator's detail folded under "Show technical details", open
by default at the technical level ("Technical details").

```tsx
<Banner tone="danger" urgent title={t("errors.provider.unreachable")}
  actions={<><Button size="sm" variant="secondary" onClick={retry}>{t("ds.retry")}</Button></>}
  technical={<pre className="…bg-inset font-mono text-caption">{report}</pre>}>
  <p>{t("run.failed.next_step")}</p>
</Banner>

// A page that could not load or do what it is for, from the API's error:
<ApiErrorBanner error={error} actions={<Button size="sm" onClick={retry}>{t("ds.retry")}</Button>} />
```

`Banner` props: `tone` (`info`, the default · `success` · `warning` · `danger`) · `title` (bold, the message) ·
`children` (the body: the next step) · `actions` (small buttons) · `technical?` (the operator's layer; leave it out for
someone who has nothing to do with it) · `urgent` (`role="alert"` when work is blocked or lost; else `role="status"`)
· `note` (`role="note"`: a standing notice that is not news, such as "You're offline" while it lasts, so it does not
collide with the page's own `status`; `urgent` wins) · `page` (full bleed under a page header) · `icon?` · `compact`
(below) · any `div` prop. Icon and title per tone, never colour alone; one banner per surface at a time.

**`compact`: one line in a page's head** (wave 2, run-1; the run page's failure). The title and the body run on as one
sentence ("**Failed at published:** the model provider could not be reached. Fix that step, then run it again."), the
actions sit quiet (ghost) at the end of the same line, and the technical layer is behind a "Details" / "Detalles"
button (`aria-expanded`, `aria-controls`) whose region opens under the whole line; open by default at the technical
level. One line of 44 px on a desktop; on a phone it wraps to the sentence plus one row of actions. HIG
`layout.md › Visual hierarchy`: "place the most important items near the top" and "Use progressive disclosure". Use it
where the failure heads a working surface that must stay in the first screen; a page that failed to load keeps the
full banner. `ApiErrorBanner` takes `compact` too.

### Toast

A short notice that comes and goes (`useToast()` inside `ToastProvider`; `useToastIfProvided()` where there may be none):
`toast({ title, body?, tone?, action?, duration? })`. Tones `neutral` (default) · `info` · `success` · `warning` ·
`danger` · `activity`, on the surface with no stripe and no coloured edge (TOKENS.md "No coloured borders"): except
neutral, the tone's icon on a tile (`toast-icon-tile`, 28 px) carries the tone, with the words. It enters like the banner (a short slide from the end
edge) and leaves with the banner's exit; under reduced motion it appears and goes. Duration: the token
`--oaf-toast-duration-default` (5 s), 8 s with an action, and a danger toast stays until closed. At most three at a
time. "Back online" is a success toast (`OfflineBanner backOnline="toast"`).

### Loading and empty inside a container

`Page`, `SplitPanes` and `RightPanel` have no loading or empty state of their own: what fills them draws it, with the
primitives and nothing hand-made. A region waiting for its data renders `Loading` (bar, label, skeleton; nothing for
300 ms), a lazy part's `Suspense` takes `RouteFallback`, a label inline takes `LoadingLabel`, and a region with nothing
to show takes `EmptyState` or `NoMatch`. Never a bare "Loading…" line, and never `fallback={null}`.

`ApiErrorBanner` props: `error` (an `ApiErrorBody`) · `nextStep?` (else "Try again. If it keeps failing, tell whoever
runs OAF and give them the report.") · `actions?` (yours first; Copy report is always last) · `technical?` (more of
the operator's layer, after the code and the reference) · `children` (what you know beyond the code, in the body) ·
`page?` · `compact?`. **Use it for a page-level failure** (the page could not load what it shows, or start what it runs); keep
`ApiErrorMessage` for a refusal inside a form, a dialog or a row, where the person fixes it in place.
`onRetry` (a query's `refetch`) puts Try again first. Used today by the pages whose main read failed: agents, an
agent, a workflow and its editor, runs, Needs you (list and one action), a connection, templates, people, run
settings, alert rules, spend limits, notification channels, the chat adapters, and the operator pages. The run page
adopts it in a follow-up (oaf-ui#122). In the gallery, `?screens&down=/v1/agents&at=/agents` shows one (`?down=`
fails every GET of a path until `window.__oafUp()`).

### Disclosure

A native `<details>` with a chevron that turns (mockup `oaf-disclosure`): "Technical details", "More options", a change
log, a raw value. Closed by default; `technical` opens it by default at the technical level, also when the level
arrives after it mounted; once the reader opens or closes it, their choice wins.

```tsx
<Disclosure technical summary={t("ds.banner.technical_details")}>
  <pre className="m-0 rounded-md border border-border bg-inset px-inset-md py-inset-sm font-mono text-caption">{raw}</pre>
</Disclosure>
<Disclosure bare summary={t("builder.change_log")}>…</Disclosure>
```

Props: `summary` (the control's name) · `children` · `defaultOpen?` · `technical?` · `bare?` (no rule above: inside a
banner, a card, a step; `oaf-disclosure--bare`) · `onOpenChange?` · any `details` prop. The summary is the button
(`<summary>` brings its name, state and keyboard); the chevron is decoration and turns in `duration-fast`. Raw
technical text goes in an inset mono block as above. `Banner`'s technical layer and `StructuredValue`'s JSON use it.
Not for navigation, not for content most people need (that stays visible), not for a step's settings (the panel).

### ActivityList

A run's human milestones as one list (mockup `oaf-activity`): Starting · Thinking · Used *files.list* · Answered.

```tsx
<ActivityList aria-label={t("run.activity")} items={[
  { id: "start", state: "done", label: t("run.starting"), time: "10:32", dateTime: run.started_at },
  { id: "tool", state: "current", label: t("run.used_tool", { tool }) },
  { id: "answer", state: "pending", label: t("run.answer") },
]} />
```

Props: `items` (`{ id, state, label, time?, dateTime? }`; states `done` (success check) · `current` (activity
spinner, `ActivitySpinner`: a still dashed circle under reduced motion; `aria-current="step"`) · `needs_you` (the hand
in the Needs you tone, said "Needs you", `aria-current="step"`: the run waits for a person there) · `pending` (subtle
circle) · `failed` (danger) · `timed_out` (a stopped timer in the warning tone, said "Timed out": a limit
stopped the run there; approved 7c, never the failure red) · `stopped` (a minus in a circle in the neutral tone, said
"Stopped": the person cancelled the run there; what they asked for is never the failure red, oaf-ui#168)) · `inline` (one
wrapping row, inside a run card) · any `ol` prop (give it an `aria-label`). Each item's state is also said in words to
assistive technology. The caller picks the milestones: internal events ("sealed box", "engine") never appear. It is
not a live region; the card or page holding it announces changes.

### Markdown

An agent's answer as markdown, the same on the run page and in Chat's run card (the mockups' `.oaf-markdown`;
oaf-ui#116, #122): headings, paragraphs, lists, tables, quotes, code blocks, code spans, bold, italic, strikethrough,
rules, links and bare `http(s)` addresses.

```tsx
<h2>{t("runs.run.answer")}</h2>
<Markdown source={answer} />                 {/* run page: the answer's # is an h3 */}

<h3>{t("runs.live.answer")}</h3>
<Markdown source={answer} headingFrom={4} />  {/* Chat's run card: under the card's h3 */}
```

Props: `source` · `headingFrom?` (`2 | 3 | 4`, default 3: the level of the source's `#`; the levels above belong to the
page) · `testId?`. Import it from `src/ds/patterns/Markdown` (or the patterns index), never `MarkdownBody`.

- **Safe by construction.** Every piece is a React text node: no `innerHTML`, raw HTML stays its characters, and a link
  is a link only when it is an absolute `http:`/`https:` address, opened in a new tab with `rel="noopener noreferrer"`
  (`javascript:`, `data:` and relative links read as their words).
- **Lazy.** The renderer (`MarkdownBody.tsx`) is its own chunk, so the first load carries only the wrapper. Until it is
  in, the source shows as plain text, line breaks kept, in the same box (`data-markdown="loading"`, then `"ready"`), so
  the answer never jumps from empty to full. A screen that knows an answer is coming calls `preloadMarkdown()` early
  (Chat's run card does it when it mounts).
- **Look**, from token utilities only: reading width (`max-w-prose`), UI text size with relaxed lines, `stack-md`
  between blocks, headings semibold (title size for `#`/`##`, body below), code spans on `bg-subtle` with a border,
  code blocks inset (`bg-inset`, `p-inset-md`) and scrolling sideways, tables and long words never widening the page.
- A subset on purpose: no HTML blocks, footnotes, images or reference links; what it does not know stays readable as
  text. In the ds gallery under "Markdown".

## Accessibility contract (WCAG 2.2 AA)

- **Focus.** Opening the panel moves focus to the selected tab (or `initialFocus`); closing it (×, Esc) moves focus to
  `returnFocus` (the diagram node that opened it), else its ribbon, and only if focus was inside the panel. The sheet:
  expanding focuses its content, folding (×, Esc) focuses the expand button. The overlay drawer: see above.
- **Esc** closes the panel / folds the sheet only when focus is inside, no inner layer handled it (Radix menus,
  selects and popovers call `preventDefault`), and not from a text field; a field may opt in with `data-esc-closes`
  (the field a node opened). Each close button says `aria-keyshortcuts="Escape"`.
- **Names and state.** Panel and sheet are named regions; the drawer is a named dialog or landmark; ribbons have
  `aria-expanded` + `aria-controls`; the wide toggle is `aria-pressed` with a fixed name; the sheet's expand button has
  `aria-expanded`. Closed, the panel's h1 stays in the accessibility tree (visually hidden), so the page keeps its
  heading; everything else in it is `inert`.
- **Targets** 44 px at every pointer (TOKENS.md "Sizes"): compact controls keep their drawn size and get `hit-target`,
  rows that stack are drawn `min-h-target`. Focus is the global `:focus-visible` ring; nothing removes it.
- **Motion** (decision 17): the panel enters from the right moving left and leaves moving right; its ribbon travels with
  it (leaves moving left as the panel arrives, comes back moving right after half the exit). The drawer enters from
  the left; the Menu ribbon mirrors it. The sheet rises from and falls to its peek. `duration-enter` / `duration-exit`,
  `ease-out` / `ease-in`, only `translate` and `opacity`. Under `prefers-reduced-motion` nothing moves.

## Don't

- Nest a `RightPanel` in another container, render two, or make it modal.
- Disable a tab instead of leaving it out; put the primary action anywhere but the `PanelHeader`.
- Write literal strings in these components or pass untranslated labels.
- Move a ribbon off its `--oaf-shell-ribbon-top` line, hide its word (except the 960–1279 icon-only rule, which keeps
  it as the name), or show a flag by colour alone.
- Put the right panel or the ribbons in a host that is not `relative` and as tall as the view (the × and the ribbon
  would no longer line up), or anything under a ribbon (keep `--oaf-shell-ribbon-room` / `--oaf-canvas-ribbon-room`
  clear).
- Animate width or height, or add motion that ignores reduced motion.
- Put the material on anything in the content layer (a page surface, a card, the open panel), stack one material on
  another, or draw `fg-subtle` text on it.
