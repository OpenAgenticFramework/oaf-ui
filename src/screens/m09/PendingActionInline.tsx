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
 * - `PendingActionInline` is the body: what is asked (subject, description, the change), and the answer —
 *   Approve / Reject, the form (`FormAnswer`), or the connection to make (`InlineConnectionSetup`) — or,
 *   once answered, who answered and how. `variant="card"` is the compact one inside a run's card, with
 *   the subject as its heading; `variant="page"` is the pending action's own page, whose header already
 *   says the subject.
 * - **A confirm only where the flow had one.** Approve and Reject still ask once, in `AnswerDialog`,
 *   because an answer cannot be changed (a short form that needs nothing else on screen, decision 20). A
 *   form's Submit is the answer itself and asks nothing more, as before.
 * - `RunNeedsYou` finds what a run waits on (`useOpenAction`, the same cached read the run page and the
 *   runs list use, asked again on each `run.pending_action.*` event) and draws it. Once the person has
 *   answered it here, the answer stays in the card ("Approved by you.") while the run goes on, rather
 *   than vanishing with the wait.
 * - **People by name.** Who created or answered a request reads by the member's name
 *   (`useMemberNames`, one cached `listMembers`); an id stays only when the name cannot be read.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Hand, X } from "lucide-react";
import { Suspense, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useApi, useMe, type Me } from "../../api/react";
import type { RunStatus } from "../../api/runs";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { DETAILS_CLASS } from "../../ds/patterns/Details";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT, type Translate } from "../../i18n";
import { lazyRoute } from "../../lazyRoute";
import { useMemberNames } from "../m06/catalogue";
import { useActionSubject } from "./approvalSubject";
import { connectionKindOf } from "./connectionForm";
import { FormAnswer } from "./FormAnswer";
import { AnswerDialog, Deadline, PENDING_KEY, RunLink, isOwnAction, type PendingAction } from "./PendingActions";
import { useOpenAction } from "./conversationRun";

const InlineConnectionSetup = lazyRoute(() => import("../m15/InlineConnectionSetup"));

/** A member's name by user id, or the id when the name cannot be read (a role that may not list members). */
export function usePersonName(): (userId: string) => string {
  const names = useMemberNames(true);
  return (userId) => names.data?.get(userId) ?? userId;
}

/** Who created the request, in the reader's words: a run, you, an API key, or the person by name. */
export function creatorText(action: PendingAction, me: Pick<Me, "user_id">, t: Translate, nameOf: (userId: string) => string): string {
  if (action.created_by_kind === "run") return t("runs.pending.created_by_run");
  if (isOwnAction(action, me)) return t("runs.pending.created_by_you");
  const id = action.created_by_subject ?? "";
  return action.created_by_kind === "api_key" ? t("runs.pending.created_by_key", { id }) : t("runs.pending.created_by_person", { name: nameOf(id) });
}

