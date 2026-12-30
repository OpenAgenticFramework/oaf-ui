// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The code prompt that answers `auth.step_up_required` (ADR 0009 point 8). Mounted once wherever a
 * signed-in person can be asked for a recent second factor: inside `AppShell`, and in the setup
 * wizard, which is drawn outside the shell (oaf-ui#265). Only one should be mounted at a time: the
 * session holder keeps a single prompter, and the last one mounted answers.
 */
import { useEffect, useState } from "react";
import { useSessionHolder } from "../api/react";
import { Button } from "../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../ds/components/dialog";
import { Field, Form } from "../ds/components/form";
import { Input } from "../ds/components/input";
import { ApiErrorMessage } from "../ds/patterns/ApiErrorMessage";
import { useT } from "../i18n";

/** Answers `auth.step_up_required` for every call (ADR 0009 point 8): ask for the code, then retry. */
export function StepUpPrompt() {
  const t = useT();
  const session = useSessionHolder();
  const [pending, setPending] = useState<((code: string | null) => void) | null>(null);
  const [code, setCode] = useState("");
  const [retry, setRetry] = useState(false);
  // The code was sent and the service is checking it: the dialog stays, its Confirm busy, until the
  // holder asks again (a wrong code) or the step-up is over (accepted, or refused for another reason).
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    session.setStepUpPrompter(
      ({ retry }) =>
        new Promise<string | null>((resolve) => {
          setCode("");
          setRetry(retry);
          setChecking(false);
          setPending(() => resolve);
        }),
    );
    const off = session.subscribe((e) => {
      if (e.state !== "step_up") setChecking(false);
    });
    return () => {
      off();
      session.setStepUpPrompter(null);
    };
  }, [session]);

  const finish = (value: string | null) => {
    pending?.(value);
    setPending(null);
    setChecking(value !== null);
  };
  // The holder asks again after a wrong code; say so on the second ask.
  const wrongCode = {
    error: { code: "auth.second_factor_invalid", message: "", message_key: "errors.auth.second_factor_invalid", details: {}, request_id: "" },
  };

  return (
    <Dialog open={pending !== null || checking} onOpenChange={(open) => !open && finish(null)}>
      <DialogContent>
        <DialogTitle>{t("ds.step_up.title")}</DialogTitle>
        <DialogDescription>{t("ds.step_up.body")}</DialogDescription>
        {retry && <ApiErrorMessage error={wrongCode} />}
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim() && pending) finish(code.trim());
          }}
        >
          <Field label={t("ds.step_up.code")}>
            {(p) => <Input {...p} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" autoFocus />}
          </Field>
          <DialogFooter>
            <Button variant="secondary" onClick={() => finish(null)}>
              {t("ds.cancel")}
            </Button>
            <Button type="submit" busy={checking} busyLabel={t("ds.busy.checking")}>
              {t("ds.step_up.submit")}
            </Button>
          </DialogFooter>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
