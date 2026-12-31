// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { checkMarks, isRunFailure } from "./testFailures";

const exact = { type: "exact_fields" };
const contains = { type: "contains" };
const schema = { type: "matches_schema" };
const reviewer = { type: "reviewer_judges" };

test("a failure points at the one check of its kind, and the others passed", () => {
  expect(checkMarks([exact, contains, schema], ["testformat.field_mismatch"])).toEqual(["failed", "passed", "passed"]);
  expect(checkMarks([exact, reviewer], ["testformat.reviewer_unavailable"])).toEqual(["passed", "failed"]);
});

test("failures are not aligned with the checks: a key is matched by kind, not by position", () => {
  // The first check passed and the second failed: failures[0] is the second check's.
  expect(checkMarks([exact, contains], ["testformat.text_missing"])).toEqual(["passed", "failed"]);
});

test("two checks of one kind, one failed: which one is unknown, so neither is marked", () => {
  expect(checkMarks([contains, contains, exact], ["testformat.text_missing"])).toEqual([null, null, "passed"]);
  expect(checkMarks([contains, contains], ["testformat.text_missing", "testformat.text_missing"])).toEqual(["failed", "failed"]);
});

test("a run that did not finish, or a key this UI does not know, marks nothing", () => {
  expect(isRunFailure("run.run.failed")).toBe(true);
  expect(isRunFailure("testformat.field_mismatch")).toBe(false);
  expect(checkMarks([exact, contains], ["run.run.failed"])).toEqual([null, null]);
  expect(checkMarks([exact], ["testformat.something_new"])).toEqual([null]);
});
