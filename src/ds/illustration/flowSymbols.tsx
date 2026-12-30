// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The symbols of a flow's input and output (and the ones `flow.tsx` falls back to), 24 by 24 strokes in `currentColor`:
 * 9 inputs, 7 processes, 7 outputs (the slugs of `patterns/flowTrioSlugs.ts`), "unclassified", "under construction"
 * and the reply bubble of an agent template that answers in the chat. Drawn by `Illustration` in LED (a card's flow
 * drawing); they live here only, so a new slug needs its symbol here and its words in `i18n/lazy/flowTrio.json`.
 */
import type { ReactNode } from "react";
import { UNCLASSIFIED, type Stage, type Trio } from "../patterns/flowTrioSlugs";

type Drawn<S extends Stage> = Record<Exclude<Trio[S], typeof UNCLASSIFIED>, ReactNode>;

/** The strokes of every symbol, by stage and slug; the type fails the build when a slug has none. */
export const SYMBOLS: { [S in Stage]: Drawn<S> } = {
  input: {
    manual: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m10 8 6 4-6 4z" />
      </>
    ),
    schedule: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 8v4l3 2" />
      </>
    ),
    api: <path d="M9 4C7 4 6 5 6 7v2c0 1-1 2-2 3 1 1 2 2 2 3v2c0 2 1 3 3 3M15 4c2 0 3 1 3 3v2c0 1 1 2 2 3-1 1-2 2-2 3v2c0 2-1 3-3 3" />,
    email: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    feed: (
      <>
        <circle cx="5.5" cy="18.5" r="1.5" />
        <path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" />
      </>
    ),
    event: <path d="M13 3 5 14h6l-1 7 8-11h-6z" />,
    form: (
      <>
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M8 8h8M8 12h8M8 16h4" />
      </>
    ),
    chat: <path d="M4 5h16v11H9l-5 4z" />,
    file: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M12 18v-6M9 14l3-3 3 3" />,
  },
  process: {
    approval: (
      <>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M15 11l2 2 4-4" />
      </>
    ),
    agent: <path d="M11 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7zM19 15v5M16.5 17.5h5" />,
    tool: <path d="M15 4a4.5 4.5 0 0 0-5.2 5.8L4 15.6 8.4 20l5.8-5.8A4.5 4.5 0 0 0 20 9l-3 3-3.5-1.5L12 7z" />,
    decision: (
      <>
        <circle cx="6" cy="5" r="2" />
        <circle cx="6" cy="19" r="2" />
        <circle cx="18" cy="8" r="2" />
        <path d="M6 7v10M18 10c0 4-4 5-11 7.5" />
      </>
    ),
    loop: <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 12a8 8 0 0 1-14 5.3L4 15M20 4v5h-5M4 20v-5h5" />,
    wait: <path d="M7 3h10M7 21h10M8 3v3l4 6-4 6v3M16 3v3l-4 6 4 6v3" />,
    transform: <path d="M4 5h16l-6 7v6l-4 2v-8z" />,
  },
  output: {
    notify: <path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />,
    document: <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6" />,
    api: <path d="M4 12h11M11 8l4 4-4 4M19 5v14" />,
    record: (
      <>
        <ellipse cx="11" cy="6" rx="6" ry="2.5" />
        <path d="M5 6v11c0 1.4 2.7 2.5 6 2.5M17 6v5M19 15v6M16 18h6" />
      </>
    ),
    external: <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />,
    handoff: (
      <>
        <circle cx="5" cy="12" r="2" />
        <circle cx="19" cy="12" r="2" />
        <path d="M7 12h9M13 9l3 3-3 3" />
      </>
    ),
    report: <path d="M4 4v16h16M8 16v-4M12 16V8M16 16v-6" />,
  },
};

const UNCLASSIFIED_STROKES = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01" />
  </>
);

/** Under construction: a ring still being drawn (dashed) with a pencil in it. */
const INCOMPLETE_STROKES = (
  <>
    <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
    <path d="m8.5 15.5.8-2.8 5-5a1.4 1.4 0 0 1 2 2l-5 5z" />
  </>
);

/** An answer in the conversation: a reply bubble with two lines of text (an agent template that answers in the chat). */
export const ANSWER_STROKES = (
  <>
    <path d="M4 5h16v11h-5l-5 4v-4H4z" />
    <path d="M8 9h8M8 12.5h5" />
  </>
);

/** A slot's strokes: its slug's symbol, else "unclassified" (or "under construction" in an incomplete draft). */
export function symbolStrokes(stage: Stage, slug: string, incomplete = false): ReactNode {
  if (slug === UNCLASSIFIED) return incomplete ? INCOMPLETE_STROKES : UNCLASSIFIED_STROKES;
  return (SYMBOLS[stage] as Readonly<Record<string, ReactNode>>)[slug] ?? UNCLASSIFIED_STROKES;
}
