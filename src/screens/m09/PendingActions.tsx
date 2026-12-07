// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Pending actions** (oaf-ui#10, M09 *Pending actions*): the list at `/runs/pending` and one action
 * at `/runs/pending/<id>`, where it is approved or rejected with a comment.
 *
 * **Open first.** `listPendingActions` answers newest first whatever the status, so the list opens
 * filtered to `open` — what is waiting on somebody — and "All" shows the rest in the service's own
 * order. Sorting one page open-first in the browser would put an open action from page two after a
 * closed one from page one, which reads as an order and is not one.
 *
 * **The creator rule is the service's; the screen only says it in advance.** An action a *person*
 * created (`created_by_kind` session, API key or delegation) is never answered by that person
 * (`pending_action.self_answer`); one a *run* created may be answered by anybody permitted, the
 * person who started the run included. So the buttons are disabled, with M9's own sentence, exactly
 * when the creator is a person and `created_by_subject` is the signed-in user — and a refusal the
 * service gives anyway (another credential of the same person) is still shown by its key.
 *
 * **An answer is asked once, in a dialog,** because it cannot be changed. A second answer — somebody
 * else got there between the page loading and the click — is `pending_action.already_answered`; the
 * dialog shows it and the action is read again, so the page then shows who answered and how.
 *
 * **A form is answered with its values, not a yes or no** (`FormAnswer`, Task 7d): its fields come
 * from the action's `form_schema` and `submitPendingActionForm` sends them.
 */
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, isApiErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi, useMe, type Me } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../ds/components/table";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge, type BadgeTone } from "../../ds/patterns/Badge";
import { DETAILS_CLASS } from "../../ds/patterns/Details";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT, type Translate } from "../../i18n";
import { lazyRoute } from "../../lazyRoute";
import { Link } from "../../shell/router";
import { useActionSubject } from "./approvalSubject";
import { connectionKindOf } from "./connectionForm";
import { FormAnswer } from "./FormAnswer";
import { PagerControls, usePager } from "../shared/Pager";

const InlineConnectionSetup = lazyRoute(() => import("../m15/InlineConnectionSetup"));

export type PendingAction = components["schemas"]["PendingAction"];
type PendingStatus = PendingAction["status"];

/** A screenful; `listPendingActions` allows 1..200. */
export const PENDING_PAGE = 25;
export const PENDING_KEY = ["pending-actions"] as const;

const STATUSES: readonly PendingStatus[] = ["open", "approved", "rejected", "expired", "cancelled"];
const ALL = "all";
const PERSON_KINDS = new Set<PendingAction["created_by_kind"]>(["session", "api_key", "delegation"]);

/** Whether `me` created this action themselves, which is what `pending_action.self_answer` refuses. */
export function isOwnAction(action: PendingAction, me: Pick<Me, "user_id">): boolean {
  return PERSON_KINDS.has(action.created_by_kind) && action.created_by_subject === me.user_id;
}

const STATUS_TONE: Record<PendingStatus, BadgeTone> = { open: "neutral", approved: "ok", rejected: "danger", expired: "neutral", cancelled: "neutral" };

function PendingStatusBadge({ status }: { status: PendingStatus }) {
  const t = useT();
  return (
    <span data-pending-status={status} className="inline-flex">
      <Badge tone={STATUS_TONE[status]}>{t(`runs.pending.status.${status}`)}</Badge>
    </span>
  );
}

function creatorText(action: PendingAction, me: Me, t: Translate): string {
  if (action.created_by_kind === "run") return t("runs.pending.created_by_run");
  if (isOwnAction(action, me)) return t("runs.pending.created_by_you");
  const id = action.created_by_subject ?? "";
  return action.created_by_kind === "api_key" ? t("runs.pending.created_by_key", { id }) : t("runs.pending.created_by_person", { id });
}

function Deadline({ action }: { action: PendingAction }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (!action.deadline) return <span className="text-fg-muted">{t("runs.pending.no_deadline")}</span>;
  const when = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(action.deadline));
  return (
    <span data-testid="pending-deadline">
      <time dateTime={action.deadline}>{when}</time>
      {action.deadline_outcome && (
        <span className="text-fg-muted">
          {" "}
          {t("runs.pending.deadline_then", { outcome: t(`runs.pending.outcome.${action.deadline_outcome}`) })}
        </span>
      )}
    </span>
  );
}

function RunLink({ runId }: { runId: string | null }) {
  const t = useT();
  if (!runId) return <span className="text-fg-muted">{t("runs.pending.no_run")}</span>;
  return (
    <Link href={`/runs/${encodeURIComponent(runId)}`} className="font-mono text-xs text-accent underline-offset-4 hover:underline">
      {runId}
    </Link>
  );
}

