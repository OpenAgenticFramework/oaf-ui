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
 *   each such slot "under construction" (a dashed ring with a pencil, named "Under construction") instead of the
 *   generic "unclassified" symbol, and its name starts with "Incomplete draft.". The other slots, the arrows and the
 *   motion are the same as any header.
 * - **Symbols only** (user, 2026-12-28): no word under a symbol, so every header is the same height whatever the
 *   language or the words, and cards line up within a card and across a grid row. The whole header is one image
 *   named in one sentence ("Manual start, then Agent, then Document."), one stop for a screen reader. Each step's
 *   name shows as a tooltip while the pointer rests on its symbol, and the whole sentence while its card holds the
 *   keyboard focus (the card's own link or button: the header adds no stop of its own, except for a
 *   `note` where the card has no control of its own). Arrows are hidden from assistive technology.
 * - **Motion** (`flowTrio.css`): still at rest. While its card is hovered or holds the focus (the card carries
 *   `FLOW_HOST`), each symbol lifts in turn and a dot travels each arrow, input to output: transform and opacity only.
 *   Under reduced motion nothing moves; the arrows are always drawn, so the direction is never lost.
 *
 * Its words load with it (`i18n/lazy/flowTrio.json`), so it costs nothing to a page that does not draw it.
 */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { Tooltip } from "../components/tooltip";
import { cn } from "../cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/flowTrio.json";
import { ARROW_ID, FLOW_HOST, INCOMPLETE_ID, STAGES, symbolId, UNCLASSIFIED, wordKey, type Stage, type Trio } from "./flowTrioSlugs";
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
 * **The strip's space, empty** (user, 2026-12-29): what a card with no strip shows at the top while other cards on the
 * same page show one, so every title in a grid row starts at the same height. Nothing in sight (no box, no line) and
 * nothing for assistive technology: an empty `aria-hidden` block of `--oaf-flow-trio-height`.
 */
export function FlowTrioSpace() {
  return <div aria-hidden="true" data-flow-space="" className="oaf-flow-space" />;
}

/** How long the pointer rests on a symbol before its name shows (a tooltip, not a flicker across a grid). */
export const NAME_DELAY_MS = 400;

/**
 * Which step the pointer is over and whether its card holds the keyboard focus. Read from the card (`FLOW_HOST`), not
 * from the symbols: on a workflow card the card's stretched link lies over the header, so the symbols never get the
 * pointer themselves, and a click anywhere still opens the card.
 */
function useCardAttention(header: RefObject<HTMLDivElement | null>) {
  const [hovered, setHovered] = useState<Stage | null>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const own = header.current;
    if (!own) return;
    const host = (own.closest(`.${FLOW_HOST}`) as HTMLElement | null) ?? own;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let shown: Stage | null = null;
    // Escape hid the name under the pointer: none shows again until the pointer leaves the strip (WCAG 1.4.13).
    let dismissed = false;
    const show = (stage: Stage | null) => {
      // A cleared timer is no timer: a stale id would let a later Escape mute this card (review 322b P2-1).
      clearTimeout(timer);
      timer = undefined;
      if (stage === shown) return;
      // The first name waits a moment; moving on to the next symbol (across its arrow) switches at once.
      const apply = () => {
        timer = undefined;
        shown = stage;
        setHovered(stage);
      };
      if (stage && !shown) timer = setTimeout(apply, NAME_DELAY_MS);
      else apply();
    };
    const inside = (element: Element, event: globalThis.PointerEvent) => {
      const box = element.getBoundingClientRect();
      return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    };
    const onMove = (event: globalThis.PointerEvent) => {
      if (event.pointerType === "touch") return;
      if (!inside(own, event)) {
        dismissed = false;
        show(null);
        return;
      }
      if (dismissed) return;
      const over = [...own.querySelectorAll<HTMLElement>("[data-flow-step]")].find((step) => inside(step, event));
      // Over an arrow, between two symbols: the name shown (or on its way) stays until the next symbol.
      if (over) show(over.dataset.flowStep as Stage);
    };
    const onLeave = () => {
      dismissed = false;
      show(null);
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Element;
      let visible = true;
      try {
        visible = target.matches(":focus-visible");
      } catch {
        // A browser without :focus-visible: any focus counts.
      }
      setFocused(visible);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (!host.contains(event.relatedTarget as Node | null)) setFocused(false);
    };
    // Escape, wherever the focus is: hides the name under the pointer (and the one on its way) and the sentence.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (shown || timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
        dismissed = true;
        shown = null;
        setHovered(null);
      }
      setFocused(false);
    };
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerleave", onLeave);
    host.addEventListener("focusin", onFocusIn);
    host.addEventListener("focusout", onFocusOut);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(timer);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("focusin", onFocusIn);
      host.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("keydown", onKey);
    };
  }, [header]);
  return { hovered, focused };
}

