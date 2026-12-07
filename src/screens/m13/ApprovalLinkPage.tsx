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
 * **Refusals are said plainly, by code** (never by parsing `message`):
 * - no credential at all (a reload, or a link copied without its end) — open it again from the message;
 * - `auth.unauthenticated` — the link has expired (links last at most 24 hours);
 * - `auth.forbidden` or `pending_action.not_found` — used already, or not for this person: M01 gives
 *   the same answer to both on purpose, so the page cannot tell them apart and does not pretend to;
 * - anything else — by its `message_key`, like every screen.
 *
 * A **form** is not answered through a link (M01 admits a link only to approve or reject), so a form
 * says to open it in the workspace, where `FormAnswer` takes it with the person's session.
 */
import { Check, CircleAlert, CircleCheck, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { createLinkClient } from "../../api/approvalLink";
import { asErrorBody, isApiErrorBody, type ApiErrorBody } from "../../api/errors";
import type { components } from "../../api/schema";
import type { SessionHolder } from "../../api/session";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { usePageTitle } from "../../ds/patterns/Page";
import { useT, type Translate } from "../../i18n";
import { Link } from "../../shell/router";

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

function Frame({ title, children }: { title: string; children: ReactNode }) {
  const t = useT();
  usePageTitle(title);
  return (
    <main className="mx-auto grid w-full max-w-2xl grid-cols-1 gap-4 p-6 md:p-8">
      <p className="text-sm font-medium text-fg-muted">{t("app.title")}</p>
      <h1 className="text-2xl font-semibold wrap-anywhere text-fg">{title}</h1>
      {children}
    </main>
  );
}

/** A refusal that ends the page: what happened, in one plain sentence, and nothing to press. */
function Refused({ error, testId }: { error: ApiErrorBody | null; testId: string }) {
  const t = useT();
  const key = error ? LINK_REFUSALS[error.error.code] : "approval_link.incomplete";
  return (
    <Frame title={t("approval_link.cannot_use_title")}>
      {key ? (
        <div role="alert" data-testid={testId} className="flex items-start gap-2 rounded-md border border-danger bg-surface px-3 py-2 text-sm text-danger">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p>{t(key)}</p>
        </div>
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
  if (!read.data) return <Frame title={t("approval_link.title")}>{<p className="text-sm text-fg-muted">{t("shell.loading")}</p>}</Frame>;
  if (refusal && LINK_REFUSALS[refusal.error.code]) return <Refused error={refusal} testId="approval-link-refused" />;

  const action = answered ?? read.data;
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
    <Frame title={subjectOf(action, t)}>
      <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="approval-about">
        <h2 id="approval-about" className="text-base font-semibold text-fg">
          {t("runs.pending.description")}
        </h2>
        {action.description && <p className="text-sm whitespace-pre-wrap text-fg">{action.description}</p>}
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-fg-muted">{t("runs.pending.kind_label")}</dt>
          <dd>{t(`runs.pending.kind.${action.kind}`)}</dd>
          <dt className="text-fg-muted">{t("runs.pending.deadline")}</dt>
          <dd>
            {action.deadline ? (
              <>
                <time dateTime={action.deadline}>{dateTime.format(new Date(action.deadline))}</time>
                {action.deadline_outcome && (
                  <span className="text-fg-muted"> {t("runs.pending.deadline_then", { outcome: t(`runs.pending.outcome.${action.deadline_outcome}`) })}</span>
                )}
              </>
            ) : (
              <span className="text-fg-muted">{t("runs.pending.no_deadline")}</span>
            )}
          </dd>
        </dl>
        {action.change_diff && (
          <>
            <h3 className="text-sm font-semibold text-fg">{t("runs.pending.change")}</h3>
            <pre data-testid="approval-diff" className="overflow-x-auto rounded-md border border-border bg-surface-muted p-3 font-mono text-xs whitespace-pre text-fg">
              {action.change_diff}
            </pre>
          </>
        )}
      </section>

      {answered ? (
        <div role="status" data-testid="approval-done" className="flex items-start gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm text-fg">
          <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-status-done" />
          <p>{t(answered.status === "approved" ? "approval_link.done_approved" : "approval_link.done_rejected")}</p>
        </div>
      ) : action.status !== "open" ? (
        <div role="alert" data-testid="approval-link-refused" className="flex items-start gap-2 rounded-md border border-danger bg-surface px-3 py-2 text-sm text-danger">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p>{t("approval_link.used")}</p>
        </div>
      ) : action.kind === "form" ? (
        <p className="text-sm text-fg-muted" data-testid="approval-form-note">
          {t("approval_link.form_note")}{" "}
          <Link href={`/runs/pending/${encodeURIComponent(action.id)}`} className="text-accent underline underline-offset-4">
            {t("approval_link.form_open")}
          </Link>
        </p>
      ) : (
        <section className="grid gap-3" aria-labelledby="approval-answer">
          <h2 id="approval-answer" className="text-base font-semibold text-fg">
            {t("approval_link.answer_title")}
          </h2>
          <p className="text-sm text-fg-muted">{t("approval_link.answer_body")}</p>
          {refusal && <ApiErrorMessage error={refusal} />}
          <Field label={t("runs.pending.comment_label")}>
            {(p) => <Textarea {...p} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} disabled={busy !== null} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void decide("approve")} disabled={busy !== null}>
              <Check aria-hidden />
              {t("runs.pending.approve")}
            </Button>
            <Button variant="danger" onClick={() => void decide("reject")} disabled={busy !== null}>
              <X aria-hidden />
              {t("runs.pending.reject")}
            </Button>
          </div>
        </section>
      )}
    </Frame>
  );
}
