// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * How a move to the current release answers (M06 and M08 *Amendments (2026-12-10,
 * OpenAgenticFramework#35)*, `migrateAgentGeneration` and `migrateWorkflowGeneration`), read the same
 * way by the confirm dialog's callers and by Versions (`migrationStore.ts`):
 *
 * - **Made**: the new version's number.
 * - **Refused for missing pieces** (`*.migration_refused`): the service ran every check before it
 *   answered, so `details.missing` lists every gap. Nothing was made.
 * - **Already current** (`request.validation` with `details.field = "target_generation"`): the version is
 *   already on the current release, or newer than the target, so the service has nothing to move
 *   (oaf-ui#358). Not a failure: said plainly, nothing was made.
 * - **Tests running** (`*.tests_failed` with `details.tests_started` or `details.tests_pending`): the
 *   first call on a target with tests starts them on a candidate of the new version, later calls say
 *   they are still pending. Not a failure.
 * - **Tests failed** (`*.tests_failed` without either): some tests ran and failed on the candidate.
 *   The person may go ahead with a reason, kept with the failing test ids.
 */
import type { ApiErrorBody } from "../../api/errors";

/** One gap `*.migration_refused` names (M06 point 1): what is missing in the target. */
export interface MissingPiece {
  kind: string;
  name: string;
  detail?: string;
}

/** What a migrate call answers: the new version's number, or the refusal. */
export type MigrateOutcome = { version: number } | { refused: ApiErrorBody };

const MIGRATION_REFUSED = new Set(["agent.migration_refused", "workflow.migration_refused"]);
const TESTS_FAILED = new Set(["agent.tests_failed", "workflow.tests_failed"]);

/** The gaps a `*.migration_refused` refusal lists, or `null` for any other answer. */
export function missingOf(error: ApiErrorBody | null): MissingPiece[] | null {
  if (!error || !MIGRATION_REFUSED.has(error.error.code)) return null;
  const listed = (error.error.details as Record<string, unknown> | undefined)?.missing;
  if (!Array.isArray(listed)) return [];
  return listed.flatMap((item): MissingPiece[] => {
    if (!item || typeof item !== "object") return [];
    const { kind, name, detail } = item as Record<string, unknown>;
    if (typeof kind !== "string" || typeof name !== "string") return [];
    return [{ kind, name, ...(typeof detail === "string" && detail !== "" ? { detail } : {}) }];
  });
}

/** The test ids a `*.tests_failed` refusal names (no passing outcome yet), or `null` for any other answer. */
export function failingOf(error: ApiErrorBody | null): string[] | null {
  if (!error || !TESTS_FAILED.has(error.error.code)) return null;
  const ids = (error.error.details as Record<string, unknown> | undefined)?.failing_tests;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
}

/**
 * Whether a `*.tests_failed` refusal says the candidate's tests have no outcome yet: `tests_started` on
 * the call that started them, `tests_pending` on any call while they still run.
 */
export function testsStartedOf(error: ApiErrorBody | null): boolean {
  if (!error || !TESTS_FAILED.has(error.error.code)) return false;
  const details = error.error.details as Record<string, unknown> | undefined;
  return details?.tests_started === true || details?.tests_pending === true;
}

/**
 * Whether a refusal says the version is already on the current release: the move route answers a target
 * that is the same as, or older than, the version's own with `request.validation` and
 * `details.field = "target_generation"`.
 */
export function alreadyCurrentOf(error: ApiErrorBody | null): boolean {
  if (!error || error.error.code !== "request.validation") return false;
  return (error.error.details as Record<string, unknown> | undefined)?.field === "target_generation";
}
