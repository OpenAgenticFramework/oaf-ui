// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A request the assistant is waiting on** (M15 rule 5; M09 `assistant_change`), shown inline in the
 * builder: what it asks, and the **platform-rendered diff** as the service gave it, never one the
 * screen made up, laid out in words (`ChangeDiff`, oaf-ui#117). A person approves or rejects it, once, through M09's answer dialog; the
 * assistant cannot (a `run` credential answers nothing, ruling R12), and until somebody does, the
 * run waits — the card says so.
 *
 * **A request is about the draft as it was when asked** (`confirms.revision`). When the draft has
 * moved since (`stale`, a hand edit), the card says "the workflow changed since this was asked",
 * does not offer Approve (the service would refuse it, `pending_action.changed_since_approval`), and
 * offers **Ask again**, which tells the assistant so it asks about the draft as it is now.
 *
 * **A publish whose draft has no passing test** (`gate`, OpenAgenticFramework#628): the card says "Last
 * test failed" (its run linked) or "No passing test", and does not offer Approve (publish would refuse
 * it, `workflow.test_not_passed`, and the assistant cannot give a reason). It offers the person
 * **Publish anyway** with a reason instead, which is **their own** publish (`onPublishAnyway`, under
 * their session), never the assistant's approved action, and only while the request is about the
 * draft on screen. Once published, the card says so (the assistant's request is still open: the
 * person rejects it) and offers it no more. With a gate the card leaves out the assistant's own
 * "Latest test run" line, which read as if it were enough, and says that rejecting the request and
 * asking the assistant to test is the way out that does not override the check
 * (OpenAgenticFramework#779).
 */
import { Check, Hourglass, RefreshCw, Rocket, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useMe } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Link } from "../../shell/router";
import { useT } from "../../i18n";
import { useTranslation } from "react-i18next";
import { ChangeDiff, fieldLabel } from "./ChangeDiff";
import { useCardTitle, useTargetName } from "./cardTitle";
import { readChangeRisk, withoutDigest, type ChangeRisk } from "./changeRisk";
import { AnswerDialog, isOwnAction, type PendingAction } from "../m09/PendingActions";

export function ApprovalCard({
  action,
  stale = false,
  onAnswered,
  onAskAgain,
  warning,
  gate,
  onPublishAnyway,
  stickyActions = false,
}: {
  action: PendingAction;
  /** Something the person should know before approving (OpenAgenticFramework#573: no model). */
  warning?: string;
  /** The draft moved since this was asked. */
  stale?: boolean;
  onAnswered(): void;
  /** Tells the assistant to ask again; offered only when `stale`. */
  onAskAgain?(): Promise<void>;
  /** The draft a publish request is about has no passing latest test (#628). */
  gate?: { reason: "last_test_failed" | "no_passing_test"; runId?: string } | null;
  /** The person's own publish with a reason; offered only with `gate`. */
  onPublishAnyway?(reason: string): Promise<number | null | void>;
  /** Approve and Reject stay at the bottom of a scrolling dock (the builder's card pinned above the box on a phone). */
  stickyActions?: boolean;
}) {
  const t = useT();
  const me = useMe();
  const [deciding, setDeciding] = useState<"approve" | "reject" | null>(null);
  const [asking, setAsking] = useState(false);
  const own = isOwnAction(action, me);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [refused, setRefused] = useState<ApiErrorBody | null>(null);
  const [publishedAs, setPublishedAs] = useState<number | null>(null);
  const titleId = `approval-${action.id}`;
  const title = useCardTitle(action);
  // A change-risk card in words (#646): the target by name, its fields by their labels.
  const risk = readChangeRisk(action.subject, action.description ?? "");
  // A test-run request's input hash tells a person nothing: behind details (#646).
  // With a gate, the assistant's "Latest test run: …, succeeded" line is what it read when it asked,
  // not what the platform decides publish on: shown beside "No passing test", it read as if it were
  // enough (#779). The platform's own text stays behind details.
  const description = gate ? withoutTestLine(withoutDigest(action.description ?? "")) : withoutDigest(action.description ?? "");
  return (
    <section aria-labelledby={titleId} data-testid="approval-card" data-action={action.id} tabIndex={-1} className="grid gap-2 rounded-md border-2 border-status-waiting_for_person bg-surface p-3">
      {risk ? (
        <RiskWords risk={risk} titleId={titleId} platformText={`${action.subject}\n${action.description}`} />
      ) : (
        <h3 id={titleId} className="text-sm font-semibold text-fg">
          {title}
        </h3>
      )}
      <p role="status" className="inline-flex items-center gap-1.5 text-xs text-fg-muted">
        <Hourglass aria-hidden className="size-3.5" />
        {t("assistant.workflow_builder.waiting_for_you")}
      </p>
      {!risk && description && <p className="text-sm text-fg">{description}</p>}
      {!risk && description !== (action.description ?? "").trim() && (
        <details className="text-xs text-fg-muted">
          <summary className="cursor-pointer">{t("builder_words.details")}</summary>
          <p className="mt-1 whitespace-pre-wrap break-all">{action.description}</p>
        </details>
      )}
      {action.change_diff && (
        <>
          <h4 className="text-xs font-semibold text-fg">{t("runs.pending.change")}</h4>
          <ChangeDiff diff={action.change_diff} label={t("runs.pending.change")} />
        </>
      )}
      {warning && (
        <p role="status" data-testid="approval-warning" className="inline-flex items-start gap-1.5 text-sm text-fg">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
          {warning}
        </p>
      )}
      {own && <p className="text-sm text-fg-muted">{t("runs.pending.self_note")}</p>}
      {stale && (
        <p role="alert" data-testid="approval-stale" className="inline-flex items-start gap-1.5 text-sm text-fg">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
          {t("assistant.workflow_builder.changed_since_asked")}
        </p>
      )}
      {gate && (
        <div role="alert" data-testid="approval-test-gate" className="grid gap-2 text-sm text-fg">
          <p className="inline-flex items-start gap-1.5">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
            {gate.reason === "last_test_failed" ? t("workflows.tests.gate_failed") : t("workflows.tests.gate_none")}{" "}
            {t("workflows.tests.gate_hint_card")}
          </p>
          {gate.runId && (
            <Link href={`/runs/${encodeURIComponent(gate.runId)}`} className="w-fit font-medium text-accent underline underline-offset-4">
              {t("workflows.tests.see_run")}
            </Link>
          )}
          {publishedAs !== null && (
            <p role="status" data-testid="approval-published">
              {publishedAs > 0 ? t("workflows.tests.published", { version: publishedAs }) : t("workflows.tests.published_plain")}{" "}
              {t("workflows.tests.published_reject_hint")}
            </p>
          )}
          {onPublishAnyway && publishedAs === null && (
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setTried(true);
                if (reason.trim() === "") return;
                setPublishing(true);
                setRefused(null);
                onPublishAnyway(reason.trim())
                  .then((version) => setPublishedAs(typeof version === "number" ? version : 0))
                  .catch((thrown: unknown) => setRefused(asErrorBody(thrown)))
                  .finally(() => setPublishing(false));
              }}
            >
              <Field
                label={t("workflows.tests.override_reason_gate")}
                description={t("workflows.tests.override_hint")}
                error={tried && reason.trim() === "" ? t("workflows.tests.override_required") : undefined}
              >
                {(p) => <Textarea {...p} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
              </Field>
              {refused && <ApiErrorMessage error={refused} />}
              <Button type="submit" size="sm" variant="danger" className="w-fit" disabled={publishing}>
                <Rocket aria-hidden />
                {t("workflows.tests.publish_anyway")}
              </Button>
            </form>
          )}
        </div>
      )}
      <div className={stickyActions ? "sticky -bottom-3 -mx-3 -mb-3 flex flex-wrap gap-2 rounded-b-md border-t border-border bg-surface p-3" : "flex flex-wrap gap-2"}>
        {stale && onAskAgain && (
          <Button
            size="sm"
            disabled={asking}
            onClick={() => {
              setAsking(true);
              void onAskAgain().finally(() => setAsking(false));
            }}
          >
            <RefreshCw aria-hidden />
            {t("assistant.workflow_builder.ask_again")}
          </Button>
        )}
        <Button size="sm" variant={stale ? "secondary" : "primary"} onClick={() => setDeciding("approve")} disabled={own || stale || Boolean(gate)}>
          <Check aria-hidden />
          {t("runs.pending.approve")}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => setDeciding("reject")} disabled={own}>
          <X aria-hidden />
          {t("runs.pending.reject")}
        </Button>
      </div>
      {deciding && (
        <AnswerDialog
          action={action}
          decision={deciding}
          onClose={() => setDeciding(null)}
          onAnswered={() => {
            setDeciding(null);
            onAnswered();
          }}
        />
      )}
    </section>
  );
}

