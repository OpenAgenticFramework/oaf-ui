// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The outline of a diagram node, in its role's shape** (canvas design note, section 1).
 *
 * Drawn as an SVG behind the node's content, sized to the node it sits in (its parent, measured with a
 * `ResizeObserver`; layout sizes, so a zoomed canvas does not distort it). The content keeps its own box
 * and padding; `SHAPE_PADDING` says how much more a slanted or pointed side needs.
 *
 * - **Stroke and fill** never take a colour (`data-tone` is kept for the fill and for tests; TOKENS.md "No coloured
 *   borders"): every tone draws `border-strong` on `surface`, unused a dashed `border-strong` on `page`, skipped
 *   dims the fill, a running or failed step draws a 2 px stroke (`stroke`). The node's badge (icon and word) and
 *   a problem's note say the state. The host's rectangle draws no border of its own.
 * - **Selected** adds a second path, a ring in the ink, outside the outline, on the selected fill.
 * - **Focus follows the shape.** A third path, outside the outline by `--oaf-focus-ring-offset`, in
 *   `--oaf-color-focus` at `--oaf-focus-ring-width` (outside the selected ring, by one more offset and ring,
 *   when the step is selected, so focus always shows a change), shows when the host (class `oaf-shape-focus`) has
 *   `:focus-visible`, or holds an element with class `oaf-shape-focus-target` that has it. The host
 *   then turns its rectangular outline off; nothing else does.
 * - **A run state's ring** (feedback states, approved 2026-12-20), in the same shape, outside the selected ring:
 *   All of them neutral (TOKENS.md "No coloured borders"):
 *   - running: a `border` track with a darker head sweeping round it every 2.4 s (the shaped
 *     `fb-sweep-ring`; `halo`); under reduced motion a dashed `border-strong` ring, still.
 *   - waiting for a person: the neutral attention ring (`--oaf-canvas-node-ring-needs-you` = `--oaf-attention-ring-color`), a slow ring every 2.4 s
 *     until the person has seen the step (`useSeen`, as `fb-ring-attention`), then a quiet 1 px ring; under
 *     reduced motion a 3 px static ring.
 *   - done or failed: one ring as the outcome lands while the node is shown (not when a finished run is
 *     opened), as `fb-ring-once`; under reduced motion a static 2 px ring for 4 s.
 *
 * The whole drawing is `aria-hidden`: the node's words (its name and kind, and its state's badge) carry
 * the meaning, so the shape is never the only cue.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ARRIVAL_MS, type RunNodeState, type StatusLook } from "../patterns/StatusBadge";
import { useSeen } from "../patterns/useSeen";
import { cn } from "../cn";
import { shapeDetail, shapePath, type NodeRole } from "./shapes";
import "./shape.css";

export type ShapeTone = "idle" | "problem" | "unused" | RunNodeState | "timed_out";

