// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The code prompt that answers `auth.step_up_required` (ADR 0009 point 8). Mounted once wherever a
 * signed-in person can be asked for a recent second factor: inside `AppShell`, and in the setup
 * wizard, which is drawn outside the shell (oaf-ui#265). Only one should be mounted at a time: the
 * session holder keeps a single prompter, and the last one mounted answers.
 */
import { useEffect, useRef, useState } from "react";
import { useSessionHolder } from "../api/react";
import { Button } from "../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../ds/components/dialog";
import { Field, Form } from "../ds/components/form";
import { Input } from "../ds/components/input";
import { ApiErrorMessage } from "../ds/patterns/ApiErrorMessage";
import { returnFocusIfLost } from "../ds/returnFocus";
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
  // The ask still waiting for an answer, outside React's state so that unmounting can settle it.
  const waiting = useRef<((code: string | null) => void) | null>(null);
  // What had the focus when the code was asked for: it gets it back when the dialog closes.
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    session.setStepUpPrompter(
      ({ retry }) =>
        new Promise<string | null>((resolve) => {
          const at = document.activeElement;
          if (!retry && at instanceof HTMLElement && at !== document.body && !at.closest('[role="dialog"]')) opener.current = at;
          waiting.current = resolve;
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
      // Unmounted while asking (the wizard left for Home, say): answer as a Cancel does, so the session's
      // step-up ends and a later refusal can ask again through whichever prompt is mounted then.
      waiting.current?.(null);
      waiting.current = null;
    };
  }, [session]);

  const finish = (value: string | null) => {
    pending?.(value);
    waiting.current = null;
    setPending(null);
    setChecking(value !== null);
  };
  // A code is being checked: the session will retry the refused call if it is accepted, so the dialog
  // cannot be dismissed as if nothing were sent. Cancel says why; Escape, a click outside and × wait.
  const dismiss = () => {
    if (!checking) finish(null);
  };
  // The holder asks again after a wrong code; say so on the second ask.
  const wrongCode = {
    error: { code: "auth.second_factor_invalid", message: "", message_key: "errors.auth.second_factor_invalid", details: {}, request_id: "" },
  };

  return (
    <Dialog open={pending !== null || checking} onOpenChange={(open) => !open && dismiss()}>
      <DialogContent
        closable={!checking}
        onEscapeKeyDown={(e) => checking && e.preventDefault()}
        onInteractOutside={(e) => checking && e.preventDefault()}
        onCloseAutoFocus={(e) => {
          // Back to what asked (a step's button). When the refusal took that away, the screen that replaced it
          // may already have placed the focus; only a focus left on the body goes to the page's heading.
          e.preventDefault();
          const back = opener.current;
          opener.current = null;
          if (back?.isConnected && !back.matches(":disabled")) back.focus();
          else returnFocusIfLost(() => null);
        }}
      >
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
            {(p) => (
              <Input
                {...p}
                className="h-control-lg"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
              />
            )}
          </Field>
          <DialogFooter>
            <Button variant="secondary" disabledReason={checking ? t("ds.step_up.wait") : undefined} onClick={dismiss}>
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
