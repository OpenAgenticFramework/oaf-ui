// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Operator console → Platform health: the isolation check** (M17 section 3, P2-9b). Only there
 * (oaf-ui#109, one place for each thing); Maintenance links to it.
 *
 * The same `runRunnerCheck` setup step 6 runs, offered to the operator afterwards — after a change
 * to the Docker host, a firewall rule or the box image, this is how they find out whether runs are
 * still isolated without reinstalling anything.
 *
 * **After setup it changes no step** (phase 2 plan ruling G22). The service records step 6 only
 * while setup is open, so nothing here invalidates the setup status or claims to have moved the
 * install along.
 *
 * **There is no read.** `runRunnerCheck` is the only operation: no result is stored, so until
 * somebody runs one there is nothing to show, and that is the empty state rather than an error.
 * It starts containers, so it is never run on arrival.
 */
import { Button } from "../../ds/components/button";
import { LoadingBar } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { RunnerCheckResult, useRunnerCheck } from "../shared/runnerCheck";

export function RunnerCheck() {
  const t = useT();
  const check = useRunnerCheck();
  const ran = check.report !== null || check.error !== null;
  return (
    <section className="relative grid gap-4 overflow-hidden rounded-lg border border-border bg-surface p-4" aria-labelledby="runner-check-title" aria-busy={check.busy || undefined}>
      {/* A one to two minute wait: the activity bar on the section's top edge while it runs (F-015). */}
      {check.busy && <LoadingBar edge />}
      <h2 id="runner-check-title" className="text-base font-semibold">
        {t("operator.runner_check.title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("operator.runner_check.intro")}</p>
      {!ran && !check.busy && <p className="text-sm text-fg-muted">{t("operator.runner_check.not_run")}</p>}
      {check.busy && <p className="text-sm text-fg-muted">{t("runner.check.takes_time")}</p>}
      <RunnerCheckResult report={check.report} error={check.error} />
      {/* Mounted always, so the outcome is said once when it arrives; the badge above is what the eye reads.
          A failed call is said by its own alert. */}
      <p role="status" className="sr-only" data-testid="runner-check-said">
        {check.busy || check.error ? "" : check.report ? t(check.report.ok ? "runner.check.ok" : "runner.check.problems_title") : ""}
      </p>
      <Button className="w-fit" variant="secondary" busy={check.busy} busyLabel={t("ds.busy.checking")} onClick={() => void check.run()}>
        {ran ? t("runner.check.run_again") : t("runner.check.run")}
      </Button>
    </section>
  );
}