export interface NodeShapeProps {
  role: NodeRole;
  /** A run state: the neutral outline, 2 px while running or failed, and its ring; it wins over `unused`. Never a colour. */
  state?: RunNodeState;
  /** The state's finer look (`timed_out`): kept for the badge's words; the outline stays neutral. */
  look?: StatusLook;
  /** The node has problems: the frame says so with the warning icon and words; the outline stays neutral. */
  problem?: boolean;
  /** The node starts nothing as things stand: a dashed outline in `border-strong` on the page colour. */
  unused?: boolean;
  selected?: boolean;
  /** The outline's stroke width in pixels (the canvas draws 2, the agent diagram 1). */
  stroke?: number;
  /** Draw the running ring; by default while `state` is `running` and there is no problem. */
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

export function toneOf({ state, look, problem, unused }: Pick<NodeShapeProps, "state" | "look" | "problem" | "unused">): ShapeTone {
  if (problem) return "problem";
  if (state) return look === "timed_out" ? "timed_out" : state;
  return unused ? "unused" : "idle";
}

/** The run state's ring, if any (`NodeShape`): sweeping while it runs, attention while it needs a person, once on an outcome. */
export type ShapeRing = "sweep" | "attention" | "once";

/** True for `ARRIVAL_MS` after the tone turns to done or failed while the node is shown (not on mounting). */
function useOutcomeArrival(tone: ShapeTone): boolean {
  const [arrival, setArrival] = useState(0);
  const last = useRef(tone);
  useEffect(() => {
    if (last.current === tone) return;
    last.current = tone;
    setArrival((n) => (tone === "done" || tone === "failed" ? Math.abs(n) + 1 : 0));
  }, [tone]);
  useEffect(() => {
    if (arrival <= 0) return;
    const timer = setTimeout(() => setArrival(0), ARRIVAL_MS);
    return () => clearTimeout(timer);
  }, [arrival]);
  return arrival > 0;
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

export function NodeShape({ role, state, look, problem = false, unused = false, selected = false, stroke = 2, halo, size, className }: NodeShapeProps) {
  const ref = useRef<SVGSVGElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [own, setBox] = useState(FALLBACK);
  const given = size !== undefined;
  // Until the first measure, the tokens' defaults (2 px and 2 px).
  const [ring, setRing] = useState<{ offset: number; width: number }>(ringTokens ?? { offset: 2, width: 2 });
  useLayoutEffect(() => {
    const svg = ref.current;
    const host = svg?.parentElement;
    if (!svg || !host) return;
    setHost(host);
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

  const tone = toneOf({ state, look, problem, unused });
  const arrived = useOutcomeArrival(tone);
  const { width, height } = box;
  const outline = shapePath(role, width, height, stroke / 2);
  const detail = shapeDetail(role, width, height, stroke / 2);
  const running = halo ?? (state === "running" && !problem);
  const runRing: ShapeRing | null = running ? "sweep" : tone === "waiting_for_person" ? "attention" : arrived ? "once" : null;
  // Rings sit outside the outline, their stroke's centre at the offset plus half the ring, one after the other:
  // the selected ring, then the run state's ring, then focus, a gap and a ring further out each, so tabbing
  // onto a selected or ringed step still shows a change (WCAG 2.4.7). With neither, focus is the first ring.
  const first = ring.offset + ring.width / 2;
  const step = ring.offset + ring.width;
  const selectedRing = shapePath(role, width, height, -first);
  const runAt = first + (selected ? step : 0);
  const focusRing = shapePath(role, width, height, -(first + ((selected ? 1 : 0) + (runRing ? 1 : 0)) * step));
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
      {runRing === "sweep" && (
        <span aria-hidden data-testid="running-halo" data-ring="sweep" className="oaf-shape__halo oaf-shape__sweep">
          <svg aria-hidden focusable="false" width={width} height={height} className="oaf-shape__svg">
            <path className="oaf-shape__sweep-track" d={shapePath(role, width, height, -runAt)} />
            <path className="oaf-shape__sweep-head" d={shapePath(role, width, height, -runAt)} pathLength={1} />
          </svg>
        </span>
      )}
      {runRing === "attention" && <AttentionRing host={host} d={shapePath(role, width, height, -runAt)} width={width} height={height} />}
      {runRing === "once" && (
        <span aria-hidden data-testid="outcome-ring" data-ring="once" data-tone={tone} className="oaf-shape__halo oaf-shape__once">
          <svg aria-hidden focusable="false" width={width} height={height} className="oaf-shape__svg">
            <path d={shapePath(role, width, height, -runAt)} />
          </svg>
        </span>
      )}
    </>
  );
}

/**
 * Needs you's ring on a node: it loops until the person has seen the step (`useSeen` on the node itself: the
 * pointer, focus, or 4.8 s in view), then stays as a quiet 1 px ring. A new ask (the node leaves the state and
 * comes back) is a new ring, unseen.
 */
function AttentionRing({ host, d, width, height }: { host: HTMLElement | null; d: string; width: number; height: number }) {
  const { ref, seen } = useSeen<HTMLElement>();
  useLayoutEffect(() => {
    ref(host);
    return () => {
      host?.removeAttribute("data-seen");
      ref(null);
    };
  }, [host, ref]);
  return (
    <span aria-hidden data-testid="attention-ring" data-ring="attention" data-seen={seen || undefined} className="oaf-shape__halo oaf-shape__attention">
      <svg aria-hidden focusable="false" width={width} height={height} className="oaf-shape__svg">
        <path d={d} />
      </svg>
    </span>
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
