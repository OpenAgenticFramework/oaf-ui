// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import type { RunSummary } from "../../api/runs";
import { readCapped } from "./SinceLastVisit";
import { COUNT_CAP, FIRST_VISIT_WINDOW_MS, ROW_CAP, capRows, countText, countedRuns, groupRuns, lastVisitKey, startVisit, visitKey } from "./sinceData";
import { lockLineKey } from "../m15/HomeStart";

/** An in-memory `Storage` for the visit's two stores. */
function store(seed: Record<string, string> = {}) {
  const items = new Map(Object.entries(seed));
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), items };
}

const NOW = Date.parse("2026-12-26T18:00:00.000Z");

let seq = 0;
function run(over: Partial<Omit<RunSummary, "kind">> & { of?: "agent" | "workflow" | "assistant"; def?: string } = {}): RunSummary {
  seq += 1;
  const { of = "agent", def = "agt_1", ...rest } = over;
  return {
    id: `run_${seq}`,
    kind: "agent",
    definition: { kind: of, id: def, version: 1 },
    status: "succeeded",
    trigger_id: null,
    parent_run_id: null,
    test: false,
    started_at: new Date(NOW - seq * 60_000).toISOString(),
    ended_at: null,
    started_by: { kind: "user", id: "usr_1" },
    ...rest,
  };
}

// ---- last visit (brief: stored in the browser; a new browser covers the last 24 hours)

test("a new browser covers the last 24 hours and keeps this visit for the next one", () => {
  const local = store();
  const session = store();
  expect(startVisit("usr_1", NOW, local, session)).toEqual({ since: new Date(NOW - FIRST_VISIT_WINDOW_MS).toISOString(), stored: false });
  expect(local.items.get(lastVisitKey("usr_1"))).toBe(new Date(NOW).toISOString());
});

test("the next visit, in a new tab, starts at the last visit kept", () => {
  const last = "2026-12-25T21:40:00.000Z";
  const visit = startVisit("usr_1", NOW, store({ [lastVisitKey("usr_1")]: last }), store());
  expect(visit).toEqual({ since: last, stored: true });
});

test("coming back to Home in the same tab keeps the same window, not one that starts a minute ago", () => {
  const local = store({ [lastVisitKey("usr_1")]: "2026-12-25T21:40:00.000Z" });
  const session = store();
  const first = startVisit("usr_1", NOW, local, session);
  const again = startVisit("usr_1", NOW + 60_000, local, session);
  expect(again).toEqual(first);
});

test("each person keeps their own last visit in a shared browser", () => {
  const local = store({ [lastVisitKey("usr_1")]: "2026-12-25T21:40:00.000Z" });
  expect(startVisit("usr_2", NOW, local, store()).stored).toBe(false);
  expect(local.items.get(lastVisitKey("usr_1"))).toBe("2026-12-25T21:40:00.000Z");
});

test("a stored time that does not parse or lies in the future counts as none", () => {
  for (const bad of ["yesterday", new Date(NOW + 3_600_000).toISOString()]) {
    expect(startVisit("usr_1", NOW, store({ [lastVisitKey("usr_1")]: bad }), store()).stored).toBe(false);
  }
  expect(startVisit("usr_1", NOW, store(), store({ [visitKey("usr_1")]: "{not json" })).stored).toBe(false);
});

test("a browser that refuses storage still gets a visit: the last 24 hours", () => {
  const refusing = {
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => {
      throw new Error("SecurityError");
    },
  };
  expect(startVisit("usr_1", NOW, refusing, refusing).stored).toBe(false);
  expect(startVisit("usr_1", NOW, undefined, undefined).stored).toBe(false);
});

// ---- answer 1: counted in the browser up to a cap of 200, "200+" past it

test("countText says 200+ past the cap", () => {
  expect(COUNT_CAP).toBe(200);
  expect(countText(12, false)).toBe("12");
  expect(countText(200, true)).toBe("200+");
});

