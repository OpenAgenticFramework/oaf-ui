// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A card's flow drawing** (user, 2026-12-29): the LED drawing of a workflow or an agent, laid out from what its card
 * knows, never picked from a fixed list. Drawn by `Illustration` (`flow`), in the `strip` view box (200 by 48), with the
 * grammar of the Home examples: an object goes in, step boxes joined by edges with a start dot and a chevron, left to
 * right in the data-flow direction, and an object comes out.
 *
 * - **Input and output**: the symbol of their slug (`flowSymbols.tsx`); an agent that answers in the chat, a reply bubble.
 * - **A step**: a rounded box; what is inside says its kind. A tool: one dot. An agent: two eyes and an antenna. A
 *   human approval: a person's check under the box. A decision: a diamond with a side route that ends open. A wait: an
 *   hourglass. A transform: two lines. A repeat: a box behind it. Unclassified: the box, empty, with the dot grid.
 * - `each`: the step runs once per item (a box behind it). `around`: an earlier step also feeds a later one, past this
 *   one (a fan-out that meets again at a merge: a line over it).
 * - **The agent of an agent template** (`robot`): its own robot, every shape of its avatar at the same place and size
 *   (`robot.ts`, seeded the same way; `robotMarks`), drawn in LED.
 * - **Long flows**: repeats of one kind in a row draw once; more than three steps draw the first, three dots and the
 *   last. The drawing is one size whatever the flow, so nothing overlaps and every card's strip is alike.
 * - **An incomplete draft**: its unclassified slots are drawn dim, the input and output ones with the "under
 *   construction" symbol.
 */
import type { ReactNode } from "react";
import { robot, type RobotShape } from "../avatar/robot";
import type { FlowInput, FlowOutput, FlowProcess } from "../patterns/flowTrioSlugs";
import { ANSWER_STROKES, symbolStrokes } from "./flowSymbols";

/** What a step is: a process kind, or the robot of an agent template. */
export type FlowStepKind = FlowProcess | "robot";

export interface FlowStep {
  kind: FlowStepKind;
  /** It runs once per item. */
  each?: boolean;
  /** An earlier step also feeds a later one, past this one. */
  around?: boolean;
  /** The robot's seed (`robot`): an agent template's slug, as its avatar. */
  robotSeed?: string;
}

/** An agent that answers in the conversation: the output slugs have none, so a card's flow adds it. */
export const ANSWER = "answer";

export interface Flow {
  /** `line` for a workflow, `blue` for an agent (TOKENS.md "Illustrations"). */
  tint: "line" | "blue";
  input: FlowInput;
  /** The steps of the main path, in data-flow order. */
  steps: readonly FlowStep[];
  output: FlowOutput | typeof ANSWER;
  /** An incomplete draft: unclassified slots are drawn dim, under construction. */
  incomplete?: boolean;
}

export const STRIP_VIEW = [200, 48] as const;
/** At most this many steps are drawn; a longer path draws the first, a leader and the last. */
export const MAX_DRAWN_STEPS = 3;

const CY = 21;
const SYMBOL = 24;
const BOX = 16;
const ROBOT = 30;
const LEADER = 10;
/** The opacity of what an incomplete draft has not built yet. */
const DIM = 0.4;

export type FlowUnit = { kind: "step"; step: FlowStep; width: number } | { kind: "leader"; width: number };

/** The steps as drawn: repeats of one kind in a row once; more than `MAX_DRAWN_STEPS`, the first, a leader and the last. */
export function drawnSteps(steps: readonly FlowStep[]): FlowStep[] {
  return steps.filter((step, i) => i === 0 || step.kind !== steps[i - 1].kind || step.each !== steps[i - 1].each);
}

export function unitsOf(steps: readonly FlowStep[]): FlowUnit[] {
  const merged = drawnSteps(steps);
  const unit = (step: FlowStep): FlowUnit => ({
    kind: "step",
    step,
    width: step.kind === "robot" ? ROBOT : BOX + (step.each || step.kind === "loop" ? 3 : 0),
  });
  if (merged.length <= MAX_DRAWN_STEPS) return merged.map(unit);
  return [unit(merged[0]), { kind: "leader", width: LEADER }, unit(merged[merged.length - 1])];
}