/**
 * The header itself. Its card adds `FLOW_HOST` to its own classes so it moves, and names its steps, on hover or focus.
 *
 * `note` qualifies the process symbol (a template that may skip its approval step: "Can ask for approval"). It is
 * said in the header's name and in its tooltips, and the header becomes a stop of the keyboard with the note in its
 * tooltip, so a pointer, the keyboard and a tap all reach it. `stop={false}` keeps it out of the keyboard order for a
 * card whose own link or button is its only stop (a template card): that focus shows the whole sentence, note and all.
 *
 * A tap on the header (where nothing lies over it: a template card for somebody who may not use it) opens the whole
 * sentence, and a second tap, or one elsewhere, closes it: the tooltip itself ignores touch. On a card whose link or
 * button is stretched over it (a workflow card, a template card) a tap opens the card.
 *
 * `incomplete` marks an incomplete draft (`isIncompleteDraft`): its unclassified slots are drawn under construction.
 */
export function FlowTrio({
  trio,
  note,
  incomplete = false,
  stop = true,
  className,
}: {
  trio: Trio;
  note?: string;
  incomplete?: boolean;
  stop?: boolean;
  className?: string;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const { hovered, focused } = useCardAttention(ref);
  // The tooltip says what the name already says, so the header has no description and a screen reader reads it once.
  // Radix's trigger adds `aria-describedby` while it is open (and joins any value given to it): take it off after
  // every render.
  useLayoutEffect(() => {
    ref.current?.removeAttribute("aria-describedby");
  });
  const [tapped, setTapped] = useState(false);
  // Whether the press that ends in this click was a touch, and whether the sentence was open when it began.
  const tap = useRef({ touch: false, wasOpen: false });
  const onPointerDown = (event: PointerEvent) => {
    tap.current = { touch: event.pointerType === "touch", wasOpen: tapped };
  };
  const onClick = (event: MouseEvent) => {
    if (!tap.current.touch) return;
    event.preventDefault(); // keeps the tooltip's own click handler from closing it again
    setTapped(!tap.current.wasOpen);
  };
  const building = (stage: Stage) => incomplete && trio[stage] === UNCLASSIFIED;
  const word = (stage: Stage) => t(building(stage) ? "flowTrio.incomplete" : wordKey(stage, trio[stage]));
  const sentence = t("flowTrio.label", { input: word("input"), process: word("process"), output: word("output") });
  const named = incomplete ? t("flowTrio.incomplete_label", { trio: sentence }) : sentence;
  const label = note ? `${named} ${note}.` : named;
  // One tooltip at a time: the step under the pointer, else the whole sentence for the focus or a tap.
  const whole = !hovered && (focused || tapped);
  const step = (stage: Stage) => (
    <Tooltip
      content={note && stage === "process" ? `${word(stage)}. ${note}.` : word(stage)}
      open={hovered === stage}
      onOpenChange={() => undefined}
      side="top"
    >
      <span className="oaf-flow-step" data-flow-step={stage} data-flow-incomplete={building(stage) || undefined}>
        <SpriteUse id={building(stage) ? INCOMPLETE_ID : symbolId(stage, trio[stage])} className="oaf-flow-symbol" />
      </span>
    </Tooltip>
  );
  const link = (
    <span aria-hidden="true" className="oaf-flow-link text-fg-muted">
      <SpriteUse id={ARROW_ID} className="oaf-flow-arrow" />
      <span className="oaf-flow-pulse" />
    </span>
  );
  return (
    <Tooltip
      content={label}
      open={whole}
      onOpenChange={(open) => {
        // It opens only for the card's focus or a tap, never by itself; a close (a tap elsewhere, another tooltip)
        // ends the tap only: the focus's sentence follows the focus and Escape.
        if (!open) setTapped(false);
      }}
      side="top"
    >
      <div
        ref={ref}
        role="img"
        aria-label={label}
        data-flow-state={incomplete ? "incomplete" : undefined}
        tabIndex={note && stop ? 0 : undefined}
        onPointerDown={onPointerDown}
        onClick={onClick}
        className={cn("oaf-flow-trio bg-subtle text-fg", note && stop && "cursor-help", className)}
      >
        {step("input")}
        {link}
        {step("process")}
        {link}
        {step("output")}
      </div>
    </Tooltip>
  );
}
