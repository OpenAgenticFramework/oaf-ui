// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **"Needs you", answered where the run is** (oaf-ui#108; proposal v1 section 4.3, decisions 9 and 20).
 *
 * One approval, form or connection request, and its answer, drawn the same way wherever it is shown:
 * in the run's turn in Chat (`LiveRunCard`, and the published chat's turn in flight), on the run's page
 * (`RunPage`'s waiting line), and on `/runs/pending/<id>`, which stays as the inbox for links from email
 * and for requests without a run. So a person never has to leave Chat to answer what its run asks.
 *
 * - `PendingActionInline` is the card inside a run's card: what is asked (subject, description, the
 *   change), and the answer — Approve / Reject, the form (`FormAnswer`), or the connection to make
 *   (`InlineConnectionSetup`) — or, once answered, who answered and how. The action's own page
 *   (`PendingActionPage`) draws the same request with the same answer (`useAnswer`).
 * - **Approve and Reject answer at once** (oaf-ui#137, a product decision): no dialog asks again, here,
 *   on the action's page or in the approval dock. The optional comment sits in a closed "Add a comment"
 *   under the question, as in the dock. A form's Submit is the answer itself, as before.
 * - `RunNeedsYou` finds what a run waits on (`useOpenAction`, the same cached read the run page and the
 *   runs list use, asked again on each `run.pending_action.*` event) and draws it. Once the person has
 *   answered it here, the answer stays in the card ("Approved by you.") while the run goes on, rather
 *   than vanishing with the wait.
 * - **People by name.** Who created or answered a request reads by the member's name
 *   (`useMemberNames`, one cached `listMembers`); an id stays only when the name cannot be read.
 * - **A site card** (`host_access`, OpenAgenticFramework#55) asks whether the agent may open a site it
 *   found itself. It is answered with Allow once (approve, `host_scope: "once"`), Always for this agent
 *   (`"always"`, offered only on an agent's run: the service refuses it anywhere else) or Deny (reject).
 *   **It never holds its run**: the run stays `running` while it is open, so a running run that has had
 *   a pending-action event is asked for its open card too.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCheck, CircleCheck, CircleMinus, Hand, X } from "lucide-react";
import { Suspense, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, isApiErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe, type Me } from "../../api/react";
import type { RunStatus } from "../../api/runs";
import { cn } from "../../ds/cn";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { AnswerError } from "../shared/AnswerError";
import { Disclosure } from "../../ds/patterns/Disclosure";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { LoadingLabel } from "../../ds/patterns/Loading";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { lazyRoute } from "../../lazyRoute";
import { ChangeDiff as ChangeDiffInWords } from "../m15/ChangeDiff";
import { RequestDescription } from "../m15/requestWords";
import { useMemberNames } from "../m06/catalogue";
import { isUnavailable } from "../shared/DefinitionUnavailable";
import { useSiteAsk, useSubject, type SiteAsk } from "./approvalSubject";
import { connectionKindOf } from "./connectionForm";
import { FormAnswer } from "./FormAnswer";
import { PENDING_KEY, isOwnAction, type PendingAction } from "./PendingActionShared";
import { ProposedCall } from "./ProposedCall";
import { asksAPerson, useOpenAction } from "./conversationRun";

addCatalogue(runsScreenWords);

const InlineConnectionSetup = lazyRoute(() => import("../m15/InlineConnectionSetup"));

/** A member's name by user id, or the id when the name cannot be read (a role that may not list members). */
export function usePersonName(): (userId: string) => string {
  const names = useMemberNames(true);
  return (userId) => names.data?.get(userId) ?? userId;
}

/** Who answered: the deadline, you, or the person by name (an API key or a link's recipient by its id). */
export function answererText(action: PendingAction, me: Pick<Me, "user_id">, t: Translate, nameOf: (userId: string) => string): string {
  if (action.answered_by_kind === "deadline") return t("runs.pending.by_deadline");
  const by = action.answered_by;
  if (!by) return "";
  if (by.kind === "user") return by.id === me.user_id ? t("runs.pending.created_by_you") : nameOf(by.id);
  return by.id;
}

/** The one action, read once and shared by every place that shows it (`[...PENDING_KEY, "one", id]`). */
export function usePendingAction(actionId: string | null) {
  const client = useApi();
  return useQuery({
    queryKey: [...PENDING_KEY, "one", actionId],
    enabled: actionId !== null,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/pending-actions/{action_id}", { params: { path: { action_id: actionId! } } });
      if (!data) throw error;
      return data;
    },
  });
}

export type Done = "approved" | "rejected" | "submitted";

/** How a site card is allowed: for this run, or also saved on the agent. */
export type HostScope = "once" | "always";

/** Codes after which what is on screen is out of date: the action is read again to show why. */
const STALE_CODES = new Set(["pending_action.already_answered", "pending_action.expired", "pending_action.not_found"]);

/**
 * Approve or reject `action`, once, with an optional comment, and for a site card's approve its
 * `host_scope`. While the answer is on its way every button is off (`busy`: the decision, or the scope
 * of a site card's approve), so a double click sends one answer. A refusal stays in `error`; one that
 * means the screen is out of date (somebody else answered, the deadline passed) reads the action
 * again, so the page then shows who answered and how.
 */
export function useAnswer(action: PendingAction, onAnswered: (answered: PendingAction) => void) {
  const client = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<"approve" | "reject" | HostScope | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const decide = async (decision: "approve" | "reject", comment: string, hostScope?: HostScope) => {
    if (busy) return;
    setBusy(decision === "approve" && hostScope ? hostScope : decision);
    setError(null);
    try {
      const path = { action_id: action.id };
      const text = comment.trim() === "" ? null : comment;
      // `host_scope` only on a site card's approve: anywhere else the service refuses it.
      const { data, error: refused } =
        decision === "approve"
          ? await client.POST("/v1/pending-actions/{action_id}/approve", { params: { path }, body: hostScope ? { comment: text, host_scope: hostScope } : { comment: text } })
          : await client.POST("/v1/pending-actions/{action_id}/reject", { params: { path }, body: { comment: text } });
      if (!data) throw refused;
      queryClient.setQueryData([...PENDING_KEY, "one", action.id], data);
      void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
      // The run it held moves on (or fails): any run on screen is out of date.
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      void queryClient.invalidateQueries({ queryKey: ["pending-action-run"] });
      onAnswered(data);
    } catch (thrown) {
      const body = asErrorBody(thrown);
      setError(body);
      if (isApiErrorBody(thrown) && STALE_CODES.has(body.error.code)) void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
    } finally {
      setBusy(null);
    }
  };
  return { decide, busy, error };
}

/** The optional comment, folded under "Add a comment" as in the approval dock. */
export function CommentDisclosure({ value, onChange, disabled, bare }: { value: string; onChange(next: string): void; disabled?: boolean; bare?: boolean }) {
  const t = useT();
  return (
    <Disclosure bare={bare} summary={t("runs.pending.comment_add")} data-testid="pending-comment-field">
      <Field label={t("runs.pending.comment_label")}>{(p) => <Textarea {...p} rows={2} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />}</Field>
    </Disclosure>
  );
}

/**
 * What is asked, in a run's card, and its answer. `onAnswered` hears the answer given here (the run card
 * keeps showing it while the run goes on).
 */
export function PendingActionInline({
  action,
  onAnswered,
  level = 3,
  lead,
}: {
  action: PendingAction;
  onAnswered?(answered: PendingAction): void;
  level?: 2 | 3;
  /** A line right under the subject (the run page's "Asked by the step triage."). */
  lead?: ReactNode;
}) {
  const t = useT();
  // The subject's level where the card sits (an h2 right under a page's h1, oaf-ui#157 review), its parts one below.
  const Subject = level === 2 ? "h2" : "h3";
  const inner = level === 2 ? 3 : 4;
  const me = useMe();
  const id = useId();
  const subject = useSubject(action);
  const site = useSiteAsk(action);
  const nameOf = usePersonName();
  const queryClient = useQueryClient();
  const [done, setDone] = useState<Done | null>(null);
  const [comment, setComment] = useState("");
  const own = isOwnAction(action, me);
  const open = action.status === "open";

  const answered = (next: PendingAction, how: Done) => {
    queryClient.setQueryData([...PENDING_KEY, "one", next.id], next);
    setDone(how);
    onAnswered?.(next);
  };
  const { decide, busy, error } = useAnswer(action, (next) => answered(next, next.status === "approved" ? "approved" : "rejected"));
  const isSite = action.kind === "host_access";

  const selfNote = own && (
    <p className="text-sm text-fg-muted" data-testid="pending-self-note">
      {t("runs.pending.self_note")}
    </p>
  );

  const answer = !open ? (
    <Answered action={action} done={done} nameOf={nameOf} />
  ) : connectionKindOf(action) !== null ? (
    <Suspense>
      <InlineConnectionSetup action={action} level={3} />
    </Suspense>
  ) : action.kind === "form" ? (
    <>
      {selfNote}
      <FormAnswer action={action} disabled={own} framed={false} level={inner} onAnswered={(next) => answered(next, "submitted")} />
    </>
  ) : (
    <div className="grid gap-2" role="group" aria-label={t("runs.pending.answered")}>
      {selfNote}
      {!own && <CommentDisclosure bare value={comment} onChange={setComment} disabled={busy !== null} />}
      {isSite ? (
        <SiteAnswerButtons size="sm" site={site} busy={busy} disabled={own} onAnswer={(decision, scope) => void decide(decision, comment, scope)} />
      ) : (
      /* The pressed answer is busy ("Sending" with its dots, focus stays on it); the other says why it
          waits when pressed (F-028). One answer is sent either way (`useAnswer`). */
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => void decide("approve", comment)}
          disabled={own}
          busy={busy === "approve"}
          busyLabel={t("ds.busy.sending")}
          disabledReason={busy === "reject" ? t("ds.disabled.busy") : undefined}
        >
          <Check aria-hidden />
          {t("runs.pending.approve")}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => void decide("reject", comment)}
          disabled={own}
          busy={busy === "reject"}
          busyLabel={t("ds.busy.sending")}
          disabledReason={busy === "approve" ? t("ds.disabled.busy") : undefined}
        >
          <X aria-hidden />
          {t("runs.pending.reject")}
        </Button>
      </div>
      )}
    </div>
  );

  return (
    <section
      aria-labelledby={`${id}-subject`}
      data-testid="pending-inline"
      data-action={action.id}
      data-pending-status={action.status}
      // Open, it is in the Needs you look: the strong neutral edge, and the solid pill with its slow ring (never a
      // coloured border, TOKENS.md "No coloured borders").
      className={cn("grid gap-2 rounded-md border bg-surface p-3", open ? "border-border-strong" : "border-border")}
    >
      <div className="flex flex-wrap items-center gap-2">
        {open && <StatusBadge state="waiting_for_person" icon={Hand} label={t("runs.pending.status.open")} />}
        <Subject id={`${id}-subject`} className="min-w-0 text-sm font-semibold text-fg">
          {subject}
        </Subject>
      </div>
      {lead}
      {isSite ? <p className="text-sm text-fg">{t("runs.pending.site.why")}</p> : action.description && <RequestDescription text={action.description} headingFrom={inner} testId="pending-description" />}
      <ProposedCall action={action} />
      {action.change_diff && <ChangeDiff diff={action.change_diff} level={inner} small />}
      {open && action.deadline && <InlineDeadline action={action} />}
      {error && <AnswerError error={error} />}
      {answer}
    </section>
  );
}

