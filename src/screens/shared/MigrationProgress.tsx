// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A move to the current release, in Versions** (oaf-ui#126, decision 20; audit-views 1.14, W12).
 * After the person confirms in the dialog, the move is followed here, above the list of versions:
 *
 * - **Checking**: the first call is on its way.
 * - **Testing**: the tests run on a candidate of the new version. One line per test with its state
 *   (Working, Passed, Failed) and, once it has one, a link to its run. The call is made again every
 *   few seconds (`migrationStore.ts`), and the one that finds them all passed makes the version.
 * - **Failed**: nothing was made. The failing tests are marked, and the reason to go ahead anyway is
 *   asked here, in line, never in a dialog.
 * - **Already current** (oaf-ui#358): "This version is already on the current release.", nothing to do.
 * - **Made**, **missing pieces** or another **refusal**: said here, until the person closes it.
 *
 * One polite live region, mounted empty, says each change of phase. The lines' outcomes come from
 * `results(snapshotId)` when the caller can read them (each answer re-reads them): the outcomes the
 * service recorded on the candidate's snapshot (`snapshot_id`, oaf-ui#138). Without a result a test's
 * state is the service's own answer: no passing outcome yet means Working while the tests run and
 * Failed once they are done.
 */
import { useQuery } from "@tanstack/react-query";
import { ArrowUpCircle, CheckCircle2, CircleCheck, Info, LoaderCircle, XCircle } from "lucide-react";
import { useId, useState } from "react";
import { asErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Banner } from "../../ds/patterns/Banner";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { LoadingBar } from "../../ds/patterns/Loading";
import { ProgressBar } from "../../ds/patterns/ProgressBar";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/migrateGeneration.json";
import { Link } from "../../shell/router";
import { dismissMigration, overrideMigration, retryMigration, useMigration, type MigrationState, type MigrationTestLine } from "./migrationStore";

addCatalogue(words);

const OVERRIDE_REASON_MAX = 500;
const KINDS = new Set(["engine", "setting", "package", "tool", "quick_agent"]);

/** The id of the note a disabled "Move to the current release" points to while a move is under way. */
export function migrationNoteId(target: string): string {
  return `migration-note-${target.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

/** The id of the status line's title: where the focus goes when the button that started the move is gone. */
function migrationTitleId(target: string): string {
  return `migration-title-${target.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

/**
 * Puts the focus on the title of the move's status line above the list and says whether it landed there
 * (`false` while the line is not on the page). The title is focusable from code only, not a tab stop.
 */
export function focusMigrationStatus(target: string): boolean {
  const title = document.getElementById(migrationTitleId(target));
  title?.focus();
  return title !== null && document.activeElement === title;
}

export function MigrationProgress({
  target,
  testNames,
  results,
}: {
  /** `agent:<id>` or `workflow:<id>`, as `startMigration` was given. */
  target: string;
  /** The target's tests, id to name. */
  testNames?(): Promise<ReadonlyMap<string, string>>;
  /** Each test's outcome on the candidate test snapshot `snapshotId`, by test id. */
  results?(snapshotId: string): Promise<ReadonlyMap<string, MigrationTestLine>>;
}) {
  const t = useT();
  const state = useMigration(target);
  return (
    <>
      <p role="status" aria-live="polite" className="sr-only" data-testid="migration-announce">
        {state ? announcement(t, state) : ""}
      </p>
      {state && <Progress key={`${state.version}`} target={target} state={state} testNames={testNames} results={results} />}
    </>
  );
}

function announcement(t: ReturnType<typeof useT>, state: MigrationState): string {
  const version = state.version;
  switch (state.phase) {
    case "checking":
    case "overriding":
      return t("migrate_generation.checking", { version });
    case "testing":
      return t("migrate_generation.announce_testing", { version });
    case "failed":
      return t("migrate_generation.announce_failed", { version });
    case "made":
      return t("migrate_generation.done", { version: state.made, source: version });
    case "missing":
      return t("migrate_generation.announce_missing", { version });
    case "current":
      return t("migrate_generation.announce_current", { version });
    case "error":
      return t("migrate_generation.announce_error", { version });
  }
}

function Progress({
  target,
  state,
  testNames,
  results,
}: {
  target: string;
  state: MigrationState;
  testNames?(): Promise<ReadonlyMap<string, string>>;
  results?(snapshotId: string): Promise<ReadonlyMap<string, MigrationTestLine>>;
}) {
  const t = useT();
  const id = useId();
  const { phase, version, snapshotId } = state;
  const testsShown = phase === "testing" || phase === "failed" || phase === "overriding";
  const names = useQuery({
    queryKey: ["migration-test-names", target, version],
    queryFn: () => testNames!(),
    enabled: testsShown && testNames !== undefined,
    retry: false,
    staleTime: Infinity,
  });
  const outcomes = useQuery({
    queryKey: ["migration-test-results", target, snapshotId, state.reads],
    queryFn: () => results!(snapshotId!),
    enabled: testsShown && results !== undefined && snapshotId !== null,
    retry: false,
    placeholderData: (previous) => previous,
  });
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const noReason = reason.trim() === "";
  const busy = phase === "checking" || phase === "overriding";

  const ids = lineIds(state, names.data);
  const lineOf = (testId: string): MigrationTestLine => {
    // Once the tests are done the service's answer decides passed or failed; while they run, a result
    // read says it sooner. Either way the result gives the run.
    const read = outcomes.data?.get(testId);
    const runId = read?.runId ?? null;
    if (!state.failing.includes(testId)) return { state: "passed", runId };
    if (phase !== "testing") return { state: "failed", runId };
    return { state: read?.state ?? "working", runId };
  };

  const failedTitle = phase === "failed" || phase === "overriding";
  const title = failedTitle
    ? t("migrate_generation.tests_title")
    : phase === "made"
      ? t("migrate_generation.made_title", { version })
      : phase === "current"
        ? t("migrate_generation.current_title", { version })
        : t("migrate_generation.progress_title", { version });

  return (
    <section aria-labelledby={migrationTitleId(target)} className="grid gap-3 border-b border-border pb-4 text-sm" data-testid="migration-progress" data-phase={phase}>
      <h3 id={migrationTitleId(target)} tabIndex={-1} className="text-base font-semibold outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        {title}
      </h3>
      <p id={migrationNoteId(target)} className="sr-only">
        {t("migrate_generation.in_progress", { version })}
      </p>
      {phase === "checking" && (
        // Working, in the activity tone (F-030): the bar and the turning spinner, not grey words alone.
        <div className="grid gap-stack-xs">
          <LoadingBar className="max-w-sm" />
          <p className="inline-flex items-center gap-inline-xs text-activity">
            <LoaderCircle aria-hidden className="size-icon-sm shrink-0 fb-spin" />
            {t("migrate_generation.checking", { version })}
          </p>
        </div>
      )}
      {phase === "testing" && <p>{t("migrate_generation.testing")}</p>}
      {phase === "testing" && ids.length > 0 && (
        // "x of y" as a bar (F-030): the share of the tests that have an outcome on the new release.
        <ProgressBar className="max-w-sm" label={t("migrate_generation.tests_list")} value={ids.filter((testId) => lineOf(testId).state !== "working").length / ids.length} />
      )}
      {failedTitle && <p>{t("migrate_generation.tests_body")}</p>}
      {testsShown && ids.length > 0 && (
        <ul className="grid divide-y divide-border" aria-label={t("migrate_generation.tests_list")} data-testid="migration-tests">
          {ids.map((testId) => {
            const name = names.data?.get(testId) ?? testId;
            const line = lineOf(testId);
            return (
              <li key={testId} className="flex items-start gap-3 py-2 first:pt-0 last:pb-0" data-testid="migration-test">
                <div className="grid min-w-0 flex-1 gap-stack-xs">
                  <span className="break-words font-medium">{name}</span>
                  {line.runId && (
                    <Link
                      href={`/runs/${encodeURIComponent(line.runId)}`}
                      aria-label={`${t("migrate_generation.view_run")}: ${name}`}
                      className="inline-flex min-h-target w-fit items-center text-xs text-accent underline-offset-4 hover:underline"
                    >
                      {t("migrate_generation.view_run")}
                    </Link>
                  )}
                </div>
                <TestState state={line.state} />
              </li>
            );
          })}
        </ul>
      )}
      {phase === "made" && (
        // Done, in the success look (F-040): the check draws once beside the words.
        <p className="flex items-start gap-inline-xs">
          <DrawIcon icon={CircleCheck} className="mt-0.5 size-icon-sm shrink-0 text-success" />
          {t("migrate_generation.done", { version: state.made, source: version })}
        </p>
      )}
      {phase === "missing" && state.missing && (
        // Blocked, not failed (F-067, F-091): this release lacks parts the version needs.
        <Banner tone="blocked" title={t("migrate_generation.missing_title")}>
          <ul className="grid list-disc gap-1 pl-5" aria-label={t("migrate_generation.missing_title")}>
            {state.missing.map((gap, n) => (
              <li key={`${gap.kind}:${gap.name}:${n}`}>
                {t(`migrate_generation.missing.${KINDS.has(gap.kind) ? gap.kind : "other"}`, { name: gap.name })}
                {gap.detail && <span className="block text-xs text-fg-muted">{gap.detail}</span>}
              </li>
            ))}
          </ul>
        </Banner>
      )}
      {phase === "current" && (
        // Nothing to do, not a failure (oaf-ui#358): the version is on the release the server runs.
        <p className="flex items-start gap-inline-xs">
          <Info aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-fg-muted" />
          {t("migrate_generation.already_current")}
        </p>
      )}
      {state.error && <ApiErrorMessage error={state.error} />}
      {outcomes.isError && <ApiErrorMessage error={asErrorBody(outcomes.error)} />}
      {failedTitle && (
        <form
          className="grid gap-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (!noReason && !busy) overrideMigration(target, reason.trim());
          }}
        >
          <Field
            label={t("migrate_generation.override_reason")}
            description={t("migrate_generation.override_reason_hint")}
            error={tried && noReason ? t("migrate_generation.override_reason_required") : undefined}
            announceError
          >
            {(p) => <Textarea {...p} rows={3} maxLength={OVERRIDE_REASON_MAX} required value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="danger" size="sm" busy={phase === "overriding"} busyLabel={t("ds.busy.working")}>
              <ArrowUpCircle aria-hidden />
              {t("migrate_generation.move_anyway")}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => dismissMigration(target)} disabledReason={busy ? t("ds.disabled.busy") : undefined}>
              {t("ds.cancel")}
            </Button>
          </div>
        </form>
      )}
      {phase === "testing" && (
        <div className="grid gap-1">
          <Button variant="secondary" size="sm" className="justify-self-start" aria-describedby={`${id}-stop`} onClick={() => dismissMigration(target)}>
            {t("migrate_generation.stop_waiting")}
          </Button>
          <p id={`${id}-stop`} className="text-xs text-fg-muted">
            {t("migrate_generation.stop_waiting_hint")}
          </p>
        </div>
      )}
      {(phase === "made" || phase === "missing" || phase === "current" || phase === "error") && (
        <div className="flex flex-wrap gap-2">
          {phase === "error" && (
            <Button size="sm" variant="secondary" onClick={() => retryMigration(target)}>
              {t("migrate_generation.try_again")}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => dismissMigration(target)}>
            {t("ds.close")}
          </Button>
        </div>
      )}
    </section>
  );
}

/** The tests to list: every test the target has, else those the service named. */
function lineIds(state: MigrationState, names: ReadonlyMap<string, string> | undefined): string[] {
  const known = names ? [...names.keys()] : [];
  return [...known, ...state.failing.filter((id) => !names?.has(id))];
}

function TestState({ state }: { state: MigrationTestLine["state"] }) {
  const t = useT();
  if (state === "working")
    return (
      <Badge tone="activity" icon={LoaderCircle}>
        {t("migrate_generation.test_working")}
      </Badge>
    );
  return state === "passed" ? (
    <Badge tone="ok" icon={CheckCircle2}>
      {t("migrate_generation.test_passed")}
    </Badge>
  ) : (
    <Badge tone="danger" icon={XCircle}>
      {t("migrate_generation.test_failed")}
    </Badge>
  );
}
