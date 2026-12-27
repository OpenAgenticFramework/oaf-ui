// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The legend of a diagram** (canvas design note, section 2): what the shapes on this diagram mean and,
 * in a run, the run states and edge marks shown.
 *
 * A "Legend" disclosure button that opens a panel beside it (`placement`: below it on the canvas's top
 * corner, above it on a bottom tools island, or in the flow of a list): not a modal and not a popover,
 * so nothing traps focus and the diagram stays usable beside it. The panel comes after the button in the
 * reading order wherever it shows. Esc closes it and focus goes back to the button. It lists only the roles present,
 * each as its glyph and a word, so it never describes something the diagram does not show.
 *
 * Run states are shown with the badges the diagram uses (working in the activity tone, Needs you as the
 * solid pill, Timed out as its own warning), as still samples.
 */
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";
import { StatusBadge, type RunNodeState, type StatusLook } from "../patterns/StatusBadge";
import { ShapeGlyph } from "./NodeShape";
import { NODE_ROLES, type NodeRole } from "./shapes";
import "./legend.css";

/** An edge mark a run draws: passed along, feeding the step working now, into a failed step. */
export type LegendEdge = "passed" | "running" | "failed";

const STATE_ORDER: readonly RunNodeState[] = ["waiting", "running", "waiting_for_person", "done", "failed", "skipped"];
// A look's own badge keeps its state's place: Starting and Queued are working, Timed out an outcome.
const LOOK_ORDER: readonly { look: StatusLook; state: RunNodeState }[] = [
  { look: "starting", state: "running" },
  { look: "queued", state: "waiting" },
  { look: "timed_out", state: "failed" },
];
const EDGE_ORDER: readonly LegendEdge[] = ["passed", "running", "failed"];

export interface CanvasLegendProps {
  /** The roles on the diagram; each is listed once, in reading order. */
  roles: Iterable<NodeRole>;
  /** Run mode: the states shown on the diagram's nodes. */
  states?: Iterable<RunNodeState>;
  /** Run mode: the edge marks shown. */
  edges?: Iterable<LegendEdge>;
  /** The words a diagram's own badges use for a state, where they are not the state's word ("Working"). */
  stateLabels?: Partial<Record<RunNodeState, string>>;
  /** Run mode: the finer looks shown (Starting, Queued, Timed out), each listed after the states. */
  looks?: Iterable<StatusLook>;
  /** Which side of the button the panel lines up with (`end` on the canvas's top-right corner). */
  align?: "start" | "end";
  /** Where the panel opens: `up` over the content, `down` over it, `inline` in the page's flow. */
  placement?: "up" | "down" | "inline";
  className?: string;
}

export function CanvasLegend({ roles, states, edges, stateLabels, looks, align = "end", placement = "up", className }: CanvasLegendProps) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const present = new Set(roles);
  const shown = NODE_ROLES.filter((r) => present.has(r));
  const stateSet = new Set(states ?? []);
  const shownStates = STATE_ORDER.filter((s) => stateSet.has(s));
  const lookSet = new Set(looks ?? []);
  const shownLooks = LOOK_ORDER.filter((l) => lookSet.has(l.look));
  const edgeSet = new Set(edges ?? []);
  const shownEdges = EDGE_ORDER.filter((e) => edgeSet.has(e));
  const panelId = `${id}-panel`;
  const headingId = `${id}-heading`;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !open) return;
    // The legend's own Esc: the page's (a panel, the canvas's selection) does not hear it.
    e.stopPropagation();
    setOpen(false);
    button.current?.focus();
  };

  return (
    <div className={cn("oaf-legend", className)} data-align={align} data-placement={placement} data-open={open || undefined} onKeyDown={onKeyDown}>
      <button
        ref={button}
        type="button"
        className="oaf-legend__toggle hit-target"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        {t("canvas.legend.button")}
      </button>
      <div id={panelId} className="oaf-legend__panel" hidden={!open} role="group" aria-labelledby={headingId} tabIndex={-1}>
        <p id={headingId} className="oaf-legend__title">
          {t("canvas.legend.title")}
        </p>
        {shown.length > 0 && (
          <ul className="oaf-legend__list" aria-label={t("canvas.legend.shapes")} data-testid="legend-shapes">
            {shown.map((role) => (
              <li key={role} data-role={role}>
                <ShapeGlyph role={role} />
                {t(`canvas.shape.${role}`)}
              </li>
            ))}
          </ul>
        )}
        {(shownStates.length > 0 || shownLooks.length > 0) && (
          <ul className="oaf-legend__list" aria-label={t("canvas.legend.states")} data-testid="legend-states">
            {shownStates.map((state) => (
              <li key={state}>
                {/* Samples of the looks: still, so the legend never loops or rings. */}
                <StatusBadge state={state} label={stateLabels?.[state]} still />
              </li>
            ))}
            {shownLooks.map(({ look, state }) => (
              <li key={look} data-look={look}>
                <StatusBadge state={state} look={look} still />
              </li>
            ))}
          </ul>
        )}
        {shownEdges.length > 0 && (
          <ul className="oaf-legend__list" aria-label={t("canvas.legend.edges")} data-testid="legend-edges">
            {shownEdges.map((look) => (
              <li key={look} data-look={look}>
                <svg aria-hidden focusable="false" viewBox="0 0 24 10" width={24} height={10} className="oaf-legend__edge" data-look={look}>
                  <line x1={1} y1={5} x2={17} y2={5} />
                  <path d="M16,1 L23,5 L16,9 z" />
                </svg>
                {t(`canvas.legend.edge.${look}`)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
