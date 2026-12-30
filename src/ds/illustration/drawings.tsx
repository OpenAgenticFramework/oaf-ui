// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { ReactNode } from "react";

/**
 * The drawings of `Illustration` (TOKENS.md "Illustrations"), drawn for oaf-ui: OAF's own diagram in
 * miniature (steps as rounded boxes and circles, edges with a chevron, left to right in the data-flow
 * direction) and the plain objects a screen talks about (a page, an envelope, a ticket, a tray).
 *
 * Each drawing is its shapes once, in user units of its view box. `Illustration` draws them twice: a faint
 * solid trace and the rows of dots over it. In a drawing:
 * - `className="nd"` with `fill="currentColor" stroke="none"`: a solid node dot (filled, never dotted). The fill and
 *   stroke are attributes, not CSS: a stylesheet rule does not reach the copies inside `<use>`, so without them the
 *   dot would take the `use` element's `fill: none` and dotted stroke and show as a ring of dots;
 * - `fill={grid}` (with `className="gr"`): the faint dot grid inside a shape, at most one or two per drawing.
 *
 * The tint is the drawing's, not the caller's: white-grey (`line`) for workflow examples, no match and
 * every other empty state; electric blue (`blue`, the accent: rule 5's one exception) for agent examples,
 * the agents empty state and onboarding; teal (`teal`) only on the Needs you screen.
 */
export type IllustrationTint = "line" | "blue" | "teal";

/**
 * `panel`: an empty state, onboarding or the blocked page (view box 152 by 80, drawn at 1x). `band`: a Home example
 * card (view box 120 by 56, drawn at 1.25x, 150 by 70; on a phone a 72 by 34 thumbnail, illustration.css). `strip`: a
 * card's flow drawing (`flow.tsx`; view box 200 by 48, drawn at 1.25x, 250 by 60; on a phone at 1x, 200 by 48).
 */
export type IllustrationSize = "panel" | "band" | "strip";

export interface Drawing {
  tint: IllustrationTint;
  size: IllustrationSize;
  /** The shapes; `grid` is the `url(#…)` of the drawing's own dot-grid pattern. */
  shapes(grid: string): ReactNode;
}

const VIEW: Record<IllustrationSize, readonly [width: number, height: number]> = { panel: [152, 80], band: [120, 56], strip: [200, 48] };

/** How large each size is drawn: whole pixels for the panel, the approved mockups' 1.25x for the band and the strip. */
const SCALE: Record<IllustrationSize, number> = { panel: 1, band: 1.25, strip: 1.25 };

export function viewOf(size: IllustrationSize): readonly [number, number] {
  return VIEW[size];
}

/** The drawn width and height in CSS pixels: the view box times the size's scale. */
export function drawnSizeOf(size: IllustrationSize): readonly [number, number] {
  const [width, height] = VIEW[size];
  return [width * SCALE[size], height * SCALE[size]];
}

/** An edge from (x1, y) to (x2, y): its start dot and, unless `open`, the chevron at its end. */
function edge(x1: number, x2: number, y: number, open = false): ReactNode {
  return (
    <>
      <path d={`M${x1} ${y}H${x2}`} />
      {!open && <path d={`M${x2 - 3} ${y - 3}l3 3-3 3`} />}
      <circle className="nd" fill="currentColor" stroke="none" cx={x1} cy={y} r={1.3} />
    </>
  );
}