/** Who answered: the deadline, you, or the person by name (an API key or a link's recipient by its id). */
function answererText(action: PendingAction, me: Pick<Me, "user_id">, t: Translate, nameOf: (userId: string) => string): string {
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

type Done = "approved" | "rejected" | "submitted";

/**
 * What is asked, and its answer. `onAnswered` hears the answer given here (the run card keeps showing
 * it while the run goes on).
 */
export function PendingActionInline({ action, variant = "card", onAnswered }: { action: PendingAction; variant?: "card" | "page"; onAnswered?(answered: PendingAction): void }) {
  const t = useT();
  const me = useMe();
  const id = useId();
  const subjectOf = useActionSubject();
  const nameOf = usePersonName();
  const queryClient = useQueryClient();
  const [deciding, setDeciding] = useState<"approve" | "reject" | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const own = isOwnAction(action, me);
  const card = variant === "card";
  const open = action.status === "open";

  const answered = (next: PendingAction, how: Done) => {
    queryClient.setQueryData([...PENDING_KEY, "one", next.id], next);
    setDone(how);
    onAnswered?.(next);
  };

  const selfNote = own && (
    <p className="text-sm text-fg-muted" data-testid="pending-self-note">
      {t("runs.pending.self_note")}
    </p>
  );

  const answer = !open ? (
    <Answered action={action} done={done} card={card} nameOf={nameOf} />
  ) : connectionKindOf(action) !== null ? (
    <Suspense>
      <InlineConnectionSetup action={action} />
    </Suspense>
  ) : action.kind === "form" ? (
    <>
      {selfNote}
      <FormAnswer action={action} disabled={own} framed={!card} onAnswered={(next) => answered(next, "submitted")} />
    </>
  ) : (
    <div className="grid gap-2" role="group" aria-label={t("runs.pending.answered")}>
      {selfNote}
      <div className="flex flex-wrap gap-2">
        <Button size={card ? "sm" : undefined} onClick={() => setDeciding("approve")} disabled={own}>
          <Check aria-hidden />
          {t("runs.pending.approve")}
        </Button>
        <Button size={card ? "sm" : undefined} variant="secondary" onClick={() => setDeciding("reject")} disabled={own}>
          <X aria-hidden />
          {t("runs.pending.reject")}
        </Button>
      </div>
    </div>
  );

  const dialog = deciding && (
    <AnswerDialog
      action={action}
      decision={deciding}
      onClose={() => setDeciding(null)}
      onAnswered={(next) => {
        setDeciding(null);
        answered(next, next.status === "approved" ? "approved" : "rejected");
      }}
    />
  );

  const change = action.change_diff && (
    <div className="grid gap-1.5">
      <h4 className={card ? "text-xs font-semibold text-fg" : "text-sm font-semibold text-fg"}>{t("runs.pending.change")}</h4>
      <pre className="max-h-64 overflow-auto rounded-md border border-border bg-surface-muted p-3 font-mono text-xs whitespace-pre text-fg">{action.change_diff}</pre>
    </div>
  );

  if (card)
    return (
      <section
        aria-labelledby={`${id}-subject`}
        data-testid="pending-inline"
        data-action={action.id}
        data-pending-status={action.status}
        className={open ? "grid gap-2 rounded-md border-2 border-status-waiting_for_person bg-surface p-3" : "grid gap-2 rounded-md border border-border bg-surface p-3"}
      >
        <div className="flex flex-wrap items-center gap-2">
          {open && <StatusBadge state="waiting_for_person" icon={Hand} label={t("runs.status.waiting")} />}
          <h3 id={`${id}-subject`} className="min-w-0 text-sm font-semibold text-fg">
            {subjectOf(action)}
          </h3>
        </div>
        {action.description && <p className="text-sm whitespace-pre-wrap text-fg">{action.description}</p>}
        {change}
        {open && action.deadline && <InlineDeadline action={action} />}
        {answer}
        {dialog}
      </section>
    );

  return (
    <>
      <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby={`${id}-about`}>
        <h2 id={`${id}-about`} className="text-base font-semibold text-fg">
          {t("runs.pending.description")}
        </h2>
        {action.description && <p className="text-sm whitespace-pre-wrap text-fg">{action.description}</p>}
        <dl className={DETAILS_CLASS}>
          <dt className="text-fg-muted">{t("runs.pending.kind_label")}</dt>
          <dd>{t(`runs.pending.kind.${action.kind}`)}</dd>
          <dt className="text-fg-muted">{t("runs.pending.run")}</dt>
          <dd>
            <RunLink runId={action.run_id} />
          </dd>
          <dt className="text-fg-muted">{t("runs.pending.deadline")}</dt>
          <dd>
            <Deadline action={action} />
          </dd>
          <dt className="text-fg-muted">{t("runs.pending.creator")}</dt>
          <dd data-testid="pending-creator">{creatorText(action, me, t, nameOf)}</dd>
        </dl>
        {change}
      </section>
      {answer}
      {dialog}
    </>
  );
}

/** "Answer by Nov 30, 5:00 PM, then rejected." — one line in a card. */
function InlineDeadline({ action }: { action: PendingAction }) {
  const t = useT();
  const { i18n } = useTranslation();
  const when = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(action.deadline!));
  const outcome = action.deadline_outcome ? t(`runs.pending.outcome.${action.deadline_outcome}`) : null;
  return (
    <p className="text-sm text-fg-muted" data-testid="pending-deadline">
      {outcome ? t("runs.pending.inline_deadline", { when, outcome }) : when}
    </p>
  );
}