/** `/runs/pending`: the workspace's pending actions, open ones by default. */
export default function PendingActions() {
  const t = useT();
  const client = useApi();
  const me = useMe();
  const subjectOf = useActionSubject();
  const [status, setStatus] = useState<PendingStatus | typeof ALL>("open");
  const pager = usePager(status);
  const list = useQuery({
    queryKey: [...PENDING_KEY, { status, cursor: pager.cursor }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/pending-actions", {
        params: { query: { limit: PENDING_PAGE, cursor: pager.cursor, status: status === ALL ? undefined : status } },
      });
      if (!data) throw error;
      return data;
    },
  });
  const items = list.data?.items;

  return (
    <Page>
      <PageHeader title={t("runs.pending.title")} />
      <p className="text-sm text-fg-muted">{t("runs.pending.intro")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span id="pending-filter" className="text-sm text-fg-muted">
          {t("runs.pending.filter")}
        </span>
        <Select value={status} onValueChange={(v) => setStatus(v as PendingStatus | typeof ALL)}>
          <SelectTrigger aria-labelledby="pending-filter" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s === "open" ? t("runs.pending.filter_open") : t(`runs.pending.status.${s}`)}
              </SelectItem>
            ))}
            <SelectItem value={ALL}>{t("runs.pending.filter_all")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {list.isError && <ApiErrorMessage error={asErrorBody(list.error)} />}
      {items && items.length === 0 && !pager.hasPrevious ? (
        <div className="grid gap-1 rounded-lg border border-dashed border-border-strong bg-surface p-6 text-center">
          <h2 className="text-base font-semibold text-fg">{status === "open" ? t("runs.pending.empty_open_title") : t("runs.pending.empty_title")}</h2>
          <p className="text-sm text-fg-muted">{status === "open" ? t("runs.pending.empty_open_body") : t("runs.pending.empty_body")}</p>
        </div>
      ) : (
        items && (
          <Table aria-label={t("runs.pending.title")}>
            <TableHeader>
              <TableRow>
                <TableHead>{t("runs.pending.subject")}</TableHead>
                <TableHead>{t("runs.pending.kind_label")}</TableHead>
                <TableHead>{t("runs.pending.run")}</TableHead>
                <TableHead>{t("runs.pending.deadline")}</TableHead>
                <TableHead>{t("runs.pending.creator")}</TableHead>
                <TableHead>{t("runs.pending.status_label")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((action) => (
                <TableRow key={action.id} data-pending-id={action.id}>
                  <TableCell>
                    <Link href={`/runs/pending/${encodeURIComponent(action.id)}`} className="text-accent underline-offset-4 hover:underline">
                      {subjectOf(action)}
                    </Link>
                  </TableCell>
                  <TableCell>{t(`runs.pending.kind.${action.kind}`)}</TableCell>
                  <TableCell>
                    <RunLink runId={action.run_id} />
                  </TableCell>
                  <TableCell>
                    <Deadline action={action} />
                  </TableCell>
                  <TableCell>{creatorText(action, me, t)}</TableCell>
                  <TableCell>
                    <PendingStatusBadge status={action.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )
      )}
      <PagerControls pager={pager} nextCursor={list.data?.next_cursor} busy={list.isFetching} />
    </Page>
  );
}

/** `/runs/pending/<id>`: one pending action, and its answer. */
export function PendingActionPage({ actionId }: { actionId: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useApi();
  const me = useMe();
  const query = useQuery({
    queryKey: [...PENDING_KEY, "one", actionId],
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/pending-actions/{action_id}", { params: { path: { action_id: actionId } } });
      if (!data) throw error;
      return data;
    },
  });
  const [deciding, setDeciding] = useState<"approve" | "reject" | null>(null);
  const [done, setDone] = useState<"approved" | "rejected" | "submitted" | null>(null);
  const subjectOf = useActionSubject();
  const queryClient = useQueryClient();

  const back = (
    <Link href="/runs/pending" className="text-sm text-accent underline-offset-4 hover:underline">
      {t("runs.pending.back")}
    </Link>
  );
  if (query.isPending) return <p className="text-sm text-fg-muted">{t("shell.loading")}</p>;
  if (query.isError)
    return (
      <Page>
        {back}
        <ApiErrorMessage error={asErrorBody(query.error)} />
      </Page>
    );

  const action = query.data;
  const own = isOwnAction(action, me);
  const isForm = action.kind === "form";
  const dateTime = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });

  return (
    <Page className="gap-6">
      {back}
      <PageHeader title={subjectOf(action)}>
        <PendingStatusBadge status={action.status} />
      </PageHeader>
      <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="pending-about">
        <h2 id="pending-about" className="text-base font-semibold text-fg">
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
          <dd data-testid="pending-creator">{creatorText(action, me, t)}</dd>
        </dl>
        {action.change_diff && (
          <>
            <h3 className="text-sm font-semibold text-fg">{t("runs.pending.change")}</h3>
            <pre className="overflow-x-auto rounded-md border border-border bg-surface-muted p-3 font-mono text-xs whitespace-pre text-fg">{action.change_diff}</pre>
          </>
        )}
      </section>

      {action.status !== "open" ? (
        <section className="grid gap-2 rounded-lg border border-border bg-surface p-4" aria-labelledby="pending-answer" data-testid="pending-answer">
          <h2 id="pending-answer" className="text-base font-semibold text-fg">
            {t("runs.pending.answered")}
          </h2>
          {done && (
            <p role="status" className="text-sm text-fg">
              {t(done === "submitted" ? "runs.form.done" : done === "approved" ? "runs.pending.done_approved" : "runs.pending.done_rejected")}
            </p>
          )}
          <dl className={DETAILS_CLASS}>
            <dt className="text-fg-muted">{t("runs.pending.answered_by")}</dt>
            <dd>{action.answered_by_kind === "deadline" ? t("runs.pending.by_deadline") : (action.answered_by?.id ?? "")}</dd>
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
      ) : connectionKindOf(action) !== null ? (
        <Suspense>
          <InlineConnectionSetup action={action} />
        </Suspense>
      ) : isForm ? (
        <>
          {own && <p className="text-sm text-fg-muted" data-testid="pending-self-note">{t("runs.pending.self_note")}</p>}
          <FormAnswer
            action={action}
            disabled={own}
            onAnswered={(answered) => {
              queryClient.setQueryData([...PENDING_KEY, "one", action.id], answered);
              setDone("submitted");
            }}
          />
        </>
      ) : (
        <section className="grid gap-3" aria-label={t("runs.pending.answered")}>
          {own && <p className="text-sm text-fg-muted" data-testid="pending-self-note">{t("runs.pending.self_note")}</p>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setDeciding("approve")} disabled={own}>
              <Check aria-hidden />
              {t("runs.pending.approve")}
            </Button>
            <Button variant="secondary" onClick={() => setDeciding("reject")} disabled={own}>
              <X aria-hidden />
              {t("runs.pending.reject")}
            </Button>
          </div>
        </section>
      )}

      {deciding && (
        <AnswerDialog
          action={action}
          decision={deciding}
          onClose={() => setDeciding(null)}
          onAnswered={(answered) => {
            setDone(answered.status === "approved" ? "approved" : "rejected");
            setDeciding(null);
          }}
        />
      )}
    </Page>
  );
}

/** Codes after which what is on screen is out of date: the action is read again to show why. */
const STALE_CODES = new Set(["pending_action.already_answered", "pending_action.expired", "pending_action.not_found"]);

export function AnswerDialog({
  action,
  decision,
  onClose,
  onAnswered,
}: {
  action: PendingAction;
  decision: "approve" | "reject";
  onClose(): void;
  onAnswered(answered: PendingAction): void;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const subjectOf = useActionSubject();
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const answer = async () => {
    setBusy(true);
    setError(null);
    try {
      const options = { params: { path: { action_id: action.id } }, body: { comment: comment.trim() === "" ? null : comment } };
      const { data, error: refused } =
        decision === "approve"
          ? await client.POST("/v1/pending-actions/{action_id}/approve", options)
          : await client.POST("/v1/pending-actions/{action_id}/reject", options);
      if (!data) throw refused;
      queryClient.setQueryData([...PENDING_KEY, "one", action.id], data);
      void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
      // The run it held moves on (or fails): any run on screen is out of date.
      void queryClient.invalidateQueries({ queryKey: ["runs"] });
      onAnswered(data);
    } catch (thrown) {
      const body = asErrorBody(thrown);
      setError(body);
      // The dialog stays with the refusal; the page behind it catches up with what happened.
      if (isApiErrorBody(thrown) && STALE_CODES.has(body.error.code)) void queryClient.invalidateQueries({ queryKey: PENDING_KEY });
    } finally {
      setBusy(false);
    }
  };

  const approving = decision === "approve";
  return (
    <Dialog open onOpenChange={(isOpen) => !isOpen && !busy && onClose()}>
      <DialogContent>
        <DialogTitle>{t(approving ? "runs.pending.confirm_approve_title" : "runs.pending.confirm_reject_title")}</DialogTitle>
        <DialogDescription>{t(approving ? "runs.pending.confirm_approve_body" : "runs.pending.confirm_reject_body")}</DialogDescription>
        <p className="text-sm font-medium text-fg">{subjectOf(action)}</p>
        {error && <ApiErrorMessage error={error} />}
        {error && STALE_CODES.has(error.error.code) ? (
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {t("runs.pending.close")}
            </Button>
          </DialogFooter>
        ) : (
          <>
            <Field label={t("runs.pending.comment_label")}>{(p) => <Textarea {...p} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />}</Field>
            <DialogFooter>
              <Button variant="secondary" onClick={onClose} disabled={busy}>
                {t("runs.pending.keep")}
              </Button>
              <Button variant={approving ? "primary" : "danger"} onClick={() => void answer()} disabled={busy}>
                {t(approving ? "runs.pending.confirm_approve" : "runs.pending.confirm_reject")}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
