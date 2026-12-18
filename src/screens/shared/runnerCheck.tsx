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
import { CheckCircle2, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { i18n as I18n } from "i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { useT, type Translate } from "../../i18n";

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
 */
export function RunnerCheckResult({ report, error }: { report: RunnerCheckReport | null; error: ApiErrorBody | null }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (error) return <ApiErrorMessage error={error} />;
  if (report === null) return null;
  if (report.ok) {
    return (
      <Badge tone="ok" icon={CheckCircle2}>
        {t("runner.check.ok")}
      </Badge>
    );
  }
  return (
    <div className="grid gap-2">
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
