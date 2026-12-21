// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Step 5: Google and Microsoft sign-in — the one step of first run that may be skipped.
 *
 * **Skipping is the whole of what this screen can do today, and it says so.** Configuring a sign-in
 * provider is `M01.configureSignInProvider` / `testSignInProvider`, and the pinned OpenAPI document
 * publishes neither: `GET /v1/operator/sign-in-settings` reads the settings and there is no
 * operation that writes one. A form here would be a form whose save had nowhere to go, so what is
 * offered is the truth — password sign-in works, this can be added later from the operator console,
 * and the step is skippable by design.
 *
 * `completeSetupStep(5, "skipped")` is the only step the service accepts `skipped` for; every other
 * step answers `setup.step_not_skippable`.
 */
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { useCompleteStep } from "./setup";

export default function SignInStep() {
  const t = useT();
  const completeStep = useCompleteStep();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const skip = async () => {
    setBusy(true);
    setError(null);
    try {
      await completeStep(5, "skipped");
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="text-lg font-semibold">{t("setup.sign_in.title")}</h2>
      <p className="text-sm text-fg-muted">{t("setup.sign_in.body")}</p>
      <p className="text-sm text-fg-muted">{t("setup.sign_in.not_yet")}</p>
      {error && <ApiErrorMessage error={error} />}
      <Button className="w-fit" variant="secondary" busy={busy} busyLabel={t("ds.busy.saving")} onClick={() => void skip()}>
        {t("setup.sign_in.skip")}
      </Button>
    </>
  );
}
