// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Step 6: the runner check — start a test box and prove isolation works (M17 section 3, P2-9b).
 *
 * **Nothing here records the step.** `runRunnerCheck` does that itself, from the latest check,
 * while setup is open: a pass completes step 6, a failure or a check that could not be made puts
 * it back to pending. So this screen runs the check and then **re-reads `getSetupStatus`**, which
 * is where the wizard's place comes from (see `setup.ts`) — a screen that moved itself on would be
 * a second source of truth, and the one a reload survives is the server's.
 *
 * **The check is started by a person, never on arrival.** It starts two containers and probes each
 * guarantee with a bounded connect, so the service waits up to two minutes for it. A check that
 * ran every time this step was drawn would fire again on every reload, and on the re-read this
 * screen makes straight after one. The one exception is also a person's act: a Finish the server
 * refused because step 6 had gone back to pending (a later check failed elsewhere). The wizard
 * lands here with that refusal, and the check runs **once for it**, so the step shows what is
 * wrong now rather than a bare button.
 *
 * **Setup cannot finish until it passes** (oaf-api#384): `finishSetup` now requires step 6, so the
 * wizard stops here rather than offering a finish the server would refuse.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ApiErrorBody } from "../../api/errors";
import { LoaderCircle } from "lucide-react";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runnerScreenWords from "../../i18n/lazy/runnerScreen.json";
import setupScreenWords from "../../i18n/lazy/setupScreen.json";
import { RunnerCheckResult, useRunnerCheck } from "../shared/runnerCheck";
import { SETUP_KEY } from "./setup";

addCatalogue(runnerScreenWords);
addCatalogue(setupScreenWords);

export default function RunnerStep({ finishRefusal = null }: { finishRefusal?: ApiErrorBody | null }) {
  const t = useT();
  const queryClient = useQueryClient();
  const check = useRunnerCheck();
  const { run } = check;
  // Only to choose the button's words: "run it" before the first check, "run it again" after one.
  const [ran, setRan] = useState(false);

  const runCheck = useCallback(async () => {
    await run();
    setRan(true);
    // Whatever the answer was, step 6 may have moved — and on a pass the wizard's next step is the
    // finish. The status is re-read rather than guessed at.
    await queryClient.invalidateQueries({ queryKey: SETUP_KEY });
  }, [run, queryClient]);

  // Once per refusal, never per draw: StrictMode's second effect, and a re-render that hands the
  // same refusal back, must not start a second check.
  const ranFor = useRef<ApiErrorBody | null>(null);
  useEffect(() => {
    if (finishRefusal === null || ranFor.current === finishRefusal) return;
    ranFor.current = finishRefusal;
    void runCheck();
  }, [finishRefusal, runCheck]);

  const failed = check.report !== null && !check.report.ok;
  return (
    <>
      <h2 className="text-lg font-semibold">{t("setup.runner.title")}</h2>
      <p className="text-sm text-fg-muted">{t("setup.runner.body")}</p>
      <p className="text-sm text-fg-muted">{t("setup.runner.required")}</p>
      {finishRefusal && (
        <div className="grid gap-2">
          <ApiErrorMessage error={finishRefusal} />
          <p className="text-sm text-fg-muted">{t("setup.runner.finish_refused")}</p>
        </div>
      )}
      {/* The check under way: the activity spinner beside its words, a polite status. */}
      <p role="status" data-testid="runner-checking" className="m-0 inline-flex items-start gap-inline-xs text-sm text-fg-muted">
        {check.busy && (
          <>
            <LoaderCircle aria-hidden className="mt-0.5 size-icon-sm shrink-0 fb-spin text-activity" />
            {t("runner.check.takes_time")}
          </>
        )}
      </p>
      <RunnerCheckResult report={check.report} error={check.error} />
      {failed && <p className="text-sm text-fg-muted">{t("setup.runner.failed")}</p>}
      <Button className="w-fit" busy={check.busy} busyLabel={t("runner.check.checking")} onClick={() => void runCheck()}>
        {ran ? t("runner.check.run_again") : t("runner.check.run")}
      </Button>
    </>
  );
}
