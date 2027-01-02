// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The approval link page** (M13 section 3 *Chat and email approvals*, ruling R16; phase 4 Task 7d):
 * where a Mattermost, Telegram or email approval lands, at `/approve/<pending action id>#<link>`.
 *
 * **It works signed in or signed out, and never with the session.** Every call presents the link's
 * own `approval_link` credential (`createLinkClient`), which M01 admits only for this one pending
 * action, as its one recipient, while the action waits for an answer (oaf-api#495). The credential
 * was taken out of the address bar before this drew (`takeApprovalLink`, in `Routes`), lives in
 * memory only, is never put in a URL, and the page asks for no referrer while it is open.
 *
 * **What it asks is shown before it is answered**: the subject, the description, the deadline and,
 * for an `assistant_change`, the platform-rendered diff (repository rule 9). The page never decides
 * anything itself: approve and reject each send the person's answer, with their comment.
 *
 * **It reads like the request's own page** (oaf-ui#137): the state in one word beside the title
 * ("Needs you", then Approved or Rejected), the kind under it, the deadline in the same sentence,
 * the comment folded under "Add a comment", and Reject before the one primary, Approve. Both answer
 * at once: no dialog asks again.
 *
 * **Refusals are said plainly, by code** (never by parsing `message`):
 * - no credential at all (a reload, or a link copied without its end) — open it again from the message;
 * - `auth.unauthenticated` — the link has expired (links last at most 24 hours);
 * - `auth.forbidden` or `pending_action.not_found` — used already, or not for this person: M01 gives
 *   the same answer to both on purpose, so the page cannot tell them apart and does not pretend to;
 * - anything else — by its `message_key`, like every screen.
 *
 * A **site card** (`host_access`, OpenAgenticFramework#55) is answered here with Deny or Allow once.
 * Always for this agent stores a grant under the person's own session, which a link never is, so the
 * page says where to answer for that instead (only on an agent's run: a workflow's card has no always).
 *
 * A **form** is not answered through a link (M01 admits a link only to approve or reject), so a form
 * says to open it in the workspace, where `FormAnswer` takes it with the person's session.
 */
import { Check, CircleCheck, Clock, Lock, TimerOff, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { createLinkClient } from "../../api/approvalLink";
import { asErrorBody, isApiErrorBody, type ApiErrorBody } from "../../api/errors";
import type { components } from "../../api/schema";
import type { SessionHolder } from "../../api/session";
import { Button } from "../../ds/components/button";
import { cn } from "../../ds/cn";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { RequestDescription } from "../m15/requestWords";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { usePageTitle } from "../../ds/patterns/Page";
import { Loading } from "../../ds/patterns/Loading";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import approvalLinkScreenWords from "../../i18n/lazy/approvalLinkScreen.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { Link } from "../../shell/router";
import { siteAskOf } from "../m09/approvalSubject";
import { ChangeDiff, CommentDisclosure } from "../m09/PendingActionInline";
import { PendingStatusBadge } from "../m09/PendingActionShared";

addCatalogue(approvalLinkScreenWords);
addCatalogue(runsScreenWords);

type PendingAction = components["schemas"]["PendingAction"];

/** Refusals that mean "this link cannot be used", each with the page's own sentence. */
const LINK_REFUSALS: Record<string, string> = {
  "auth.unauthenticated": "approval_link.expired",
  "auth.forbidden": "approval_link.used",
  "pending_action.not_found": "approval_link.used",
  "pending_action.already_answered": "approval_link.used",
};

const SUBJECT_KEY: Partial<Record<PendingAction["kind"], string>> = {
  tool_approval: "runs.pending.tool_subject",
  unknown_outcome: "runs.pending.unknown_outcome_subject",
};

function subjectOf(action: PendingAction, t: Translate): string {
  const key = SUBJECT_KEY[action.kind];
  return key && action.tool_id ? t(key, { tool: action.tool_id }) : action.subject;
}

/** Asks for no referrer while the page is open: nothing it links to learns where the person came from. */
function useNoReferrer(): void {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

function Frame({ title, badge, children }: { title: string; badge?: ReactNode; children: ReactNode }) {
  const t = useT();
  usePageTitle(title);
  return (
    <main className="oaf-plate mx-auto grid w-full max-w-2xl grid-cols-1 gap-4 p-6 md:p-8">
      <p className="text-sm font-medium text-fg-muted">{t("app.title")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 text-2xl font-semibold wrap-anywhere text-fg">{title}</h1>
        {badge}
      </div>
      {children}
    </main>
  );
}

/**
 * Why a link cannot be used, in the look of its cause (feedback states, F-060): a link out of time is a
 * warning (amber, a stopped timer, which tilts once); a link already used, not for this person, or missing
 * its key is blocked (amber tint, a lock that settles). Neither is a failure, so neither is the red alert;
 * the page's title says it and this says why, politely.
 */
function LinkNotice({ messageKey, testId }: { messageKey: string; testId: string }) {
  const t = useT();
  const expired = messageKey === "approval_link.expired";
  const Icon = expired ? TimerOff : Lock;
  return (
    <div
      role="status"
      data-testid={testId}
      data-tone={expired ? "warning" : "blocked"}
      className={cn("fb-enter flex items-start gap-2 rounded-md border px-3 py-2 text-sm text-fg", expired ? "border-transparent bg-warning-bg" : "border-transparent bg-blocked-bg")}
    >
      <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", expired ? "fb-tilt-once text-warning" : "fb-settle text-blocked")} />
      <p>{t(messageKey)}</p>
    </div>
  );
}

/** A refusal that ends the page: what happened, in one plain sentence, and nothing to press. */
function Refused({ error, testId }: { error: ApiErrorBody | null; testId: string }) {
  const t = useT();
  const key = error ? LINK_REFUSALS[error.error.code] : "approval_link.incomplete";
  return (
    <Frame title={t("approval_link.cannot_use_title")}>
      {key ? (
        <LinkNotice messageKey={key} testId={testId} />
      ) : (
        <ApiErrorMessage error={error!} />
      )}
      <p className="text-sm text-fg-muted">{t("approval_link.cannot_use_body")}</p>
    </Frame>
  );
}

export default function ApprovalLinkPage({ actionId, credential, session }: { actionId: string; credential: string | null; session: SessionHolder }) {
  useNoReferrer();
  if (credential === null) return <Refused error={null} testId="approval-link-refused" />;
  return <WithLink actionId={actionId} credential={credential} session={session} />;
}

function WithLink({ actionId, credential, session }: { actionId: string; credential: string; session: SessionHolder }) {
  const t = useT();
  const { i18n } = useTranslation();
  const client = useMemo(() => createLinkClient(session, credential), [session, credential]);
  // Read once, and outside the shared query cache: what a link reads is not the session's, and the
  // cache is cleared whenever the session settles (`ApiProvider`), which would read it again. The
  // ref keeps StrictMode's second mount from sending a second read.
  const [read, setRead] = useState<{ data?: PendingAction; error?: ApiErrorBody }>({});
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const { data, error } = await client.GET("/v1/pending-actions/{action_id}", { params: { path: { action_id: actionId } } });
        if (!data) throw error;
        setRead({ data });
      } catch (thrown) {
        setRead({ error: asErrorBody(thrown) });
      }
    })();
  }, [client, actionId]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [refusal, setRefusal] = useState<ApiErrorBody | null>(null);
  const [answered, setAnswered] = useState<PendingAction | null>(null);

  if (read.error) return <Refused error={read.error} testId="approval-link-refused" />;
  if (!read.data) return <Frame title={t("approval_link.title")}>{<Loading />}</Frame>;
  if (refusal && LINK_REFUSALS[refusal.error.code]) return <Refused error={refusal} testId="approval-link-refused" />;

  const action = answered ?? read.data;
  const isSite = action.kind === "host_access";
  const site = siteAskOf(action);
  const dateTime = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });

  const decide = async (decision: "approve" | "reject") => {
    setBusy(decision);
    setRefusal(null);
    try {
      const options = { params: { path: { action_id: actionId } }, body: { comment: comment.trim() === "" ? null : comment } };
      const { data, error } =
        decision === "approve"
          ? await client.POST("/v1/pending-actions/{action_id}/approve", options)
          : await client.POST("/v1/pending-actions/{action_id}/reject", options);
      if (!data) throw error;
      setAnswered(data);
    } catch (thrown) {
      setRefusal(isApiErrorBody(thrown) ? thrown : asErrorBody(thrown));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Frame title={subjectOf(action, t)} badge={<PendingStatusBadge status={action.status} />}>
      <p className="text-sm text-fg-muted" data-testid="approval-kind">
        {t(`runs.pending.kind.${action.kind}`)}
      </p>
      {action.status === "open" && action.deadline && (
        <p className="flex items-start gap-2 text-sm text-fg" data-testid="approval-deadline">
          <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-muted" />
          <span>
            {isSite && action.deadline_outcome === "reject"
              ? t("runs.pending.site.deadline_line", { when: dateTime.format(new Date(action.deadline)) })
              : t(`runs.pending.deadline_line.${action.deadline_outcome ?? "none"}`, { when: dateTime.format(new Date(action.deadline)) })}
          </span>
        </p>
      )}
      <section className="grid gap-3" aria-labelledby="approval-about">
        <h2 id="approval-about" className="text-lg font-semibold text-fg">
          {t("runs.pending.description")}
        </h2>
        {action.description && <RequestDescription text={action.description} testId="pending-description" />}
        {/* A link never reads what a run would send (the service leaves it out, #27): this says so and where to read it. */}
        {action.kind === "tool_approval" && action.status === "open" && (
          <p className="text-sm text-fg" data-testid="approval-call-note">
            {t("approval_link.call_note")}{" "}
            <Link href={`/runs/pending/${encodeURIComponent(action.id)}`} className="text-accent underline underline-offset-4">
              {t("approval_link.form_open")}
            </Link>
          </p>
        )}
        {action.change_diff && <ChangeDiff diff={action.change_diff} level={3} />}
      </section>

      {answered ? (
        <div role="status" data-testid="approval-done" className="fb-enter flex items-start gap-2 rounded-md border border-transparent bg-success-bg px-3 py-2 text-sm text-fg">
          <DrawIcon icon={CircleCheck} className="mt-0.5 size-4 shrink-0 text-success" />
          <p>{t(`approval_link.${isSite ? "site_done" : "done"}_${answered.status === "approved" ? "approved" : "rejected"}`)}</p>
        </div>
      ) : action.status !== "open" ? (
        <LinkNotice messageKey="approval_link.used" testId="approval-link-refused" />
      ) : action.kind === "form" ? (
        // Not answerable through a link (F-091): the blocked look, a lock beside the words and the way to the workspace.
        <p className="inline-flex items-start gap-2 text-sm text-fg" data-testid="approval-form-note">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-blocked" />
          <span>
            {t("approval_link.form_note")}{" "}
            <Link href={`/runs/pending/${encodeURIComponent(action.id)}`} className="text-accent underline underline-offset-4">
              {t("approval_link.form_open")}
            </Link>
          </span>
        </p>
      ) : (
        <section className="grid gap-3" aria-labelledby="approval-answer">
          <h2 id="approval-answer" className="text-lg font-semibold text-fg">
            {t("approval_link.answer_title")}
          </h2>
          <p className="text-sm text-fg-muted">{t(isSite ? "approval_link.site_answer_body" : "approval_link.answer_body")}</p>
          {refusal && <ApiErrorMessage error={refusal} />}
          <CommentDisclosure value={comment} onChange={setComment} disabled={busy !== null} />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void decide("reject")} busy={busy === "reject"} busyLabel={t("ds.busy.sending")} disabled={busy === "approve"}>
              <X aria-hidden />
              {t(isSite ? "runs.pending.site.deny" : "runs.pending.reject")}
            </Button>
            <Button onClick={() => void decide("approve")} busy={busy === "approve"} busyLabel={t("ds.busy.sending")} disabled={busy === "reject"}>
              <Check aria-hidden />
              {t(isSite ? "runs.pending.site.allow_once" : "runs.pending.approve")}
            </Button>
          </div>
          {site?.of === "agent" && (
            <p className="text-sm text-fg-muted" data-testid="approval-site-always-note">
              {t("approval_link.site_always_note")}{" "}
              <Link href={`/runs/pending/${encodeURIComponent(action.id)}`} className="text-accent underline underline-offset-4">
                {t("approval_link.form_open")}
              </Link>
            </p>
          )}
        </section>
      )}
    </Frame>
  );
}
