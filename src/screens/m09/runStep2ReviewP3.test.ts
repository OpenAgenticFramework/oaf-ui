// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Review #285's small P3s (runs step 2g):
 * - an item links only to its own `run`, never to a run named inside its `data` (`runsIn`);
 * - the node row the fake makes up over item rows takes its status from all of them, not from a queued or skipped
 *   first one (`stepsOf`).
 */
import { expect, test } from "vitest";
import { stepsOf, type StepSeed } from "../../api/fake.steps";
import { childRunOf, childRunsOf, runsNamedIn } from "./parentStep";

test("an item names only its own agent run, never one inside its data", () => {
  const nested = { answer: "cold", data: [{ run: "run_inside1" }], files: [], run: null };
  expect(childRunOf(nested)).toBeNull();
  expect(runsNamedIn([nested])).toEqual([]);
  const noRunKey = { answer: "cold", data: [{ run: "run_inside1" }] };
  expect(childRunOf(noRunKey)).toBeNull();
  expect(childRunOf({ answer: "cold", data: { items: [{ run: "run_inside1" }] } })).toBeNull();
  expect(childRunsOf({ outputs: { main: { count: 1, items: [nested] } } })).toEqual([]);
  // Its own run is still read, and a port's items as the service sends them.
  expect(childRunOf({ answer: "cold", data: [{ run: "run_inside1" }], run: "run_own1" })).toBe("run_own1");
  expect(childRunsOf({ outputs: { main: { count: 2, items: [{ run: "run_a1" }, { run: "run_b1" }] } } })).toEqual(["run_a1", "run_b1"]);
});

const nodeStatus = (statuses: StepSeed["status"][]) => {
  const seeds: StepSeed[] = statuses.map((status, item) => ({ id: `stp_${item}`, node_id: "triage", item_index: item, status }));
  const rows = stepsOf("run_1", seeds, "2026-12-24T10:00:00.000Z");
  const node = rows.filter((r) => r.item_index === null);
  expect(node).toHaveLength(1);
  return node[0].status;
};

test("the node row made up over item rows takes its status from all of them, not from the first", () => {
  expect(nodeStatus(["queued", "running"])).toBe("running");
  expect(nodeStatus(["queued", "succeeded"])).toBe("running");
  expect(nodeStatus(["skipped", "succeeded"])).toBe("succeeded");
  expect(nodeStatus(["cancelled", "succeeded"])).toBe("succeeded");
  expect(nodeStatus(["succeeded", "failed"])).toBe("failed");
  expect(nodeStatus(["queued", "queued"])).toBe("queued");
  expect(nodeStatus(["skipped", "skipped"])).toBe("skipped");
  expect(nodeStatus(["succeeded", "succeeded"])).toBe("succeeded");
});
