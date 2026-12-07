// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** "Changes you can undo" collapses earlier settled edits into one row (OpenAgenticFramework#646). */
import { expect, test } from "vitest";
import type { Change } from "./BuilderLog";
import { groupChanges } from "./ChangeList";

const change = (id: string, undoable: boolean, state: Change["state"] = "applied") =>
  ({ id, conversation_id: "c", created_at: "", operation_id: "updateWorkflowDraft", request_id: "r", reversing_call: {}, revision_after: 1, state, target_id: "wf_1", target_kind: "workflow", undoable }) as unknown as Change;

test("the newest settled change keeps its row; two or more earlier ones are one group", () => {
  const list = [change("a", true), change("b", false), change("c", false), change("d", false), change("e", false)];
  expect(groupChanges(list).map((g) => g.map((c) => c.id))).toEqual([["a"], ["b"], ["c", "d", "e"]]);
});

test("one earlier settled change, an undone one, or an undoable one between: rows of their own", () => {
  expect(groupChanges([change("a", false), change("b", false)]).map((g) => g.length)).toEqual([1, 1]);
  const list = [change("a", false), change("b", false), change("c", false, "undone"), change("d", false), change("e", false), change("f", false)];
  expect(groupChanges(list).map((g) => g.map((c) => c.id))).toEqual([["a"], ["b"], ["c"], ["d"], ["e", "f"]]);
});
