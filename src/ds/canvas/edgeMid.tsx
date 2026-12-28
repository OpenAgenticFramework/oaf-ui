// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The mid-edge chevron** (LAYOUT.md "Diagram edges"; approved decision 5): under
 * `prefers-reduced-motion` no edge ever moves, its dashes stay, and an open chevron at the middle of the
 * edge points from the source to the target, with the arrowhead at its end: it stands in for the flow a
 * pointer or a live run would add. Nothing is drawn otherwise (at rest the arrowhead is the direction, and
 * the flow joins it on hover, focus and a live run), and the CSS hides it too (`.oaf-edge-mid`, canvas.css).
 *
 * Any path works, whatever drew it (a bezier, a lane with corners): the chevron measures the drawn path
 * (`getPointAtLength`) at half its length and turns to the path's direction there. It reads either the
 * path `d` it is given, or, without one, the React Flow edge path in the same edge group
 * (`.react-flow__edge-path`), watching it for a new `d`, so a caller's edge component needs no change.
 *
 * Shared with the agent diagram (m06 `AgentDiagram`): pass the line's `d` and its class
 * (`oaf-ad__mid`) and data attributes, and the diagram's CSS colours it.
 */
import { useLayoutEffect, useRef, useState, type SVGAttributes } from "react";
import { useReducedMotion } from "../theme";

/** The open chevron "›", pointing along +x, centred on the origin (the stroke reaches 1 px past it). */
export const MID_CHEVRON_D = "M-3,-4 L1,0 L-3,4";

export interface MidPlace {
  x: number;
  y: number;
  /** Degrees, clockwise from +x: the path's direction at its middle. */
  angle: number;
}

/** Where the middle of `path` is and which way it runs there; `null` where the engine cannot measure (no layout). */
export function midPlace(path: SVGGeometryElement): MidPlace | null {
  if (typeof path.getTotalLength !== "function" || typeof path.getPointAtLength !== "function") return null;
  let length: number;
  try {
    length = path.getTotalLength();
  } catch {
    return null;
  }
  if (!Number.isFinite(length) || length <= 0) return null;
  const half = length / 2;
  const step = Math.min(1, half);
  const at = path.getPointAtLength(half);
  const before = path.getPointAtLength(half - step);
  const after = path.getPointAtLength(half + step);
  const angle = (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI;
  return { x: at.x, y: at.y, angle: Number.isFinite(angle) ? angle : 0 };
}

/** The transform that puts the chevron at `place`. */
export function midTransform(place: MidPlace): string {
  const r = (n: number) => Math.round(n * 100) / 100;
  return `translate(${r(place.x)} ${r(place.y)}) rotate(${r(place.angle)})`;
}

export type EdgeMidChevronProps = {
  /** The edge's path. Left out, the chevron follows the React Flow edge path drawn next to it. */
  d?: string;
  className?: string;
} & Omit<SVGAttributes<SVGPathElement>, "d" | "className" | "transform">;

/**
 * The chevron of one edge, drawn only under reduced motion. Decorative (`aria-hidden`): the edge's own
 * label says what it joins.
 */
export function EdgeMidChevron({ d, className = "oaf-edge-mid", ...rest }: EdgeMidChevronProps) {
  const reduced = useReducedMotion();
  if (!reduced) return null;
  return <Placed d={d} className={className} {...rest} />;
}

function Placed({ d, className, ...rest }: EdgeMidChevronProps) {
  const chevron = useRef<SVGPathElement>(null);
  const measure = useRef<SVGPathElement>(null);
  const [place, setPlace] = useState<MidPlace | null>(null);

  useLayoutEffect(() => {
    const own = chevron.current;
    if (!own) return;
    const target: SVGGeometryElement | null = d !== undefined ? measure.current : (own.parentElement?.querySelector<SVGPathElement>(".react-flow__edge-path") ?? null);
    if (!target) return;
    const update = () => {
      const next = midPlace(target);
      setPlace((old) => (old && next && old.x === next.x && old.y === next.y && old.angle === next.angle ? old : next));
    };
    update();
    if (d !== undefined || typeof MutationObserver === "undefined") return;
    // A caller's edge redraws its path on its own (its nodes moved): follow its `d`.
    const watch = new MutationObserver(update);
    watch.observe(target, { attributes: true, attributeFilter: ["d"] });
    return () => watch.disconnect();
  }, [d]);

  return (
    <>
      {d !== undefined && <path ref={measure} d={d} fill="none" stroke="none" aria-hidden data-edge-mid-measure="" />}
      <path
        ref={chevron}
        aria-hidden
        d={MID_CHEVRON_D}
        className={className}
        data-testid="edge-mid"
        transform={place ? midTransform(place) : undefined}
        visibility={place ? undefined : "hidden"}
        {...rest}
      />
    </>
  );
}