function dot(cx: number, cy: number, r = 1.4): ReactNode {
  return <circle className="nd" fill="currentColor" stroke="none" cx={cx} cy={cy} r={r} />;
}

function edge(x1: number, x2: number, open: boolean): ReactNode {
  return (
    <>
      <path d={`M${x1} ${CY}H${x2}`} />
      {!open && <path d={`M${x2 - 3} ${CY - 3}l3 3-3 3`} />}
      {dot(x1, CY, 1.2)}
    </>
  );
}

function symbol(x: number, strokes: ReactNode, dim: boolean): ReactNode {
  return (
    <g transform={`translate(${x} ${CY - SYMBOL / 2})`} opacity={dim ? DIM : undefined}>
      {strokes}
    </g>
  );
}

/** How a robot shape is drawn in LED: a line (`line`), a ring (`ring`) or a solid dot (`dot`). */
export type RobotMark = "line" | "ring" | "dot";

/**
 * How each of a robot's shapes (`robot.ts`, in drawing order) is drawn in LED, so the face is the avatar's everywhere
 * (user rule: robots identical everywhere, never lost). The avatar is a filled silhouette with holes cut in it; the LED
 * drawing is its lines. Its ink is drawn as lines; a hole (a `cut` circle, an eye) as a solid dot, except a hole with an
 * ink circle inside it (a ringed eye with its pupil), which stays a ring with the pupil a solid dot in it.
 */
export function robotMarks(shapes: readonly RobotShape[]): RobotMark[] {
  const inside = (outer: RobotShape, inner: RobotShape) =>
    outer.tag === "circle" && inner.tag === "circle" && inner.r < outer.r && Math.hypot(inner.cx - outer.cx, inner.cy - outer.cy) + inner.r <= outer.r;
  const pupils = new Set<number>();
  const ringed = new Set<number>();
  shapes.forEach((outer, i) => {
    if (outer.tag !== "circle" || outer.tone !== "cut") return;
    shapes.forEach((inner, j) => {
      if (inner.tone === "ink" && inside(outer, inner)) {
        pupils.add(j);
        ringed.add(i);
      }
    });
  });
  return shapes.map((shape, i) => {
    if (pupils.has(i)) return "dot";
    if (shape.tag === "circle" && shape.tone === "cut") return ringed.has(i) ? "ring" : "dot";
    return "line";
  });
}

/** The robot's shapes (32 by 32) drawn as LED (`robotMarks`), at the same places and sizes as its avatar's. */
function robotShapes(seed: string, x: number): ReactNode {
  const scale = ROBOT / 32;
  const { shapes } = robot(seed, 32);
  const marks = robotMarks(shapes);
  return (
    <g transform={`translate(${x} ${CY - ROBOT / 2}) scale(${scale})`} data-flow-robot={seed}>
      {shapes.map((shape, i) => {
        const mark = marks[i];
        if (shape.tag === "circle") {
          return mark === "dot" ? (
            <circle key={i} data-robot-mark="dot" className="nd" fill="currentColor" stroke="none" cx={shape.cx} cy={shape.cy} r={shape.r} />
          ) : (
            <circle key={i} data-robot-mark={mark} cx={shape.cx} cy={shape.cy} r={shape.r} />
          );
        }
        if (shape.tag === "rect") return <rect key={i} data-robot-mark="line" x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.rx} />;
        return <path key={i} data-robot-mark="line" d={shape.d} />;
      })}
    </g>
  );
}

