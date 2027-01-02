// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Publish asks once** (oaf-ui#145, N6; decision 8, as the builder's publish card): the agent page's
 * Publish opens this short step, which says what gets published and is confirmed once. It is a
 * confirmation, the kind of dialog decision 20 keeps (no run, trace or diagram in it).
 *
 * - **What gets published**: a first publish makes version 1; a next one names the draft's fields
 *   that differ from the live version (`publishChanges`, read against `getAgentVersion`), or says
 *   that settings not listed differ when only the service's `unpublished_changes` tells.
 * - **The tools it may use**, by their catalogue name; a tool that acts outside OAF carries "Needs
 *   approval", or "Acts without asking" when its approval is off.
 *
 * **Publish with failing tests** (oaf-ui#18; design 6.8, oaf-api#491) stays in this same dialog:
 * when publish answers `agent.tests_failed`, the step turns into the contract's words, the failing
 * tests by name (`details.failing_tests`, ids read against `listAgentTests`) and a required reason
 * (at most 500 characters, as `override_failing_tests.reason`), never a second dialog. Any other
 * refusal is shown here by its key and the dialog stays open.
 *
 * **It opens on Publish** (user decision on oaf-ui#155, HIG `alerts.md`), so Enter confirms what the person
 * chose, as the workflow's publish step does.
 */
import { Rocket } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ApiErrorBody } from "../../api/errors";
import { hasUnpublishedChanges } from "../../api/liveVersion";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, useFormErrors } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Banner } from "../../ds/patterns/Banner";
import { ErrorSummary } from "../../ds/patterns/ErrorSummary";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { fieldLabel } from "../m15/ChangeDiff";
import { ActivityLine } from "./ActivityLine";
import { useAgentTests } from "./agentTests";
import { useAgentVersion } from "./agentVersion";
import type { Agent } from "./agents";
import { useTools } from "./catalogue";
import { publishChanges } from "./publishChanges";
import { addCatalogue } from "../../i18n/lazy";
import agentTestsWords from "../../i18n/lazy/agentTests.json";
import publishStepWords from "../../i18n/lazy/publishStep.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";

addCatalogue(agentTestsWords);
addCatalogue(publishStepWords);
addCatalogue(agentsScreenWords);

/** The failing test ids a `agent.tests_failed` refusal names, or `null` for any other refusal. */
export function failingTestsOf(error: ApiErrorBody | null): string[] | null {
  if (error?.error.code !== "agent.tests_failed") return null;
  const ids = error.error.details?.failing_tests;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
}

export const OVERRIDE_REASON_MAX = 500;

