# Canvas on a large graph during a run

ADR 0008 *What this does not settle* asked whether React Flow, with our node components, keeps up with
**hundreds of nodes during a run with many events a second**. Phase 4 Task 7 (oaf-ui#26) set the test: a
300-node graph, 50 run events a second for 60 seconds, frame time p95 recorded, **target ≤ 50 ms**.

## Result

**p95 16.8 ms: the target is met.** The frame rate held at the display's 60 Hz for 95% of frames.

| | p50 | p95 | p99 | max | frames over 50 ms | events applied (of 3,000) |
|---|---|---|---|---|---|---|
| **This change** | 16.7 ms | **16.8 ms** | 33.3 ms | 66.6 ms | 3 of 3,550 | 2,982 |
| Before it (the canvas as it was on `main`) | 33.3 ms | 133.3 ms | 166.7 ms | 233.2 ms | 351 of 1,304 | 787 |

Raw record: [`canvas-large-graph.production.json`](canvas-large-graph.production.json).

**The host's load moves this number, so it was re-run.** The review round added a per-node item count
(a `useSyncExternalStore` read in each node, so a count change redraws only that node). The 60 s run
was repeated with that code at a 1-minute load of 11–14 from other builders: p95 50.0 ms, which is at
the target and not over it (2,613 events applied, 118 of 2,681 frames over 50 ms). Four 20 s runs,
alternating with and without the count component at a load of 11–16, gave p95 66.7 and 83.4 ms with
it and 66.8 and 83.3 ms without. The component costs nothing measurable; the load accounts for the
difference. Re-run on a quiet host before quoting a tighter figure.

## What made the difference

Before this change the canvas redrew **every** node and edge on every event. Two causes, both in
`src/ds/canvas/Canvas.tsx`:

1. Each render built every node object afresh, so React Flow saw 300 changed nodes when one node's
   state moved. The canvas now keeps the object it drew for each node and reuses it while the node's
   inputs (graph node, kind, problems, run state, mode, selection, position, size) are unchanged.
   `src/ds/canvas/Canvas.render.test.tsx` (`test_only_changed_nodes_rerender`) counts each node's
   renders and fails if an unchanged node is drawn again.
2. The click handlers, the fit-view options and React Flow's label object were new on every render,
   which makes React Flow redraw every node and edge wrapper whatever the nodes are. They are now
   stable.

Before the change the page could not even apply the events as fast as they came: it applied 787 of
the 3,000 in the minute, so the "before" row understates how far behind a real run it would fall.

## How it was measured

- **Harness**: `?canvas_perf` in the development gallery (`src/dev/CanvasPerf.tsx`). A 300-node workflow
  (15 rows of 20 `data.set` nodes, 299 edges) on the run view's own `RunCanvas`, all nodes in view
  (fitted at the canvas's minimum zoom, so nothing is culled). Events go through the same path the run
  page uses: appended to the run's event list, then `workflowRunModel` → `nodeStates` → the canvas.
  Every 20 ms one node, picked by a fixed pseudo-random walk, gets `run.step.started` or
  `run.step.succeeded`, so nodes keep switching between running (with its spinning icon) and done.
- **Frame time**: the interval between consecutive `requestAnimationFrame` callbacks, for the whole
  60 seconds.
- **Build**: a production build of the harness (`measurements/vite.config.ts`), since production React
  is what ships; a development build's checks would be measured instead of the canvas.
- **Driver**: `measurements/canvas-large-graph.spec.ts` with `measurements/playwright.config.ts`, kept
  out of the browser suite (it records numbers rather than passing on a machine's speed):

  ```
  pnpm exec playwright test --config measurements/playwright.config.ts
  ```

  `MEASURE_SECONDS`, `MEASURE_RATE`, `MEASURE_REDUCED_MOTION=1` and `MEASURE_DEV=1` vary it.
- **Where**: 2026-11-19, a 12-thread Intel Core i5-1245U laptop (Linux) at a 1-minute load of 6–9
  from other work, headless Chromium (Playwright 1.64.1, software rendering, no GPU), React 19.3.1,
  `@xyflow/react` 12.12.1. The "before" row ran the same harness with `Canvas.tsx` as it was on
  `main` (last changed by oaf-ui#91, `c2d5e61`), on the same host, straight after.

## What this does not settle

- Chromium only. Firefox and WebKit were not measured.
- A real run's events arrive in polls (one batch a second today, the event stream later), not one at a
  time every 20 ms; batches mean fewer renders, so this is the harder of the two.
- The graph is laid out on a grid; a graph with long crossing edges draws more edge path per frame.
