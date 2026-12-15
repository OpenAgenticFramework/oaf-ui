// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A connection that shows which way items go** (oaf-ui#120; the standing diagram rule): the workflow
 * builder's canvas draws each connection with an arrowhead at its target and, unless motion is reduced, dashes
 * travelling along it from source to target, always, not only during a run. Under `prefers-reduced-motion`
 * the dashes are left out and the arrowhead alone says the direction (`workflowBuilder.css`).
 *
 * The head stops short of the target's port, so the port's circle does not cover it.
 *
 * The canvas's own edge stays underneath (`BaseEdge`: its click area, its selection, its run colours); this
 * only adds the head and the travelling dashes over it, which take no pointer events.
 */
import { BaseEdge, getBezierPath, type EdgeProps } from "@xyflow/react";

/** The arrowhead's marker id: drawn once by `FlowMarkers`, inside the page that uses `FlowEdge`. */
export const FLOW_HEAD_ID = "oaf-wfb-flow-head";

export function FlowEdge(props: EdgeProps) {
  const [path] = getBezierPath(props);
  return (
    <>
      <BaseEdge id={props.id} path={path} markerEnd={`url(#${FLOW_HEAD_ID})`} interactionWidth={props.interactionWidth} />
      <path d={path} className="oaf-wfb-flow" aria-hidden />
    </>
  );
}

/** The arrowhead the edges point with, once per page (an SVG `marker` is found by id in the document). */
export function FlowMarkers() {
  return (
    <svg aria-hidden className="oaf-wfb-markers" focusable="false">
      <defs>
        <marker id={FLOW_HEAD_ID} viewBox="0 0 10 10" refX="17" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M 0 0 L 10 5 L 0 10 z" className="oaf-wfb-head" />
        </marker>
      </defs>
    </svg>
  );
}
