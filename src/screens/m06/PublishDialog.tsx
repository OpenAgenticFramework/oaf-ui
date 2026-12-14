// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Publish with failing tests** (oaf-ui#18; design 6.8, oaf-api#491): when publish answers
 * `agent.tests_failed`, this dialog says so in the contract's words, lists the failing tests by name
 * (`details.failing_tests`, ids read against `listAgentTests`), and offers to publish anyway.
 *
 * **The override asks for a reason**, required and at most 500 characters, as the service's
 * `override_failing_tests.reason` is; the publish that goes ahead is audited with it and the failing
 * test ids. A refusal of the override itself is shown here by its key and the dialog stays open.
 */
import { Rocket } from "lucide-react";
import { useState } from "react";
import type { ApiErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { useAgentTests } from "./agentTests";
import { addCatalogue } from "../../i18n/lazy";
import agentTestsWords from "../../i18n/lazy/agentTests.json";

addCatalogue(agentTestsWords);

/** The failing test ids a `agent.tests_failed` refusal names, or `null` for any other refusal. */
export function failingTestsOf(error: ApiErrorBody | null): string[] | null {
  if (error?.error.code !== "agent.tests_failed") return null;
  const ids = error.error.details?.failing_tests;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
}

export const OVERRIDE_REASON_MAX = 500;

export function PublishDialog({
  agentId,
  failing,
  onOverride,
  onClose,
}: {
  agentId: string;
  failing: string[];
  /** Publishes over the failing tests with `reason`; answers the refusal, or `null` once published. */
  onOverride(reason: string): Promise<ApiErrorBody | null>;
  onClose(): void;
}) {
  const t = useT();
  const tests = useAgentTests(agentId);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const names = new Map((tests.data ?? []).map((test) => [test.id, test.name]));
  const missing = reason.trim() === "";

  const confirm = async () => {
    setTried(true);
    if (missing) return;
    setBusy(true);
    setError(null);
    const refused = await onOverride(reason.trim());
    setBusy(false);
    if (refused) setError(refused);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{t("agents.tests.publish_title")}</DialogTitle>
        <DialogDescription>{t("errors.agent.tests_failed")}</DialogDescription>
        <div className="grid gap-1">
          <h3 className="text-sm font-medium">{t("agents.tests.failing_tests")}</h3>
          <ul className="grid list-disc gap-1 pl-5 text-sm" aria-label={t("agents.tests.failing_tests")}>
            {failing.map((testId) => (
              <li key={testId}>{names.get(testId) ?? testId}</li>
            ))}
          </ul>
        </div>
        <Field
          label={t("agents.tests.override_reason")}
          description={t("agents.tests.override_reason_hint")}
          error={tried && missing ? t("agents.tests.override_reason_required") : undefined}
        >
          {(p) => <Textarea {...p} rows={3} maxLength={OVERRIDE_REASON_MAX} required value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("ds.cancel")}
          </Button>
          <Button variant="danger" onClick={() => void confirm()} disabled={busy}>
            <Rocket aria-hidden />
            {t("agents.tests.publish_anyway")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
