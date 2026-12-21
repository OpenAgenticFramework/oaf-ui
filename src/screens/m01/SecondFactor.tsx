// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The second-factor challenge: the one screen that finishes a login the service stopped for a code
 * (`completeSecondFactor`, M01 section 3).
 *
 * **It has no path of its own, and that is deliberate.** The attempt it answers lives in the session
 * holder's memory, so an address for this screen would draw a code field for an attempt that a
 * reload has already destroyed — a form whose submit could only ever be refused. It is rendered in
 * place by whichever screen the challenge interrupted: the sign-in form, or the provider callback.
 * Each of those says where a finished or an abandoned challenge goes, because it differs.
 */
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useSessionHolder } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { SignedOutFrame } from "./signed-out";

export default function SecondFactor({ onSignedIn, onStartAgain }: { onSignedIn: () => void; onStartAgain: () => void }) {
  const t = useT();
  const session = useSessionHolder();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await session.completeSecondFactor(code);
      setCode("");
      onSignedIn();
    } catch (thrown) {
      // The code in hand was wrong, or the attempt behind it has gone. Either way it is of no
      // further use, so the field is cleared; whether the attempt survives is the holder's to say.
      setCode("");
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SignedOutFrame title={t("auth.second_factor.title")}>
      {error && <ApiErrorMessage error={error} />}
      <p className="text-sm text-fg-muted">{t("auth.second_factor.body")}</p>
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && code) void submit();
        }}
      >
        <Field label={t("auth.second_factor.code")}>
          {(p) => (
            <Input
              {...p}
              autoComplete="one-time-code"
              inputMode="numeric"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" busy={busy} busyLabel={t("ds.busy.checking")}>
          {t("auth.second_factor.submit")}
        </Button>
      </Form>
      {/* A button rather than a link to the sign-in screen: from the callback that is a different
          address, from the sign-in screen it is the same one, and a link would do nothing there. */}
      <Button variant="link" className="w-fit px-0" onClick={onStartAgain}>
        {t("auth.second_factor.start_again")}
      </Button>
    </SignedOutFrame>
  );
}