export const DRAWINGS = {
  /** Needs you, empty: a run's steps lead to the tray where a request would land. */
  needsYou: {
    tint: "teal",
    size: "panel",
    shapes: (grid) => (
      <>
        <circle cx={16} cy={40} r={7} />
        {edge(26, 42, 40)}
        <rect className="gr" fill={grid} x={46} y={30} width={22} height={20} rx={5} />
        {edge(72, 90, 40)}
        <path d="M98 30h36l6 16v12a3 3 0 0 1-3 3H97a3 3 0 0 1-3-3V46z" />
        <path d="M94 46h12l4 6h18l4-6h8" />
        <circle className="nd" fill="currentColor" stroke="none" cx={118} cy={20} r={2.4} />
      </>
    ),
  },
  /** Runs, empty: a start, one step, and the history list a run would fill. */
  runs: {
    tint: "line",
    size: "panel",
    shapes: (grid) => (
      <>
        <circle cx={16} cy={40} r={7} />
        <circle className="nd" fill="currentColor" stroke="none" cx={16} cy={40} r={2.4} />
        {edge(26, 40, 40)}
        <rect className="gr" fill={grid} x={44} y={30} width={22} height={20} rx={5} />
        {edge(70, 84, 40)}
        <rect x={88} y={16} width={56} height={48} rx={4} />
        <circle cx={96} cy={28} r={2.5} />
        <path d="M103 28h32" />
        <circle cx={96} cy={40} r={2.5} />
        <path d="M103 40h26" />
        <circle cx={96} cy={52} r={2.5} />
        <path d="M103 52h30" />
      </>
    ),
  },
  /** Agents, empty: a message goes in, one agent with its tools works on it, a page comes out. */
  agents: {
    tint: "blue",
    size: "panel",
    shapes: (grid) => (
      <>
        <path d="M8 26h24a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H18l-5 5v-5H8a3 3 0 0 1-3-3V29a3 3 0 0 1 3-3z" />
        <path d="M10 33h18M10 39h12" />
        {edge(40, 52, 38)}
        <rect className="gr" fill={grid} x={56} y={22} width={36} height={32} rx={8} />
        <circle className="nd" fill="currentColor" stroke="none" cx={74} cy={38} r={2.6} />
        <circle cx={74} cy={9} r={4} />
        <path d="M74 13v9" />
        <circle cx={74} cy={67} r={4} />
        <path d="M74 54v9" />
        {edge(96, 108, 38)}
        <rect x={112} y={20} width={28} height={36} rx={3} />
        <path d="M117 29h18M117 35h18M117 41h12" />
      </>
    ),
  },
  /** Workflows, empty: a start, a step, a choice, two branches that meet again, an end. */
  workflows: {
    tint: "line",
    size: "panel",
    shapes: (grid) => (
      <>
        <circle cx={12} cy={40} r={6} />
        {edge(20, 30, 40)}
        <rect x={34} y={31} width={20} height={18} rx={5} />
        <path d="M54 40h10" />
        <path d="M74 30l10 10-10 10-10-10z" />
        <circle className="nd" fill="currentColor" stroke="none" cx={74} cy={40} r={1.8} />
        <path d="M84 40l8-16h8M84 40l8 16h8" />
        <path d="M97 21l3 3-3 3M97 53l3 3-3 3" />
        <rect className="gr" fill={grid} x={104} y={15} width={20} height={18} rx={5} />
        <rect x={104} y={47} width={20} height={18} rx={5} />
        <path d="M124 24h6l8 16M124 56h6l8-16" />
        <circle cx={143} cy={40} r={5} />
      </>
    ),
  },
  /** Connections, empty: a step, a plug and its socket, the outside service it reaches. */
  connections: {
    tint: "line",
    size: "panel",
    shapes: (grid) => (
      <>
        <rect className="gr" fill={grid} x={8} y={28} width={24} height={24} rx={6} />
        <circle className="nd" fill="currentColor" stroke="none" cx={20} cy={40} r={2.2} />
        {edge(36, 50, 40, true)}
        <rect x={50} y={30} width={14} height={20} rx={3} />
        <path d="M64 36h8M64 44h8" />
        <rect x={76} y={30} width={14} height={20} rx={3} />
        {edge(90, 106, 40)}
        <ellipse className="gr" fill={grid} cx={126} cy={24} rx={16} ry={5} />
        <path d="M110 24v32a16 5 0 0 0 32 0V24" />
        <path d="M110 40a16 5 0 0 0 32 0" />
      </>
    ),
  },
  /** Templates, empty: a stack of ready-made pages, one copied into a new step. */
  templates: {
    tint: "line",
    size: "panel",
    shapes: (grid) => (
      <>
        <path d="M20 18v-3a3 3 0 0 1 3-3h28a3 3 0 0 1 3 3v38a3 3 0 0 1-3 3h-3" />
        <rect className="gr" fill={grid} x={14} y={18} width={34} height={44} rx={3} />
        <circle className="nd" fill="currentColor" stroke="none" cx={21} cy={30} r={1.5} />
        <path d="M23 30h6" />
        <rect x={29} y={26} width={8} height={8} rx={2} />
        <path d="M20 44h22M20 50h16" />
        {edge(54, 70, 40)}
        <rect x={74} y={22} width={36} height={36} rx={6} />
        <circle className="nd" fill="currentColor" stroke="none" cx={92} cy={40} r={2.4} />
        {edge(114, 126, 40)}
        <circle cx={136} cy={40} r={6} />
      </>
    ),
  },
  /** Nothing here yet (any other empty state): an edge comes in to a list with no rows filled. */
  empty: {
    tint: "line",
    size: "panel",
    shapes: (grid) => (
      <>
        <circle cx={16} cy={40} r={7} />
        {edge(26, 44, 40)}
        <rect x={48} y={14} width={92} height={52} rx={5} />
        <rect className="gr" fill={grid} x={56} y={22} width={76} height={10} rx={3} />
        <rect x={56} y={35} width={76} height={10} rx={3} />
        <rect x={56} y={48} width={76} height={10} rx={3} />
      </>
    ),
  },
  /** No match: a list, and a search that found nothing in it. */
  noMatch: {
    tint: "line",
    size: "panel",
    shapes: (grid) => (
      <>
        <rect className="gr" fill={grid} x={22} y={16} width={40} height={48} rx={4} />
        <path d="M30 26h24M30 34h24M30 42h24M30 50h14" />
        <circle cx={96} cy={38} r={16} />
        <path d="M108 50l12 12" />
        <path d="M90 38h12" />
      </>
    ),
  },
  /** A page that cannot be opened: the steps reach a lock, the page beyond it stays shut. */
  blocked: {
    tint: "line",
    size: "panel",
    shapes: (grid) => (
      <>
        <circle cx={16} cy={40} r={7} />
        {edge(26, 44, 40)}
        <rect className="gr" fill={grid} x={48} y={30} width={22} height={20} rx={5} />
        {edge(74, 90, 40, true)}
        <path d="M96 34v-6a8 8 0 0 1 16 0v6" />
        <rect x={92} y={34} width={24} height={20} rx={3} />
        <circle className="nd" fill="currentColor" stroke="none" cx={104} cy={43} r={2} />
        <path d="M104 45v4" />
        <rect x={124} y={24} width={20} height={32} rx={2} />
        <path d="M128 32h12M128 38h8" />
      </>
    ),
  },
  /** A page that is not there: the edge breaks off, the step it led to is empty. */
  notFound: {
    tint: "line",
    size: "panel",
    shapes: (grid) => (
      <>
        <circle cx={16} cy={40} r={7} />
        {edge(26, 40, 40)}
        <rect className="gr" fill={grid} x={44} y={30} width={22} height={20} rx={5} />
        {edge(70, 80, 40, true)}
        <path d="M86 33l-3 14M92 33l-3 14" />
        <path d="M94 40h6" />
        <rect x={104} y={28} width={40} height={24} rx={6} />
        <path d="M118 40h12" />
      </>
    ),
  },
  /** Onboarding: describe the job, the assistant builds the steps, an agent comes out. */
  onboarding: {
    tint: "blue",
    size: "panel",
    shapes: (grid) => (
      <>
        <path className="gr" fill={grid} d="M10 24h30a4 4 0 0 1 4 4v16a4 4 0 0 1-4 4H22l-7 6v-6h-5a4 4 0 0 1-4-4V28a4 4 0 0 1 4-4z" />
        <path d="M13 33h22M13 39h14" />
        {edge(50, 64, 38)}
        <rect x={68} y={24} width={30} height={28} rx={5} />
        <path d="M74 32h8M86 32h6M74 38h18M74 44h10" />
        {edge(102, 114, 38)}
        <rect className="gr" fill={grid} x={118} y={22} width={26} height={32} rx={4} />
        <circle className="nd" fill="currentColor" stroke="none" cx={131} cy={32} r={2.4} />
        <path d="M123 42h16M123 47h10" />
      </>
    ),
  },
  /** Onboarding questions: the assistant asks, the person answers, one question at a time, and a reply being written. */
  onboardingAsk: {
    tint: "blue",
    size: "panel",
    shapes: (grid) => (
      <>
        <path className="gr" fill={grid} d="M10 14h52a4 4 0 0 1 4 4v14a4 4 0 0 1-4 4H24l-7 6v-6h-7a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4z" />
        <path d="M14 22h40M14 28h26" />
        <path d="M70 25h8v25h6" />
        <path d="M81 47l3 3-3 3" />
        <circle className="nd" fill="currentColor" stroke="none" cx={70} cy={25} r={1.3} />
        <path d="M92 40h50a4 4 0 0 1 4 4v12a4 4 0 0 1-4 4h-7v6l-7-6H92a4 4 0 0 1-4-4V44a4 4 0 0 1 4-4z" />
        <path d="M96 47h36M96 53h22" />
        {/* a reply being written: a small bubble with three dots, never a row that could be read as the counter */}
        <path d="M14 54h18a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z" />
        <circle className="nd" fill="currentColor" stroke="none" cx={17} cy={60} r={1.3} />
        <circle className="nd" fill="currentColor" stroke="none" cx={23} cy={60} r={1.3} />
        <circle className="nd" fill="currentColor" stroke="none" cx={29} cy={60} r={1.3} />
      </>
    ),
  },
  /** Home example (agent): read the news, one agent, a short summary out. */
  exampleNews: {
    tint: "blue",
    size: "band",
    shapes: (grid) => (
      <>
        <path d="M10 14v26a2 2 0 0 0 2 2h18" />
        <rect className="gr" fill={grid} x={15} y={8} width={21} height={28} rx={2} />
        <path d="M19 15h13M19 20h13M19 25h9" />
        {edge(40, 54, 22)}
        <rect x={58} y={12} width={20} height={20} rx={5} />
        <circle className="nd" fill="currentColor" stroke="none" cx={68} cy={22} r={2.2} />
        {edge(82, 92, 22)}
        <rect className="gr" fill={grid} x={96} y={12} width={18} height={22} rx={2} />
        <path d="M100 19h10M100 24h7" />
      </>
    ),
  },
  /** Home example (agent): an email in, one agent, a drafted reply out for a person to check. */
  exampleEmail: {
    tint: "blue",
    size: "band",
    shapes: (grid) => (
      <>
        <rect className="gr" fill={grid} x={6} y={12} width={30} height={22} rx={3} />
        <path d="M6 15l15 10 15-10" />
        {edge(40, 52, 23)}
        <rect x={56} y={13} width={20} height={20} rx={5} />
        <circle className="nd" fill="currentColor" stroke="none" cx={66} cy={23} r={2.2} />
        {edge(80, 88, 23)}
        <path
          className="gr"
          fill={grid}
          d="M92 10h20a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H102l-6 5v-5h-4a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3z"
        />
        <path d="M95 17h14M95 23h8" />
        <circle cx={111} cy={41} r={4} />
        <path d="M109.3 41l1.3 1.3 2.4-2.6" />
      </>
    ),
  },
  /** Home example (workflow): a ticket in, a choice, three routes out. */
  exampleTriage: {
    tint: "line",
    size: "band",
    shapes: (grid) => (
      <>
        <path className="gr" fill={grid} d="M6 16h26v6a3 3 0 0 0 0 6v6H6v-6a3 3 0 0 0 0-6z" />
        {edge(36, 48, 25)}
        <path d="M60 13l12 12-12 12-12-12z" />
        <circle className="nd" fill="currentColor" stroke="none" cx={60} cy={25} r={2} />
        <path d="M72 25l14-14M72 25h14M72 25l14 14" />
        <rect x={90} y={6} width={22} height={10} rx={5} />
        <rect className="gr" fill={grid} x={90} y={20} width={22} height={10} rx={5} />
        <rect x={90} y={34} width={22} height={10} rx={5} />
      </>
    ),
  },
  /** Home example (workflow): meeting notes in, one step, a task list out. */
  exampleNotes: {
    tint: "line",
    size: "band",
    shapes: (grid) => (
      <>
        <rect className="gr" fill={grid} x={10} y={6} width={24} height={34} rx={2} />
        <path d="M15 13h14M15 18h14M15 23h14M15 28h8" />
        {edge(38, 50, 23)}
        <rect x={54} y={13} width={20} height={20} rx={5} />
        <circle className="nd" fill="currentColor" stroke="none" cx={64} cy={23} r={2.2} />
        {edge(78, 86, 23)}
        <rect x={90} y={8} width={7} height={7} rx={1.5} />
        <path d="M101 11.5h12" />
        <rect x={90} y={19.5} width={7} height={7} rx={1.5} />
        <path d="M101 23h9" />
        <rect x={90} y={31} width={7} height={7} rx={1.5} />
        <path d="M101 34.5h11" />
      </>
    ),
  },
} satisfies Record<string, Drawing>;

export type IllustrationName = keyof typeof DRAWINGS;

export const ILLUSTRATION_NAMES = Object.keys(DRAWINGS) as IllustrationName[];
