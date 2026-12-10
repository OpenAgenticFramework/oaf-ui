// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Move a published version to the current release** (M06 and M08 *Amendments (2026-12-10,
 * OpenAgenticFramework#35)*, `migrateAgentGeneration` and `migrateWorkflowGeneration`).
 *
 * An upgrade never changes a published version: it keeps the engine and the platform tools of the
 * release it was frozen against. This dialog is the one way a person moves it forward. It asks first,
 * saying what happens: a new version is made from this one and becomes live, and this one is not
 * changed and keeps running. Then it shows one of three outcomes:
 *
 * - **Made**: the new version's number.
 * - **Refused for missing pieces** (`*.migration_refused`): the service ran every check before it
 *   answered, so `details.missing` lists every gap, and each is said in words by its `kind`. Nothing
 *   was made.
 * - **Tests running** (`*.tests_failed` with `details.tests_started` or `details.tests_pending`): the
 *   first call on a target with tests starts them on a candidate of the new version, and later calls
 *   say they are still pending. That is not a failure: the dialog says they
 *   are running and offers to try again, which reads their outcome.
 * - **Tests failed** (`*.tests_failed` without either): the tests ran against the new
 *   definition and some failed. As for publish, the person may go ahead with a reason, which is kept
 *   with the failing test ids.
 *
 * Any other refusal is shown by its key. The target is always the current release: the request names
 * no `target_generation`, and there is no tenant read of the stored generations to pick another.
 *
 * Loaded on demand from `MigrateVersionAction` (`LiveVersion.tsx`), with its own words.
 */
import { ArrowUpCircle } from "lucide-react";
import { useState } from "react";
import type { ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/migrateGeneration.json";

addCatalogue(words);

export const OVERRIDE_REASON_MAX = 500;

/** One gap `*.migration_refused` names (M06 point 1): what is missing in the target. */
export interface MissingPiece {
  kind: string;
  name: string;
  detail?: string;
}

/** The two refusals this dialog reads, by their exact codes (M06 and M08 section 5). */
const MIGRATION_REFUSED = new Set(["agent.migration_refused", "workflow.migration_refused"]);
const TESTS_FAILED = new Set(["agent.tests_failed", "workflow.tests_failed"]);

const KINDS = new Set(["engine", "setting", "package", "tool", "quick_agent"]);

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

/** The failing test ids a `*.tests_failed` refusal names, or `null` for any other answer. */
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

/** What a migrate call answers: the new version's number, or the refusal. */
export type MigrateOutcome = { version: number } | { refused: ApiErrorBody };

export default function MigrateGenerationDialog({
  version,
  migrate,
  testNames,
  onClose,
}: {
  version: number;
  /** Calls the migration; `reason` is `null` unless the person overrides failing tests. */
  migrate(reason: string | null): Promise<MigrateOutcome>;
  /** Reads test names by id, asked once tests fail; an id is shown for any name it lacks. */
  testNames?(): Promise<ReadonlyMap<string, string>>;
  onClose(): void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<number | null>(null);
  const [missing, setMissing] = useState<MissingPiece[] | null>(null);
  const [failing, setFailing] = useState<string[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const noReason = reason.trim() === "";

  const run = async (override: string | null) => {
    setBusy(true);
    setError(null);
    const outcome = await migrate(override);
    setBusy(false);
    setTesting(false);
    if ("version" in outcome) {
      setMissing(null);
      setFailing(null);
      setMade(outcome.version);
      return;
    }
    const gaps = missingOf(outcome.refused);
    const ids = override === null ? failingOf(outcome.refused) : null;
    if (gaps !== null) setMissing(gaps);
    else if (testsStartedOf(outcome.refused)) setTesting(true);
    else if (ids !== null) {
      setFailing(ids);
      if (testNames && ids.length > 0) void testNames().then(setNames, () => undefined);
    }
    else setError(outcome.refused);
  };

  const overrideAndRun = () => {
    setTried(true);
    if (!noReason) void run(reason.trim());
  };

  const close = () => !busy && onClose();

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent>
        <DialogTitle>{failing !== null ? t("migrate_generation.tests_title") : t("migrate_generation.title", { version })}</DialogTitle>
        {made !== null ? (
          <p role="status" className="text-sm">
            {t("migrate_generation.done", { version: made, source: version })}
          </p>
        ) : testing ? (
          <p role="status" className="text-sm">
            {t("migrate_generation.tests_running")}
          </p>
        ) : failing !== null ? (
          <>
            <DialogDescription>{t("migrate_generation.tests_body")}</DialogDescription>
            <div className="grid gap-1">
              <h3 className="text-sm font-medium">{t("migrate_generation.failing_tests")}</h3>
              <ul className="grid list-disc gap-1 pl-5 text-sm" aria-label={t("migrate_generation.failing_tests")}>
                {failing.map((id) => (
                  <li key={id}>{names.get(id) ?? id}</li>
                ))}
              </ul>
            </div>
            <Field
              label={t("migrate_generation.override_reason")}
              description={t("migrate_generation.override_reason_hint")}
              error={tried && noReason ? t("migrate_generation.override_reason_required") : undefined}
            >
              {(p) => <Textarea {...p} rows={3} maxLength={OVERRIDE_REASON_MAX} required value={reason} onChange={(e) => setReason(e.target.value)} />}
            </Field>
          </>
        ) : (
          <DialogDescription>{t("migrate_generation.body", { version })}</DialogDescription>
        )}
        {missing !== null && (
          <div role="alert" className="grid gap-1 rounded-md border border-danger bg-surface px-3 py-2 text-sm">
            <p className="font-medium text-danger">{t("migrate_generation.missing_title")}</p>
            <ul className="grid list-disc gap-1 pl-5" aria-label={t("migrate_generation.missing_title")}>
              {missing.map((gap, n) => (
                <li key={`${gap.kind}:${gap.name}:${n}`}>
                  {t(`migrate_generation.missing.${KINDS.has(gap.kind) ? gap.kind : "other"}`, { name: gap.name })}
                  {gap.detail && <span className="block text-xs text-fg-muted">{gap.detail}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          {made !== null ? (
            <Button onClick={onClose}>{t("ds.close")}</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={close} disabled={busy}>
                {t("ds.cancel")}
              </Button>
              {testing ? (
                <Button onClick={() => void run(null)} disabled={busy}>
                  <ArrowUpCircle aria-hidden />
                  {t("migrate_generation.try_again")}
                </Button>
              ) : failing !== null ? (
                <Button variant="danger" onClick={overrideAndRun} disabled={busy}>
                  <ArrowUpCircle aria-hidden />
                  {t("migrate_generation.move_anyway")}
                </Button>
              ) : (
                missing === null && (
                  <Button onClick={() => void run(null)} disabled={busy}>
                    <ArrowUpCircle aria-hidden />
                    {t("migrate_generation.confirm")}
                  </Button>
                )
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