/** The platform-rendered change an `assistant_change` asks about, shown before it is answered. */
export function ChangeDiff({ diff, level, small = level === 4 }: { diff: string; level: 2 | 3 | 4; small?: boolean }) {
  const t = useT();
  const Heading = level === 2 ? "h2" : level === 3 ? "h3" : "h4";
  return (
    <div className="grid gap-stack-sm">
      <Heading className={small ? "text-xs font-semibold text-fg" : "text-sm font-semibold text-fg"}>{t("runs.pending.change")}</Heading>
      {/* Fields by name, as they were and as they will be (oaf-ui#169), never the service's lines cut off sideways. */}
      <div data-testid="pending-diff">
        <ChangeDiffInWords diff={diff} label={t("runs.pending.change")} />
      </div>
    </div>
  );
}

/**
 * A site card's three answers: Allow once, Always for this agent (an agent's run only: `site` says
 * whose run it is, and a card whose subject could not be read offers only once), and Deny.
 */
export function SiteAnswerButtons({
  site,
  busy,
  disabled = false,
  size,
  onAnswer,
}: {
  site: SiteAsk | null;
  busy: string | null;
  disabled?: boolean;
  size?: "sm";
  onAnswer(decision: "approve" | "reject", scope?: HostScope): void;
}) {
  const t = useT();
  // The pressed answer is busy ("Sending" with its dots, focus stays on it); the others say why they wait
  // when pressed (F-028), as the approve and reject buttons do. One answer is sent either way (`useAnswer`).
  const face = (key: "once" | "always" | "reject") => ({
    disabled,
    busy: busy === key,
    busyLabel: t("ds.busy.sending"),
    disabledReason: busy !== null && busy !== key ? t("ds.disabled.busy") : undefined,
  });
  return (
    <div className="flex flex-wrap gap-2" data-testid="site-answer">
      <Button size={size} onClick={() => onAnswer("approve", "once")} {...face("once")}>
        <Check aria-hidden />
        {t("runs.pending.site.allow_once")}
      </Button>
      {site?.of === "agent" && (
        <Button size={size} variant="secondary" onClick={() => onAnswer("approve", "always")} {...face("always")}>
          <CheckCheck aria-hidden />
          {t("runs.pending.site.allow_always")}
        </Button>
      )}
      <Button size={size} variant="secondary" onClick={() => onAnswer("reject")} {...face("reject")}>
        <X aria-hidden />
        {t("runs.pending.site.deny")}
      </Button>
    </div>
  );
}