test("readCapped follows the cursor and stops at 200, saying more were left", async () => {
  const pages: number[] = [];
  const page = async (cursor: string | undefined) => {
    const n = cursor ? Number(cursor) : 0;
    pages.push(n);
    return { items: Array.from({ length: 150 }, (_, i) => n * 150 + i), next_cursor: String(n + 1) };
  };
  const read = await readCapped(page);
  expect(read.items).toHaveLength(200);
  expect(read.capped).toBe(true);
  expect(pages).toEqual([0, 1]);
});

test("readCapped is not capped when the list ends at or under 200", async () => {
  const exact = await readCapped(async () => ({ items: Array.from({ length: 200 }, (_, i) => i), next_cursor: null }));
  expect(exact).toEqual({ items: expect.any(Array), capped: false });
  const short = await readCapped(async (cursor) => (cursor ? { items: [3], next_cursor: null } : { items: [], next_cursor: "1" }));
  expect(short).toEqual({ items: [3], capped: false });
});

// ---- answers 3 and 5: what counts, and as what

test("test runs, assistant runs and child runs are not counted on their own", () => {
  const parent = run({ of: "workflow", def: "wfl_1" });
  const counted = countedRuns([parent, run({ test: true }), run({ of: "assistant", def: "assistant" }), run({ parent_run_id: parent.id, def: "agt_2" })]);
  expect(counted).toEqual([parent]);
});

test("a child run counts under its parent workflow's run, never as its agent's", () => {
  const parent = run({ of: "workflow", def: "wfl_1", status: "failed" });
  const child = run({ def: "agt_2", status: "failed", parent_run_id: parent.id });
  const groups = groupRuns([parent, child]);
  expect(groups.map((g) => [g.kind, g.id, g.total, g.failed])).toEqual([["workflow", "wfl_1", 1, 1]]);
});

test("Failed is failed and timed out; cancelled is not a failure", () => {
  const [group] = groupRuns([run({ status: "failed" }), run({ status: "timed_out" }), run({ status: "cancelled" }), run({ status: "succeeded" })]);
  expect(group).toMatchObject({ total: 4, failed: 2, done: 1 });
  // Nothing finished yet (cancelled, still running): no row to report.
  expect(groupRuns([run({ def: "agt_9", status: "cancelled" }), run({ def: "agt_9", status: "running" })])).toEqual([]);
});

test("groups with a failure come first, then the rest, each newest first, with the newest failed run named", () => {
  const groups = groupRuns([
    run({ def: "agt_done_new" }),
    run({ def: "agt_fail", status: "succeeded" }),
    run({ def: "agt_fail", status: "failed" }),
    run({ def: "agt_done_old" }),
    run({ def: "agt_fail", status: "failed" }),
  ]);
  expect(groups.map((g) => g.id)).toEqual(["agt_fail", "agt_done_new", "agt_done_old"]);
  expect(groups[0]).toMatchObject({ total: 3, failed: 2, lastFailed: { id: "run_" + (seq - 2) } });
});

// ---- the cap and the order (mockup v2: at most 5 rows, Needs you, Runs, Drafts)

test("rows are cut at 5, in the order Needs you, Runs, Drafts, with the total kept", () => {
  expect(ROW_CAP).toBe(5);
  const rows = [
    { group: "drafts" as const, k: "d1" },
    { group: "runs" as const, k: "r1" },
    ...Array.from({ length: 4 }, (_, i) => ({ group: "needs" as const, k: `n${i}` })),
    { group: "runs" as const, k: "r2" },
  ];
  const { shown, total } = capRows(rows);
  expect(total).toBe(7);
  expect(shown.map((r) => r.k)).toEqual(["n0", "n1", "n2", "n3", "r1"]);
  expect(capRows(rows.slice(0, 2)).shown.map((r) => r.k)).toEqual(["r1", "d1"]);
});

// ---- answer 8: the workflow lock line

test("the lock line names what the role may not build", () => {
  expect(lockLineKey({ agent: true, workflow: true })).toBeNull();
  expect(lockLineKey({ agent: true, workflow: false })).toBe("home.start.workflow_not_allowed");
  expect(lockLineKey({ agent: false, workflow: true })).toBe("assistant.onboarding.agent_not_allowed");
  expect(lockLineKey({ agent: false, workflow: false })).toBe("assistant.onboarding.agent_not_allowed");
});