/** `text` without the assistant's "Latest test run:" lines (#779), its blank lines closed up. */
function withoutTestLine(text: string): string {
  return text
    .split("\n")
    .filter((line) => !line.startsWith("Latest test run:"))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** "Change <name> (published)" and its fields in words, with the platform's own text behind details. */
function RiskWords({ risk, titleId, platformText }: { risk: ChangeRisk; titleId: string; platformText: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  const name = useTargetName(risk.target) ?? risk.target;
  const fields = risk.changes
    .map((c) => {
      const label = fieldLabel(c.element, t, i18n);
      const plainLabel = label.charAt(0).toLocaleLowerCase(i18n.language) + label.slice(1);
      return c.risky ? t("builder_words.widens", { field: plainLabel }) : plainLabel;
    })
    .join(", ");
  return (
    <>
      <h3 id={titleId} data-testid="approval-risk-title" className="text-sm font-semibold text-fg">
        {t("builder_words.change_title", { name })}
      </h3>
      <p className="text-sm text-fg">{t("builder_words.change_body", { fields })}</p>
      <details className="text-xs text-fg-muted">
        <summary className="cursor-pointer">{t("builder_words.details")}</summary>
        <p className="mt-1 whitespace-pre-wrap">{platformText}</p>
      </details>
    </>
  );
}
