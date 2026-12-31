// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A request the assistant is waiting on** (M15 rule 5; M09 `assistant_change`), shown inline in the
 * builder: what it asks, and the **platform-rendered diff** as the service gave it, never one the
 * screen made up, laid out in words (`ChangeDiff`, oaf-ui#117). A person approves or rejects it, once, on the card; the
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
 *
 * **Answered in one step** (both builders, oaf-ui#120 and #128, decision 8): publishing asks once, on this
 * card. Approve and Reject answer at once, with no second confirm dialog; the optional comment and why it
 * asks are folded inside the card, and the change is one click away under its disclosure. The card lists the
 * **external effects** it would let loose, one per line (`effects`, "Will be able to send messages through
 * Acme mail"). M09's answer dialog is the Runs page's, not the card's (oaf-ui#134 dropped it from here).
 */
import { Check, RefreshCw, Rocket, TriangleAlert, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Markdown } from "../../ds/patterns/Markdown";
import { AnswerError } from "../shared/AnswerError";
import { Disclosure } from "../../ds/patterns/Disclosure";
import { LockLine } from "../../ds/patterns/LockLine";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { Link } from "../../shell/router";
import { useT } from "../../i18n";
import { useTranslation } from "react-i18next";
import { ChangeDiff, fieldLabel } from "./ChangeDiff";
import { isPlatformToolText, toolAskOf, useCardTitle, useTargetName } from "./cardTitle";
import { readChangeRisk, withoutDigest, type ChangeRisk } from "./changeRisk";
import { isOwnAction, PENDING_KEY, type PendingAction } from "../m09/PendingActions";
import { usePendingAction } from "../m09/PendingActionInline";
import { ProposedCall } from "../m09/ProposedCall";
import { RunStatusBadge } from "../m09/runStatus";
import { relativeTime } from "../m09/runTitle";
import type { RunStatus } from "../../api/runs";
import { addCatalogue } from "../../i18n/lazy";
import builderWords from "../../i18n/lazy/builderWords.json";

// The card's words are the builders' (it is only drawn by them).
addCatalogue(builderWords);

export function ApprovalCard({
  action,
  stale = false,
  onAnswered,
  onAskAgain,
  warning,
  gate,
  onPublishAnyway,
  stickyActions = false,
  effects,
}: {
  action: PendingAction;
  /** Something the person should know before approving (OpenAgenticFramework#573: no model). */
  warning?: string;
  /** The draft moved since this was asked. */
  stale?: boolean;
  /** Hears the answer given on the card (a builder shows "Publishing…" after an approved publish). */
  onAnswered(decision?: "approve" | "reject"): void;
  /** Tells the assistant to ask again; offered only when `stale`. */
  onAskAgain?(): Promise<void>;
  /** The draft a publish request is about has no passing latest test (#628). */
  gate?: { reason: "last_test_failed" | "no_passing_test"; runId?: string } | null;
  /** The person's own publish with a reason; offered only with `gate`. */
  onPublishAnyway?(reason: string): Promise<number | null | void>;
  /** Approve and Reject stay at the bottom of a scrolling dock (the builders' cards docked above the box). */
  stickyActions?: boolean;
  /** What it would let the workflow do outside the draft, one line each ("Will be able to…"). */
  effects?: readonly string[];
}) {
  const t = useT();
  const me = useMe();
  const [asking, setAsking] = useState(false);
  const own = isOwnAction(action, me);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [refused, setRefused] = useState<ApiErrorBody | null>(null);
  const [publishedAs, setPublishedAs] = useState<number | null>(null);
  const titleId = `approval-${action.id}`;
  const answer = useAnswer(action, onAnswered);
  const title = useCardTitle(action);
  // The builders hold the action from a list, which never carries the call it gates: the detail does.
  const gated = action.kind === "tool_approval";
  const detail = usePendingAction(gated ? action.id : null);
  // Nobody approves a call before the card could show it.
  const callLoading = gated && detail.isPending;
  // A change-risk card in words (#646): the target by name, its fields by their labels.
  const risk = readChangeRisk(action.subject, action.description ?? "");
  // A test-run request's input hash tells a person nothing: behind details (#646).
  // With a gate, the assistant's "Latest test run: …, succeeded" line is what it read when it asked,
  // not what the platform decides publish on: shown beside "No passing test", it read as if it were
  // enough (#779). The platform's own text stays behind details.
  // A tool approval in the platform's words names the tool by its id: the card says the step instead,
  // and the platform's text, with the id, is behind details.
  const tool = toolAskOf(action);
  const plain = tool && isPlatformToolText(action, tool) ? t("builder_words.tool_ask_body") : withoutDigest(action.description ?? "");
  // Without a gate the line is the card's own news, in words (oaf-ui#141, A7): its status, how long ago
  // it ended and a link to the run, never the raw id and ISO date (those stay behind details).
  const latestTest = gate ? null : readLatestTest(plain);
  const description = gate || latestTest ? withoutTestLine(plain) : plain;
  return (
    <section aria-labelledby={titleId} data-testid="approval-card" data-action={action.id} tabIndex={-1} className="grid gap-2 rounded-md border border-border-strong bg-surface p-3">
      {risk ? (
        <RiskWords risk={risk} titleId={titleId} platformText={`${action.subject}\n${action.description}`} />
      ) : (
        <h2 id={titleId} className="text-sm font-semibold text-fg">
          {title}
        </h2>
      )}
      {/* The wait in the Needs you look (feedback states, waiting on a person B): the solid pill whose slow ring
          stops once it was seen, then the words. */}
      <p role="status" data-testid="approval-waiting" className="inline-flex flex-wrap items-center gap-inline-sm text-xs text-fg-muted">
        <StatusBadge state="waiting_for_person" label={t("ds.needs_you")} />
        {t("assistant.workflow_builder.waiting_for_you")}
      </p>
      {!risk && description && <Markdown source={description} compact headingFrom={4} testId="approval-description" />}
      {!risk && latestTest && <LatestTest test={latestTest} />}
      {!risk && (action.description ?? "").trim() !== "" && description !== (action.description ?? "").trim() && (
        <Disclosure technical bare summary={t("builder_words.details")} className="text-xs">
          <pre className="m-0 rounded-md border border-border bg-inset px-inset-md py-inset-sm font-mono text-caption whitespace-pre-wrap break-all">{action.description}</pre>
        </Disclosure>
      )}
      {gated && <ProposedCall action={{ ...action, proposed_call: detail.data?.proposed_call }} state={callLoading ? "loading" : detail.isError ? "unread" : "read"} titled={tool !== null} />}
      {action.change_diff && (
        // Above the box the card stays short (the mockup's approval dock): the change is one click away.
        <Disclosure bare summary={t("runs.pending.change")} data-testid="approval-change" className="text-sm">
          <ChangeDiff diff={action.change_diff} label={t("runs.pending.change")} />
        </Disclosure>
      )}
      {effects && effects.length > 0 && (
        <ul data-testid="approval-effects" aria-label={t("builder_words.effects")} className="grid list-disc gap-1 ps-5 text-sm text-fg">
          {effects.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {warning && (
        <p role="status" data-testid="approval-warning" className="inline-flex items-start gap-inline-sm text-sm text-fg">
          <TriangleAlert aria-hidden data-tone="warning" className="fb-tilt-once mt-0.5 size-4 shrink-0 text-warning" />
          {warning}
        </p>
      )}
      {/* Blocked (F-088): the lock in its tone, and the words say why Approve and Reject are held. */}
      {own && (
        <div>
          <LockLine data-testid="approval-own" message={t("runs.pending.self_note")} />
        </div>
      )}
      {stale && (
        <p role="alert" data-testid="approval-stale" className="inline-flex items-start gap-inline-sm text-sm text-fg">
          <TriangleAlert aria-hidden data-tone="warning" className="fb-tilt-once mt-0.5 size-4 shrink-0 text-warning" />
          {t("assistant.workflow_builder.changed_since_asked")}
        </p>
      )}
      {gate && (
        <div role="alert" data-testid="approval-test-gate" className="grid gap-2 text-sm text-fg">
          <p className="inline-flex items-start gap-inline-sm">
            <TriangleAlert aria-hidden data-tone="warning" className="fb-tilt-once mt-0.5 size-4 shrink-0 text-warning" />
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
                // A test known to have failed asks the failing-tests question, as the publish step does.
                label={gate?.reason === "last_test_failed" ? t("workflows.tests.override_reason") : t("workflows.tests.override_reason_gate")}
                description={t("workflows.tests.override_hint")}
                error={tried && reason.trim() === "" ? t("workflows.tests.override_required") : undefined}
              >
                {(p) => <Textarea {...p} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
              </Field>
              {refused && <ApiErrorMessage error={refused} />}
              <Button type="submit" size="sm" variant="danger" className="w-fit" busy={publishing} busyLabel={t("ds.busy.publishing")}>
                <Rocket aria-hidden />
                {t("workflows.tests.publish_anyway")}
              </Button>
            </form>
          )}
        </div>
      )}
      <Disclosure bare summary={t("builder_words.why_and_comment")} data-testid="approval-why" className="text-sm">
        <p className="text-fg-muted">{t("builder_words.why_it_asks")}</p>
        <Field label={t("runs.pending.comment_label")}>{(p) => <Textarea {...p} rows={2} maxLength={2_000} value={answer.comment} onChange={(e) => answer.setComment(e.target.value)} />}</Field>
      </Disclosure>
      {answer.error && <AnswerError error={answer.error} />}
      <div data-sticky-actions={stickyActions ? "" : undefined} className={stickyActions ? "sticky -bottom-3 -mx-3 -mb-3 flex flex-wrap gap-2 rounded-b-md border-t border-border bg-surface p-3" : "flex flex-wrap gap-2"}>
        {stale && onAskAgain && (
          <Button
            size="sm"
            busy={asking}
            onClick={() => {
              setAsking(true);
              void onAskAgain().finally(() => setAsking(false));
            }}
          >
            <RefreshCw aria-hidden />
            {t("assistant.workflow_builder.ask_again")}
          </Button>
        )}
        <Button
          size="sm"
          variant={stale ? "secondary" : "primary"}
          onClick={() => void answer.send("approve")}
          // Held by the line that says why (own request, changed since asked, the call still loading, tests gate); busy while it answers.
          // (The other answer is plainly disabled while one is sent: a reason line would remount the button and
          // take the focus from the refusal that just took it.)
          disabled={own || stale || callLoading || Boolean(gate) || answer.busy === "reject"}
          busy={answer.busy === "approve"}
        >
          <Check aria-hidden />
          {t("runs.pending.approve")}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void answer.send("reject")}
          disabled={own || answer.busy === "approve"}
          busy={answer.busy === "reject"}
        >
          <X aria-hidden />
          {t("runs.pending.reject")}
        </Button>
      </div>
    </section>
  );
}

/** Answers already answered, expired or gone: the list is read again, so the card leaves. */
const STALE_CODES = new Set(["pending_action.already_answered", "pending_action.expired", "pending_action.not_found"]);

/**
 * The card's own answer: the same calls as M09's answer dialog, from the card itself. A refusal
 * stays on the card, and a request answered elsewhere meanwhile is read again so the card goes.
 */
function useAnswer(action: PendingAction, onAnswered: (decision: "approve" | "reject") => void) {
  const client = useApi();
  const queryClient = useQueryClient();
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | false>(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const send = async (decision: "approve" | "reject") => {
    setBusy(decision);
    setError(null);
    try {
      const options = { params: { path: { action_id: action.id } }, body: { comment: comment.trim() === "" ? null : comment } };
      const { data, error: refused } =
        decision === "approve" ? await client.POST("/v1/pending-actions/{action_id}/approve", options) : await client.POST("/v1/pending-actions/{action_id}/reject", options);
      if (!data) throw refused;
      queryClient.setQueryData([...PENDING_KEY, "one", action.id], data);
      void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      onAnswered(decision);
    } catch (thrown) {
      const body = asErrorBody(thrown);
      setError(body);
      if (STALE_CODES.has(body.error.code)) void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
    } finally {
      setBusy(false);
    }
  };
  return { comment, setComment, busy, error, send };
}

interface LatestTestLine {
  runId: string;
  status: RunStatus;
  endedAt: string;
}

const RUN_STATUSES: readonly RunStatus[] = ["queued", "starting", "running", "waiting", "succeeded", "failed", "cancelled", "timed_out"];
const TEST_LINE = /^Latest test run: (run_[0-9A-Za-z]+), ([a-z_]+), ended (\S+?)\.?$/m;

/** The assistant's "Latest test run: <run id>, <status>, ended <ISO time>." line, if `text` has one in that form. */
export function readLatestTest(text: string): LatestTestLine | null {
  const match = TEST_LINE.exec(text);
  if (!match) return null;
  const [, runId, status, endedAt] = match;
  if (!RUN_STATUSES.includes(status as RunStatus) || Number.isNaN(Date.parse(endedAt))) return null;
  return { runId, status: status as RunStatus, endedAt };
}

/** "Latest test run, ended 5 min ago: Done · Open the test run", the full date in the time's title. */
function LatestTest({ test }: { test: LatestTestLine }) {
  const t = useT();
  const { i18n } = useTranslation();
  const when = relativeTime(test.endedAt, i18n.language);
  const full = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(test.endedAt));
  return (
    <p data-testid="approval-latest-test" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-fg">
      <span>
        <time dateTime={test.endedAt} title={full}>
          {t("builder_words.latest_test", { when })}
        </time>
      </span>
      <RunStatusBadge status={test.status} />
      <Link href={`/runs/${encodeURIComponent(test.runId)}`} className="font-medium text-accent underline underline-offset-4">
        {t("builder_words.latest_test_open")}
      </Link>
    </p>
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
      <h2 id={titleId} data-testid="approval-risk-title" className="text-sm font-semibold text-fg">
        {t("builder_words.change_title", { name })}
      </h2>
      <p className="text-sm text-fg">{t("builder_words.change_body", { fields })}</p>
      <Disclosure technical bare summary={t("builder_words.details")} className="text-xs">
        <pre className="m-0 rounded-md border border-border bg-inset px-inset-md py-inset-sm font-mono text-caption whitespace-pre-wrap">{platformText}</pre>
      </Disclosure>
    </>
  );
}