/** An answered request: who answered and how, when, and the comment; in a card, one line and the comment. */
function Answered({ action, done, card, nameOf }: { action: PendingAction; done: Done | null; card: boolean; nameOf(userId: string): string }) {
  const t = useT();
  const me = useMe();
  const { i18n } = useTranslation();
  const said = done && (
    <p role="status" className="text-sm text-fg">
      {t(done === "submitted" ? "runs.form.done" : done === "approved" ? "runs.pending.done_approved" : "runs.pending.done_rejected")}
    </p>
  );
  if (card) {
    const by = action.answered_by?.kind === "user" && action.answered_by.id === me.user_id ? t("runs.pending.inline_you") : answererText(action, me, t, nameOf);
    const line =
      action.status === "approved" || action.status === "rejected"
        ? t(`runs.pending.inline_answered_${action.status}`, { name: by })
        : action.status === "expired" || action.status === "cancelled"
          ? t(`runs.pending.inline_answered_${action.status}`)
          : null;
    return (
      <div className="grid gap-1" data-testid="pending-answer">
        {said}
        {line && !done && <p className="text-sm text-fg-muted">{line}</p>}
        {action.comment && (
          <p data-testid="pending-comment" className="text-sm whitespace-pre-wrap text-fg-muted">
            {action.comment}
          </p>
        )}
      </div>
    );
  }
  const dateTime = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  return (
    <section className="grid gap-2 rounded-lg border border-border bg-surface p-4" aria-labelledby="pending-answer" data-testid="pending-answer">
      <h2 id="pending-answer" className="text-base font-semibold text-fg">
        {t("runs.pending.answered")}
      </h2>
      {said}
      <dl className={DETAILS_CLASS}>
        <dt className="text-fg-muted">{t("runs.pending.answered_by")}</dt>
        <dd>{answererText(action, me, t, nameOf)}</dd>
        {action.answered_at && (
          <>
            <dt className="text-fg-muted">{t("runs.pending.answered_at")}</dt>
            <dd>
              <time dateTime={action.answered_at}>{dateTime.format(new Date(action.answered_at))}</time>
            </dd>
          </>
        )}
        <dt className="text-fg-muted">{t("runs.pending.comment")}</dt>
        <dd data-testid="pending-comment" className="whitespace-pre-wrap">
          {action.comment || <span className="text-fg-muted">{t("runs.pending.no_comment")}</span>}
        </dd>
      </dl>
    </section>
  );
}

/** One action by id, in a card: read, then drawn; a refused read says why. */
export function PendingActionById({ actionId, onAnswered }: { actionId: string; onAnswered?(answered: PendingAction): void }) {
  const t = useT();
  const action = usePendingAction(actionId);
  if (action.isError) return <ApiErrorMessage error={asErrorBody(action.error)} />;
  if (!action.data) return <p className="text-sm text-fg-muted">{t("shell.loading")}</p>;
  return <PendingActionInline action={action.data} onAnswered={onAnswered} />;
}

/**
 * What a run waits on, answered in place: its open request while it is `waiting`, and the one the person
 * answered here after that. `seen` is how many `run.pending_action.*` events the run has had, so a request
 * raised or answered while the run stays `waiting` is read again at once. Nothing while there is nothing
 * to answer (a run waiting on something else, or before the service has said).
 */
export function RunNeedsYou({ runId, status, seen }: { runId: string; status: RunStatus; seen: number }) {
  const waiting = status === "waiting";
  const open = useOpenAction(runId, status, waiting, seen);
  const [answeredHere, setAnsweredHere] = useState<string | null>(null);
  const shown = waiting && typeof open === "string" ? open : answeredHere;
  if (shown === null) return null;
  return (
    <div className="grid gap-1.5" data-testid="run-needs-you" data-action={shown}>
      <PendingActionById key={shown} actionId={shown} onAnswered={(answered) => setAnsweredHere(answered.id)} />
    </div>
  );
}
