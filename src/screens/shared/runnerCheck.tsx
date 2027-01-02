// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `runRunnerCheck` (M17 section 3, phase 2 Task 9b): what setup step 6 and the operator console
 * both need of the runner check — the call, the result in words, and the one way of drawing it.
 *
 * **The service serves the key, never the text.** M10 resolves each problem into one language;
 * M17 turns the code back into `runner.problem.<code>` so the person's language wins here. A key
 * this catalogue has no words for is still named, by its code, rather than dropped — the same rule
 * as `message_key` on an error (repository rule 10).
 *
 * **A check that could not be made is not a pass, and it is not a failing box either.** 503
 * `platform.unavailable` means nothing about the runner is known, so the previous report is
 * dropped with it: a stale "isolation works" beside a check that never ran is the one outcome that
 * would mislead somebody into finishing an install.
 *
 * **It does not record step 6.** The service does, from the latest check, while setup is open
 * (a pass completes it, anything else puts it back to pending). So a caller inside the wizard
 * re-reads `getSetupStatus` afterwards rather than deciding the step here.
 */
import { useCallback, useState } from "react";
import { CheckCircle2, LoaderCircle, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { i18n as I18n } from "i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { LoadingBar } from "../../ds/patterns/Loading";
import { ThinkingDots } from "../../ds/patterns/ThinkingDots";
import { useT, type Translate } from "../../i18n";

addCatalogue(runnerScreenWords);
import { addCatalogue } from "../../i18n/lazy";
import runnerScreenWords from "../../i18n/lazy/runnerScreen.json";

export type RunnerCheckReport = components["schemas"]["RunnerCheckReport"];
export type RunnerCheckProblem = components["schemas"]["RunnerCheckProblem"];

export interface RunnerCheckRunner {
  /** The last report, or `null` before the first check and after one that could not be made. */
  report: RunnerCheckReport | null;
  /** The last refusal, or `null`. */
  error: ApiErrorBody | null;
  busy: boolean;
  /** Runs the check. Answers the report, or `null` when the check could not be made. */
  run: () => Promise<RunnerCheckReport | null>;
}

export function useRunnerCheck(): RunnerCheckRunner {
  const client = useApi();
  const [report, setReport] = useState<RunnerCheckReport | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async () => {
    setBusy(true);
    try {
      const { data, error: refused } = await client.POST("/v1/setup/runner-check");
      if (!data) throw refused;
      setError(null);
      setReport(data);
      return data;
    } catch (thrown) {
      setReport(null);
      setError(asErrorBody(thrown));
      return null;
    } finally {
      setBusy(false);
    }
  }, [client]);

  return { report, error, busy, run };
}

/**
 * One problem in plain words, from its `message_key`. A key that is not in the catalogue — or one
 * that names a whole branch of it rather than a sentence — falls back to the code, so a runner
 * ahead of this build still says something a person can quote.
 */
export function problemText(problem: RunnerCheckProblem, t: Translate, i18n: I18n): string {
  const text = i18n.exists(problem.message_key) ? i18n.t(problem.message_key) : null;
  return typeof text === "string" && text !== "" ? text : t("runner.check.unknown_problem", { code: problem.code });
}

/**
 * The last check as a person reads it: "isolation works", or every problem in the order the runner
 * found them. State is never colour alone — each badge carries its own icon and its own words.
 *
 * Feedback states (F-015, F-030): pass `busy` while the check runs. A check starts a container and can
 * take a minute or two, so the wait is drawn, not only a dimmed button: the 3 px activity bar and
 * "Checking" with its spinner and dots, in the activity tone (still under reduced motion: the stripes and
 * the word carry it). Wait and result sit in one polite status that stays mounted, so the result is
 * said when it arrives; a refusal stays its own alert, outside it.
 */
export function RunnerCheckResult({ report, error, busy = false }: { report: RunnerCheckReport | null; error: ApiErrorBody | null; busy?: boolean }) {
  const t = useT();
  return (
    <>
      <div role="status" aria-busy={busy || undefined} data-runner-check="" className="grid gap-2 empty:hidden">
        {busy ? (
          <div className="grid gap-stack-xs">
            <LoadingBar className="max-w-sm" />
            <p className="m-0 inline-flex items-center gap-inline-xs text-sm font-medium text-activity">
              <LoaderCircle aria-hidden className="size-icon-sm shrink-0 fb-spin" />
              {t("ds.busy.checking")}
              <ThinkingDots />
            </p>
          </div>
        ) : (
          !error && report !== null && <Outcome report={report} />
        )}
      </div>
      {error && !busy && <ApiErrorMessage error={error} />}
    </>
  );
}

function Outcome({ report }: { report: RunnerCheckReport }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (report.ok) {
    return (
      <Badge tone="ok" icon={CheckCircle2} className="fb-enter w-fit">
        {t("runner.check.ok")}
      </Badge>
    );
  }
  return (
    <div className="fb-enter grid gap-2">
      <Badge tone="danger" icon={XCircle}>
        {t("runner.check.problems_title")}
      </Badge>
      {/* Named with the words above it: the list a screen reader announces and the badge a person
          reads are the same string, so the two cannot drift apart. */}
      <ul aria-label={t("runner.check.problems_title")} className="grid list-disc gap-stack-sm pl-5 text-sm text-fg">
        {report.problems.map((problem, index) => (
          <li key={`${problem.code}-${index}`} data-code={problem.code} className="wrap-anywhere">
            {problemText(problem, t, i18n)}
          </li>
        ))}
      </ul>
    </div>
  );
}