/** "Answer by Nov 30, 5:00 PM, then rejected." — one line in a card. */
function InlineDeadline({ action }: { action: PendingAction }) {
  const t = useT();
  const { i18n } = useTranslation();
  const when = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(action.deadline!));
  // A site card is denied when its time is up, and says so in its own word.
  const outcome = action.kind === "host_access" && action.deadline_outcome === "reject" ? t("runs.pending.site.denied") : action.deadline_outcome ? t(`runs.pending.outcome.${action.deadline_outcome}`) : null;
  return (
    <p className="text-sm text-fg-muted" data-testid="pending-deadline">
      {outcome ? t("runs.pending.inline_deadline", { when, outcome }) : when}
    </p>
  );
}

/**
 * What was said once answered here: "Approved. The run it was holding goes on." An approval, an allowed
 * site or a sent form is a success the person just made: its check draws in, in the success tone
 * (d-outcome success B). A rejection or a denied site is neutral: nothing went wrong, and nothing goes on.
 */
export function AnsweredHere({ done, site = false }: { done: Done; site?: boolean }) {
  const t = useT();
  const went = done !== "rejected";
  const key = site
    ? done === "approved"
      ? "runs.pending.site.done_allowed"
      : "runs.pending.site.done_denied"
    : done === "submitted"
      ? "runs.form.done"
      : done === "approved"
        ? "runs.pending.done_approved"
        : "runs.pending.done_rejected";
  return (
    <p role="status" data-tone={went ? "success" : undefined} className="fb-enter flex items-start gap-inline-xs text-sm text-fg">
      {went ? <DrawIcon icon={CircleCheck} className="mt-0.5 size-icon-sm shrink-0 text-success" /> : <CircleMinus aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-fg-muted" />}
      {t(key)}
    </p>
  );
}

/** "Approved by Bruno Díaz." — who answered and how, in one line; nothing for a state with no answer. */
export function answeredLine(action: PendingAction, me: Pick<Me, "user_id">, t: Translate, nameOf: (userId: string) => string): string | null {
  const by = action.answered_by?.kind === "user" && action.answered_by.id === me.user_id ? t("runs.pending.inline_you") : answererText(action, me, t, nameOf);
  if (action.status === "approved" || action.status === "rejected") {
    // A site card is allowed or denied, not approved or rejected.
    const prefix = action.kind === "host_access" ? "runs.pending.site.answered_" : "runs.pending.inline_answered_";
    return by ? t(`${prefix}${action.status}`, { name: by }) : t(`runs.pending.status.${action.status}`);
  }
  if (action.status === "expired" || action.status === "cancelled") return t(`runs.pending.inline_answered_${action.status}`);
  return null;
}

/** An answered request in a card: one line and the comment. */
function Answered({ action, done, nameOf }: { action: PendingAction; done: Done | null; nameOf(userId: string): string }) {
  const t = useT();
  const me = useMe();
  const line = answeredLine(action, me, t, nameOf);
  return (
    <div className="grid gap-1" data-testid="pending-answer">
      {done && <AnsweredHere done={done} site={action.kind === "host_access"} />}
      {line && !done && <p className="text-sm text-fg-muted">{line}</p>}
      {action.comment && (
        <p data-testid="pending-comment" className="text-sm whitespace-pre-wrap text-fg-muted">
          {action.comment}
        </p>
      )}
    </div>
  );
}

/**
 * One action by id, in a card: read, then drawn. A request that is gone or not this person's says so in
 * the same words either way (as its own page does), never which; any other failed read says why.
 */
export function PendingActionById({ actionId, onAnswered, level, lead }: { actionId: string; onAnswered?(answered: PendingAction): void; level?: 2 | 3; lead?: ReactNode }) {
  const t = useT();
  const action = usePendingAction(actionId);
  if (action.isError && isUnavailable("pending_action", action.error)) {
    return (
      <p data-testid="pending-unavailable" className="text-sm text-fg-muted">
        {t("shell.unavailable.pending_action")}
      </p>
    );
  }
  if (action.isError) return <ApiErrorMessage error={asErrorBody(action.error)} />;
  if (!action.data) return <LoadingLabel />;
  return <PendingActionInline action={action.data} onAnswered={onAnswered} level={level} lead={lead} />;
}

/**
 * What a run waits on, answered in place: its open request while it is `waiting`, and the one the person
 * answered here after that. `seen` is how many `run.pending_action.*` events the run has had, so a request
 * raised or answered while the run stays `waiting` is read again at once. Nothing while there is nothing
 * to answer (a run waiting on something else, or before the service has said). With `steps`, a request
 * one of its waiting steps' runs holds is answered here too (oaf-ui#157): a workflow waits while its agent
 * step asks for approval, and that request belongs to the step's run (`useOpenAction`'s `children`).
 */
export function RunNeedsYou({
  runId,
  status,
  seen,
  steps = false,
  level,
  lead,
}: {
  runId: string;
  status: RunStatus;
  seen: number;
  steps?: boolean;
  level?: 2 | 3;
  /** A line under the subject of request `actionId` only (the step that asks); not under another one. */
  lead?: { actionId: string; node: ReactNode };
}) {
  const asking = asksAPerson(status, seen);
  const open = useOpenAction(runId, status, asking, seen, { children: steps });
  const [answeredHere, setAnsweredHere] = useState<string | null>(null);
  const shown = asking && typeof open === "string" ? open : answeredHere;
  if (shown === null) return null;
  return (
    <div className="grid gap-stack-sm" data-testid="run-needs-you" data-action={shown}>
      <PendingActionById key={shown} actionId={shown} level={level} lead={lead?.actionId === shown ? lead.node : undefined} onAnswered={(answered) => setAnsweredHere(answered.id)} />
    </div>
  );
}
