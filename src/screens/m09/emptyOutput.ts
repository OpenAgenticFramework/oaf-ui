// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Whether a run produced nothing.** A run can succeed with no items, no data and no answer: a
 * workflow whose join found nothing ends `succeeded` with `{"items": []}`. Its status stays "Done";
 * the run page says beside it that there is no output.
 */
import type { Run } from "../../api/runs";

/**
 * Empty: `null` or `undefined`, a blank string, an empty list, or an object whose every field is
 * empty (`{}`, `{"items": []}`, `{"data": null, "file_ids": []}`). A number or a boolean is a value,
 * and a list with any item is not empty.
 */
export function isEmptyOutput(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "object") return Object.values(value).every(isEmptyOutput);
  return false;
}

/** A succeeded run whose kept output is empty. A run that kept no data is not judged. */
export function ranEmpty(run: Pick<Run, "status" | "output" | "summary_only" | "data_kept">): boolean {
  if (run.status !== "succeeded" || run.summary_only || run.data_kept === false) return false;
  return isEmptyOutput(run.output);
}
