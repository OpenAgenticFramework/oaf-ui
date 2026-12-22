// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Flow trio**: a card's header that says, in three symbols, what a workflow takes (INPUT), does (PROCESS) and gives
 * (OUTPUT), with an arrow between each in the direction the data goes. The slugs and their order: `flowTrioSlugs.ts`.
 *
 * - **Symbols** come from this file's own sprite (`FlowSprite`, drawn once per page), not from lucide: 9 inputs,
 *   7 processes, 7 outputs, "unclassified", "under construction" and the arrow, all 24 by 24 strokes in
 *   `currentColor`.
 * - **Incomplete draft** (`incomplete`, see `isIncompleteDraft`): a draft whose trio has an unclassified slot draws
 *   each such slot "under construction" (a dashed ring with a pencil, word "Under construction") instead of the
 *   generic "unclassified" symbol, and its name starts with "Incomplete draft.". The other slots, the arrows and the
 *   motion are the same as any header.
 * - **Words.** The whole header is one image named in a sentence ("Input: Schedule. Process: Human approval.
 *   Output: Notice."); each symbol also has its word under it, so nobody has to guess what a symbol means.
 * - **Motion** (`flowTrio.css`): still at rest. While its card is hovered or holds the focus (the card carries
 *   `FLOW_HOST`), each symbol lifts in turn and a dot travels each arrow, input to output: transform and opacity only.
 *   Under reduced motion nothing moves; the arrows are always drawn, so the direction is never lost.
 *
 * Its words load with it (`i18n/lazy/flowTrio.json`), so it costs nothing to a page that does not draw it.
 */
import { useRef, useState, type PointerEvent, type MouseEvent, type ReactNode } from "react";
import { Tooltip } from "../components/tooltip";
import { cn } from "../cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/flowTrio.json";
import { ARROW_ID, INCOMPLETE_ID, STAGES, symbolId, UNCLASSIFIED, wordKey, type Stage, type Trio } from "./flowTrioSlugs";
import "./flowTrio.css";

addCatalogue(words);

type Drawn<S extends Stage> = Record<Exclude<Trio[S], typeof UNCLASSIFIED>, ReactNode>;

/** The strokes of every symbol, by stage and slug; the type fails the build when a slug has none. */
const SYMBOLS: { [S in Stage]: Drawn<S> } = {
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

const ARROW_STROKES = <path d="M3 12h17M15 7l5 5-5 5" />;

/** The sprite: every symbol once, hidden. Draw it once on a page that shows a `FlowTrio`. */
export function FlowSprite() {
  return (
    <svg aria-hidden="true" focusable="false" className="oaf-flow-sprite">
      {STAGES.flatMap((stage) =>
        Object.entries(SYMBOLS[stage]).map(([slug, strokes]) => (
          <symbol key={symbolId(stage, slug)} id={symbolId(stage, slug)} viewBox="0 0 24 24">
            {strokes as ReactNode}
          </symbol>
        )),
      )}
      <symbol id={symbolId("input", UNCLASSIFIED)} viewBox="0 0 24 24">
        {UNCLASSIFIED_STROKES}
      </symbol>
      <symbol id={INCOMPLETE_ID} viewBox="0 0 24 24">
        {INCOMPLETE_STROKES}
      </symbol>
      <symbol id={ARROW_ID} viewBox="0 0 24 24">
        {ARROW_STROKES}
      </symbol>
    </svg>
  );
}

function SpriteUse({ id, className }: { id: string; className: string }) {
  return (
    <svg aria-hidden="true" focusable="false" className={className}>
      <use href={`#${id}`} />
    </svg>
  );
}

/**
 * The header itself. Its card adds `FLOW_HOST` to its own classes so it moves on hover or focus.
 *
 * `note` qualifies the process symbol (a template that may skip its approval step: "Can ask for approval"). It is
 * said in the header's name, the process word is dotted under, and the header becomes a stop of the keyboard with
 * the note as its tooltip, so a pointer, the keyboard and a tap all reach it (a tap opens it and a second tap, or one
 * elsewhere, closes it: the tooltip itself ignores touch).
 *
 * `incomplete` marks an incomplete draft (`isIncompleteDraft`): its unclassified slots are drawn under construction.
 */
export function FlowTrio({ trio, note, incomplete = false, className }: { trio: Trio; note?: string; incomplete?: boolean; className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  // Whether the press that ends in this click was a touch, and whether the note was open when it began.
  const tap = useRef({ touch: false, wasOpen: false });
  const onPointerDown = (event: PointerEvent) => {
    tap.current = { touch: event.pointerType === "touch", wasOpen: open };
  };
  const onClick = (event: MouseEvent) => {
    if (!tap.current.touch) return;
    event.preventDefault(); // keeps the tooltip's own click handler from closing it again
    setOpen(!tap.current.wasOpen);
  };
  const building = (stage: Stage) => incomplete && trio[stage] === UNCLASSIFIED;
  const word = (stage: Stage) => t(building(stage) ? "flowTrio.incomplete" : wordKey(stage, trio[stage]));
  const step = (stage: Stage) => (
    <span className="oaf-flow-step" data-flow-step={stage} data-flow-incomplete={building(stage) || undefined}>
      <SpriteUse id={building(stage) ? INCOMPLETE_ID : symbolId(stage, trio[stage])} className="oaf-flow-symbol" />
      <span data-flow-word className={cn("text-caption text-fg", note && stage === "process" && "underline decoration-dotted underline-offset-2")}>
        {word(stage)}
      </span>
    </span>
  );
  const link = (
    <span className="oaf-flow-link text-fg-muted">
      <SpriteUse id={ARROW_ID} className="oaf-flow-arrow" />
      <span className="oaf-flow-pulse" />
    </span>
  );
  const sentence = t("flowTrio.label", { input: word("input"), process: word("process"), output: word("output") });
  const label = incomplete ? t("flowTrio.incomplete_label", { trio: sentence }) : sentence;
  const header = (
    <div
      role="img"
      aria-label={note ? `${label} ${note}.` : label}
      data-flow-state={incomplete ? "incomplete" : undefined}
      tabIndex={note ? 0 : undefined}
      onPointerDown={note ? onPointerDown : undefined}
      onClick={note ? onClick : undefined}
      className={cn("oaf-flow-trio bg-subtle text-fg", note && "cursor-help", className)}
    >
      {step("input")}
      {link}
      {step("process")}
      {link}
      {step("output")}
    </div>
  );
  return note ? (
    <Tooltip content={note} open={open} onOpenChange={setOpen}>
      {header}
    </Tooltip>
  ) : (
    header
  );
}
