// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The outline of a diagram node, in its role's shape** (canvas design note, section 1).
 *
 * Drawn as an SVG behind the node's content, sized to the node it sits in (its parent, measured with a
 * `ResizeObserver`; layout sizes, so a zoomed canvas does not distort it). The content keeps its own box
 * and padding; `SHAPE_PADDING` says how much more a slanted or pointed side needs.
 *
 * - **Stroke and fill** follow the node's state (`data-tone`): idle `border-strong` on `surface`, a
 *   problem `danger`, unused a dashed `border-strong` on `page`, a run state its `status-*` colour (skipped also
 *   dims the fill). The host's rectangle draws no border of its own.
 * - **Selected** adds a second path, the accent ring, outside the outline. It never replaces the outline's
 *   colour, so a problem or a failed step stays red when selected.
 * - **Focus follows the shape.** A third path, outside the outline by `--oaf-focus-ring-offset`, in
 *   `--oaf-color-focus` at `--oaf-focus-ring-width` (outside the selected ring, by one more offset and ring,
 *   when the step is selected, so focus always shows a change), shows when the host (class `oaf-shape-focus`) has
 *   `:focus-visible`, or holds an element with class `oaf-shape-focus-target` that has it. The host
 *   then turns its rectangular outline off; nothing else does.
 * - **Running** adds the pulsing halo in the same shape (motion-safe only; `halo`).
 *
 * The whole drawing is `aria-hidden`: the node's words (its name and kind, and its state's badge) carry
 * the meaning, so the shape is never the only cue.
 */
import { useLayoutEffect, useRef, useState } from "react";
import type { RunNodeState } from "../patterns/StatusBadge";
import { cn } from "../cn";
import { shapeDetail, shapePath, type NodeRole } from "./shapes";
import "./shape.css";

export type ShapeTone = "idle" | "problem" | "unused" | RunNodeState;

export interface NodeShapeProps {
  role: NodeRole;
  /** A run state colours the outline; it wins over `unused`. */
  state?: RunNodeState;
  /** The node has problems: the danger outline, over any state. */
  problem?: boolean;
  /** The node starts nothing as things stand: a dashed outline in `border-strong` on the page colour. */
  unused?: boolean;
  selected?: boolean;
  /** The outline's stroke width in pixels (the canvas draws 2, the agent diagram 1). */
  stroke?: number;
  /** Draw the running halo; by default while `state` is `running` and there is no problem. */
  halo?: boolean;
  /**
   * The host's padding box, when the host measures it already (the canvas's step does, for its ports): the
   * shape then draws at that size and keeps no observer of its own, one per step rather than two.
   */
  size?: { width: number; height: number };
  className?: string;
}

/** The size drawn before the first measure (a canvas node's least size), and where nothing is laid out. */
const FALLBACK = { width: 224, height: 96 };

export function toneOf({ state, problem, unused }: Pick<NodeShapeProps, "state" | "problem" | "unused">): ShapeTone {
  if (problem) return "problem";
  if (state) return state;
  return unused ? "unused" : "idle";
}

function px(el: Element, name: string, fallback: number): number {
  const value = parseFloat(window.getComputedStyle(el).getPropertyValue(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** The focus ring's tokens, read once from the first shape drawn (they do not change with the theme). */
let ringTokens: { offset: number; width: number } | null = null;
function rings(el: Element): { offset: number; width: number } {
  ringTokens ??= { offset: px(el, "--oaf-focus-ring-offset", 2), width: px(el, "--oaf-focus-ring-width", 2) };
  return ringTokens;
}

export function NodeShape({ role, state, problem = false, unused = false, selected = false, stroke = 2, halo, size, className }: NodeShapeProps) {
  const ref = useRef<SVGSVGElement>(null);
  const [own, setBox] = useState(FALLBACK);
  const given = size !== undefined;
  // Until the first measure, the tokens' defaults (2 px and 2 px).
  const [ring, setRing] = useState<{ offset: number; width: number }>(ringTokens ?? { offset: 2, width: 2 });
  useLayoutEffect(() => {
    const svg = ref.current;
    const host = svg?.parentElement;
    if (!svg || !host) return;
    setRing((old) => {
      const read = rings(svg);
      return old.offset === read.offset && old.width === read.width ? old : read;
    });
    if (given) return;
    const measure = () => {
      // The padding box: where an absolutely placed child starts. A host that draws a shape has no border.
      const next = { width: host.clientWidth || FALLBACK.width, height: host.clientHeight || FALLBACK.height };
      setBox((old) => (old.width === next.width && old.height === next.height ? old : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [given]);
  const box = size ?? own;

  const tone = toneOf({ state, problem, unused });
  const { width, height } = box;
  const outline = shapePath(role, width, height, stroke / 2);
  const detail = shapeDetail(role, width, height, stroke / 2);
  // Rings sit outside the outline, their stroke's centre at the offset plus half the ring. The selected ring
  // is the first; focus is drawn outside it, a gap and a ring further out, so tabbing onto the selected step
  // still shows a change (WCAG 2.4.7). Without a selection, focus is the first ring.
  const first = ring.offset + ring.width / 2;
  const selectedRing = shapePath(role, width, height, -first);
  const focusRing = shapePath(role, width, height, -(selected ? first + ring.offset + ring.width : first));
  const running = halo ?? (state === "running" && !problem);
  return (
    <>
      <svg
        ref={ref}
        aria-hidden
        focusable="false"
        width={width}
        height={height}
        className={cn("oaf-shape", className)}
        data-shape={role}
        data-tone={tone}
        data-selected={selected || undefined}
      >
        <path className="oaf-shape__outline" d={outline} strokeWidth={stroke} />
        {detail && <path className="oaf-shape__detail" d={detail} />}
        {selected && <path className="oaf-shape__ring" d={selectedRing} data-testid="shape-selected" />}
        <path className="oaf-shape__focus" d={focusRing} data-testid="shape-focus" />
      </svg>
      {running && (
        <span aria-hidden data-testid="running-halo" className="oaf-shape__halo pointer-events-none absolute inset-0 motion-safe:animate-pulse">
          <svg aria-hidden focusable="false" width={width} height={height} className="oaf-shape__svg">
            <path d={shapePath(role, width, height, -2)} />
          </svg>
        </span>
      )}
    </>
  );
}

/**
 * The 16 px glyph of a role, for lists and the legend beside a node's icon. Decorative (`aria-hidden`):
 * the role is always said in words next to it.
 */
export function ShapeGlyph({ role, className }: { role: NodeRole; className?: string }) {
  // Drawn wider than tall, as the nodes are: 16 x 11 inside a 16 px square. At this size the agent's
  // frame and the tool's bars sit closer to the outline than on a node.
  const detail = role === "agent" ? shapePath("step", 16, 11, 2.75) : role === "tool" ? "M3.75,0.75 V10.25 M12.25,0.75 V10.25" : "";
  return (
    <svg aria-hidden focusable="false" viewBox="0 -2.5 16 16" width={16} height={16} className={cn("oaf-shape-glyph", className)} data-shape={role}>
      <path d={shapePath(role, 16, 11, 0.75)} />
      {detail && <path d={detail} className="oaf-shape-glyph__detail" />}
    </svg>
  );
}
