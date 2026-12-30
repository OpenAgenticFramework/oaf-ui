// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useId } from "react";
import { cn } from "../cn";
import { DRAWINGS, drawnSizeOf, viewOf, type Drawing, type IllustrationName } from "./drawings";
import { flowShapes, type Flow } from "./flow";
import "./illustration.css";

/**
 * **Illustration** (TOKENS.md "Illustrations"): one of our own line drawings, named, on its own solid panel.
 * LED style: rows of small round dots over a faint solid trace, solid node dots, one tint per drawing. In dark
 * mode a soft glow in the tint; in light mode a soft tint wash instead. With increased contrast and forced colours
 * it is solid lines in full ink, no dots, no glow and no wash; with reduced transparency, no glow and no wash.
 * It draws in once, left to right (the data-flow direction), over `duration-illustrate`; never under reduced
 * motion, and it never loops.
 *
 * **Always decoration.** The whole panel is `aria-hidden`; it is never a control, a link or a state, and the
 * words next to it carry the meaning (a status stays on the status tokens, in words).
 *
 * `draw={false}` skips the draw-in (a drawing that is redrawn in place, or a list of cards that would all move).
 * `hideOnPhone` leaves it out under 600 px, where it would push the task below the fold.
 *
 * `flow` draws a card's flow instead of a named drawing (`flow.tsx`): laid out from the card's data, in the `strip`
 * size, its tint the flow's. It is still at rest (pass `draw={false}`); while its card (`oaf-flow-host`) is hovered or
 * holds the focus, a light runs through it from input to output and starts again, transform only, never under reduced
 * motion.
 *
 * Sizes are in pixels, not rem: the panel holds a picture of a fixed size, so larger text grows the words around it,
 * never an empty panel. A panel drawing is drawn at 1x and a band or a strip at 1.25x, so the dots fall on whole pixels.
 */
export function Illustration({
  name,
  flow,
  draw = true,
  hideOnPhone = false,
  className,
}: ({ name: IllustrationName; flow?: never } | { flow: Flow; name?: never }) & { draw?: boolean; hideOnPhone?: boolean; className?: string }) {
  // useId may hold characters a `url(#…)` reference does not take (colons, guillemets): letters, digits, _ and - only.
  const id = `oaf-ill-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const drawing: Drawing = flow ? { tint: flow.tint, size: "strip", shapes: (grid) => flowShapes(flow, grid) } : DRAWINGS[name];
  const [width, height] = viewOf(drawing.size);
  const [drawnWidth, drawnHeight] = drawnSizeOf(drawing.size);
  const grid = `${id}-grid`;
  const shapes = `${id}-shapes`;
  const reveal = `${id}-reveal`;
  const sweep = `${id}-sweep`;
  return (
    <span
      aria-hidden="true"
      className={cn("oaf-illustration", hideOnPhone && "oaf-illustration--wide-only", className)}
      data-illustration={flow ? "flow" : name}
      data-tint={drawing.tint}
      data-size={drawing.size}
    >
      <svg
        className="oaf-illustration__svg"
        width={drawnWidth}
        height={drawnHeight}
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <pattern id={grid} width={3.2} height={3.2} patternUnits="userSpaceOnUse">
            <circle className="oaf-illustration__grid" cx={1.6} cy={1.6} r={0.45} />
          </pattern>
          <g id={shapes}>{drawing.shapes(`url(#${grid})`)}</g>
          {draw && (
            <mask id={reveal} maskUnits="userSpaceOnUse" x={-8} y={-8} width={width + 16} height={height + 16}>
              <rect className="oaf-illustration__reveal" x={-8} y={-8} width={width + 16} height={height + 16} />
            </mask>
          )}
        </defs>
        <g mask={draw ? `url(#${reveal})` : undefined} data-draw={draw ? "" : undefined}>
          <use href={`#${shapes}`} className="oaf-illustration__trace" />
          <use href={`#${shapes}`} className="oaf-illustration__dots" />
        </g>
        {flow && (
          <>
            {/* The light that runs through a card's flow while the card is hovered or focused (illustration.css). */}
            <mask id={sweep} maskUnits="userSpaceOnUse" x={-8} y={-8} width={width + 16} height={height + 16}>
              <rect className="oaf-illustration__sweep-band" x={-30} y={-8} width={24} height={height + 16} />
            </mask>
            <use href={`#${shapes}`} className="oaf-illustration__sweep" mask={`url(#${sweep})`} />
          </>
        )}
      </svg>
    </span>
  );
}