function stepShapes(step: FlowStep, x: number, width: number, grid: string, dim: boolean): ReactNode {
  if (step.kind === "robot") return robotShapes(step.robotSeed ?? "agent", x);
  const behind = step.each || step.kind === "loop";
  const size = width - (behind ? 3 : 0);
  const y = CY - size / 2;
  const cx = x + size / 2;
  const half = size / 2;
  const body =
    step.kind === "decision" ? (
      <>
        <path d={`M${cx} ${y}l${half} ${half}-${half} ${half}-${half}-${half}z`} />
        {dot(cx, CY)}
        <path d={`M${cx} ${y + size}v6h${half + 6}`} />
        {dot(cx + half + 6, y + size + 6, 1.2)}
      </>
    ) : (
      <>
        {step.kind === "unclassified" ? (
          <rect className="gr" fill={grid} x={x} y={y} width={size} height={size} rx={4} />
        ) : (
          <rect x={x} y={y} width={size} height={size} rx={4} />
        )}
        {(step.kind === "tool" || step.kind === "loop") && dot(cx, CY, 1.8)}
        {step.kind === "transform" && <path d={`M${cx - 3.5} ${CY - 2}h7M${cx - 3.5} ${CY + 2}h7`} />}
        {step.kind === "agent" && (
          <>
            {dot(cx - 2.8, CY, 1.3)}
            {dot(cx + 2.8, CY, 1.3)}
            <path d={`M${cx} ${y}v-3`} />
            {dot(cx, y - 4, 1.1)}
          </>
        )}
        {step.kind === "wait" && <path d={`M${cx - 3} ${CY - 3.5}h6l-6 7h6z`} />}
        {step.kind === "approval" && (
          <>
            {dot(cx, CY, 1.8)}
            <path d={`M${cx} ${y + size}v3`} />
            <circle cx={cx} cy={y + size + 7.5} r={4.5} />
            <path d={`M${cx - 2} ${y + size + 7.5}l1.4 1.4 2.6-2.8`} />
          </>
        )}
      </>
    );
  return (
    <g opacity={dim ? DIM : undefined} data-flow-step={step.kind}>
      {behind && <path d={`M${x + 3} ${y - 3}h${size - 4}a4 4 0 0 1 4 4v${size - 4}`} />}
      {step.around && <path d={`M${x - 5} ${CY}v-${half + 5}a3 3 0 0 1 3-3h${size + 4}a3 3 0 0 1 3 3v${half + 5}`} />}
      {body}
    </g>
  );
}

/** The shapes of a flow in the strip's view box; `grid` is the `url(#…)` of the drawing's dot-grid pattern. */
export function flowShapes(flow: Flow, grid: string): ReactNode {
  const incomplete = flow.incomplete === true;
  const units = unitsOf(flow.steps);
  const left = 3 + SYMBOL;
  const right = STRIP_VIEW[0] - 3 - SYMBOL;
  const total = units.reduce((sum, unit) => sum + unit.width, 0);
  const gap = (right - left - total) / (units.length + 1);
  const parts: ReactNode[] = [<g key="in">{symbol(3, symbolStrokes("input", flow.input, incomplete), incomplete && flow.input === "unclassified")}</g>];
  let x = left;
  units.forEach((unit, i) => {
    // An edge into the leader, or out of it, is open: the steps it stands for are not drawn.
    const open = unit.kind === "leader" || units[i - 1]?.kind === "leader";
    parts.push(<g key={`e${i}`}>{edge(x + 2, x + gap - 1, open)}</g>);
    x += gap;
    if (unit.kind === "leader") {
      parts.push(
        <g key={`u${i}`} data-flow-leader="">
          {dot(x + 1.5, CY)}
          {dot(x + 5, CY)}
          {dot(x + 8.5, CY)}
        </g>,
      );
    } else {
      parts.push(<g key={`u${i}`}>{stepShapes(unit.step, x, unit.width, grid, incomplete && unit.step.kind === "unclassified")}</g>);
    }
    x += unit.width;
  });
  parts.push(<g key="last">{edge(x + 2, right + 1, false)}</g>);
  const out = flow.output === ANSWER ? ANSWER_STROKES : symbolStrokes("output", flow.output, incomplete);
  parts.push(<g key="out">{symbol(right + 2, out, incomplete && flow.output === "unclassified")}</g>);
  return <>{parts}</>;
}
