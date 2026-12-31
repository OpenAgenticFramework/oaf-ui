// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Which check of a workflow test failed** (oaf-ui#174), from what a result carries today.
 *
 * A result's `failures` holds only the reason keys of the checks that failed (`testformat.*`), or one
 * `run.run.<status>` key when the test's run did not succeed; the keys of the checks that passed are left out
 * (oaf-api `m08_workflows/consumer.py`, `_judge`). So `failures[i]` is not `assertions[i]`. A key names the kind
 * of check that failed, which is enough to point at the check when the test has one check of that kind. When it
 * has more than some of which passed, which one failed is unknown, and none of them is marked. The check's
 * index and the field's path are asked of oaf-api in oaf-api#213.
 */

/** The kind of check each reason key comes from (oaf-kernel `testformat`). */
export const KIND_OF_REASON: Readonly<Record<string, string>> = {
  "testformat.field_mismatch": "exact_fields",
  "testformat.text_missing": "contains",
  "testformat.schema_mismatch": "matches_schema",
  "testformat.reviewer_failed": "reviewer_judges",
  "testformat.reviewer_unavailable": "reviewer_judges",
};

/** A key a result carries when its run did not succeed, so nothing was checked. */
export function isRunFailure(key: string): boolean {
  return key.startsWith("run.run.");
}

export type CheckMark = "failed" | "passed" | null;

/**
 * Each check's mark for a failed result, in the test's order: `failed` when every check of its kind failed,
 * `passed` when none of its kind did, `null` when that cannot be told (some of its kind failed, the run did not
 * finish, or a key is one this UI does not know).
 */
export function checkMarks(assertions: readonly { type: string }[], failures: readonly string[]): CheckMark[] {
  const unknown = failures.some((key) => KIND_OF_REASON[key] === undefined);
  if (unknown) return assertions.map(() => null);
  const ofKind = new Map<string, number>();
  for (const a of assertions) ofKind.set(a.type, (ofKind.get(a.type) ?? 0) + 1);
  const failedOfKind = new Map<string, number>();
  for (const key of failures) failedOfKind.set(KIND_OF_REASON[key], (failedOfKind.get(KIND_OF_REASON[key]) ?? 0) + 1);
  return assertions.map((a) => {
    const failed = failedOfKind.get(a.type) ?? 0;
    if (failed === 0) return "passed";
    return failed >= ofKind.get(a.type)! ? "failed" : null;
  });
}