export function PublishDialog({
  agent,
  failing,
  error,
  busy,
  onConfirm,
  onOverride,
  onClose,
  onClosed,
}: {
  agent: Agent;
  /** The failing tests a publish was refused for, or `null` while the step only asks to confirm. */
  failing: string[] | null;
  /** The last refusal, shown in the dialog (a failing-tests one is shown as `failing`). */
  error: ApiErrorBody | null;
  busy: boolean;
  /** Publishes what the step shows. */
  onConfirm(): void;
  /** Publishes over the failing tests with `reason`. */
  onOverride(reason: string): void;
  onClose(): void;
  /** Once the step is gone and its focus trap has let go: where the focus goes now (the caller's opener). */
  onClosed?(): void;
}) {
  const t = useT();
  const [reason, setReason] = useState("");
  const confirm = useRef<HTMLButtonElement>(null);
  const missing = reason.trim() === "";
  // Validation B: said on Publish anyway, then on leaving the field; one problem takes focus to its field.
  const form = useFormErrors<"reason">(() => ({ reason: missing ? t("agents.tests.override_reason_required") : undefined }));

  const override = () => {
    if (form.submit()) onOverride(reason.trim());
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        data-testid="publish-step"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          confirm.current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          if (!onClosed) return;
          e.preventDefault();
          onClosed();
        }}
      >
        {failing === null ? (
          <>
            <DialogTitle>{t("agents.publish_step.title", { name: agent.name })}</DialogTitle>
            <WhatGetsPublished agent={agent} />
          </>
        ) : (
          <>
            <DialogTitle>{t("agents.tests.publish_title")}</DialogTitle>
            {/* The refusal is an error, said once as it arrives: the danger notice, inside the description. */}
            <DialogDescription asChild className="text-fg">
              <div>
                <Banner tone="danger" urgent data-testid="publish-refused" title={t("errors.agent.tests_failed")} />
              </div>
            </DialogDescription>
            <FailingTests agentId={agent.id} failing={failing} />
            <ErrorSummary {...form.summary} />
            <Field
              id={form.fieldId("reason")}
              label={t("agents.tests.override_reason")}
              description={t("agents.tests.override_reason_hint")}
              error={form.errors.reason}
              announceError={form.announceFields}
            >
              {(p) => <Textarea {...p} rows={3} maxLength={OVERRIDE_REASON_MAX} required value={reason} onBlur={() => form.blur("reason")} onChange={(e) => setReason(e.target.value)} />}
            </Field>
          </>
        )}
        {error && <ApiErrorMessage error={error} />}
        <DialogFooter>
          {/* Held only while the publish runs; the busy button beside it says why. */}
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("ds.cancel")}
          </Button>
          {failing === null ? (
            <Button ref={confirm} onClick={onConfirm} busy={busy} busyLabel={t("ds.busy.publishing")}>
              <Rocket aria-hidden />
              {t("agents.publish_step.confirm")}
            </Button>
          ) : (
            <Button onClick={override} busy={busy} busyLabel={t("ds.busy.publishing")}>
              <Rocket aria-hidden />
              {t("agents.tests.publish_anyway")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** What the publish makes live: version 1, or the changes since the live version; and the tools. */
function WhatGetsPublished({ agent }: { agent: Agent }) {
  const t = useT();
  const { i18n } = useTranslation();
  const live = agent.state === "published" ? agent.current_version : null;
  const version = useAgentVersion(agent.id, live);
  const tools = useTools(agent.tools.length > 0);
  const catalogue = new Map((tools.data ?? []).map((tool) => [tool.tool_id, tool]));
  const changes = version.data ? publishChanges(agent, version.data.definition) : [];
  const heading = "text-sm font-medium";

  return (
    <>
      <DialogDescription>{live == null ? t("agents.publish_step.first") : t("agents.publish_step.next", { version: live })}</DialogDescription>
      {live != null && (
        <section className="grid gap-1" aria-labelledby="publish-step-changes">
          <h3 id="publish-step-changes" className={heading}>
            {t("agents.publish_step.changes", { version: live })}
          </h3>
          {version.isPending ? (
            <ActivityLine gerund={false} className="text-sm">
              {t("agents.publish_step.changes_loading")}
            </ActivityLine>
          ) : version.isError ? (
            <p className="text-sm text-fg-muted">{t("agents.publish_step.changes_unread")}</p>
          ) : (
            <>
              {changes.length > 0 && (
                <ul className="grid list-disc gap-1 pl-5 text-sm" aria-labelledby="publish-step-changes" data-testid="publish-changes">
                  {changes.map((field) => (
                    <li key={field}>{label(field, t, i18n)}</li>
                  ))}
                </ul>
              )}
              {changes.length === 0 && hasUnpublishedChanges(agent) && <p className="text-sm text-fg-muted">{t("agents.publish_step.changes_unnamed", { version: live })}</p>}
            </>
          )}
        </section>
      )}
      <section className="grid gap-1" aria-labelledby="publish-step-tools">
        <h3 id="publish-step-tools" className={heading}>
          {t("agents.publish_step.tools")}
        </h3>
        {agent.tools.length === 0 ? (
          <p className="text-sm text-fg-muted">{t("agents.publish_step.no_tools")}</p>
        ) : (
          <ul className="grid gap-1 text-sm" aria-labelledby="publish-step-tools" data-testid="publish-tools">
            {agent.tools.map((choice) => {
              const known = catalogue.get(choice.tool_id);
              // A tool the catalogue does not know may act: it is marked as one that does.
              const acts = known?.effect !== "read";
              return (
                <li key={choice.tool_id} className="flex flex-wrap items-center gap-2">
                  <span className="break-words">{known?.name ?? choice.tool_id}</span>
                  {acts && tools.isSuccess && <Badge tone="warning">{t(choice.approval_off ? "agents.publish_step.acts_unattended" : "agents.publish_step.acts")}</Badge>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

/** A field in words, as the builder's change cards say it; the profile names the one they leave out. */
function label(field: string, t: (key: string) => string, i18n: { exists(key: string): boolean }): string {
  return field === "specialisation" ? t("agents.profile.specialisation") : fieldLabel(field, t, i18n);
}

function FailingTests({ agentId, failing }: { agentId: string; failing: string[] }) {
  const t = useT();
  const tests = useAgentTests(agentId);
  const names = new Map((tests.data ?? []).map((test) => [test.id, test.name]));
  return (
    <div className="grid gap-1">
      <h3 className="text-sm font-medium">{t("agents.tests.failing_tests")}</h3>
      <ul className="grid list-disc gap-1 pl-5 text-sm" aria-label={t("agents.tests.failing_tests")}>
        {failing.map((testId) => (
          <li key={testId}>{names.get(testId) ?? testId}</li>
        ))}
      </ul>
    </div>
  );
}
