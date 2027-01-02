// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One request's own page**, `/runs/pending/<id>` (mockup `needs-you.html`, states detail, answered and
 * own; oaf-ui#137). It is where a link from the inbox, an email or a chat lands.
 *
 * - **The header asks and answers.** The title is what is asked, beside its state in one word ("Needs
 *   you"); under it, its kind, what is waiting on it (the agent or workflow, by name, linked) and who
 *   asked. At the end, Reject and the page's one primary, Approve.
 * - **Approve and Reject answer at once** (a product decision, oaf-ui#137): no dialog asks again, as in
 *   the run's card and the approval dock. The optional comment is folded under "Add a comment". A second
 *   answer (somebody else got there first) is `pending_action.already_answered`: it is said, and the
 *   request is read again, so the page then shows who answered and how.
 * - **What is asked** is shown before it is answered: the description and, for an `assistant_change`,
 *   the platform-rendered change. A form is answered with its values (`FormAnswer`), a connection by
 *   making it (`InlineConnectionSetup`).
 * - **The run it holds**: what ran, how it started and when, its id to quote, its state, and "Open its
 *   run", where the request can be answered with the run in view (decision 24).
 * - **A request you made** cannot be answered by you (`pending_action.self_answer`): the page says so in
 *   a banner, with the link to send to whoever can, and offers no answer.
 */
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Clock, Copy, X } from "lucide-react";
import { Suspense, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { useMe } from "../../api/react";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button, buttonVariants } from "../../ds/components/button";
import { ApiErrorBanner } from "../../ds/patterns/ApiErrorMessage";
import { RequestDescription } from "../m15/requestWords";
import { AnswerError } from "../shared/AnswerError";
import { Banner } from "../../ds/patterns/Banner";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { copyText } from "../../ds/patterns/copy";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { lazyRoute } from "../../lazyRoute";
import { Link } from "../../shell/router";
import { DefinitionUnavailable, isUnavailable } from "../shared/DefinitionUnavailable";
import { addCatalogue } from "../../i18n/lazy";
import needsYouWords from "../../i18n/lazy/needsYou.json";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { useSiteAsk, useSubject } from "./approvalSubject";
import { connectionKindOf } from "./connectionForm";
import { FormAnswer } from "./FormAnswer";
import { AnsweredHere, ChangeDiff, CommentDisclosure, SiteAnswerButtons, answeredLine, useAnswer, usePendingAction, usePersonName, type Done } from "./PendingActionInline";
import { askedByText, useHeldRun, useWhatRan } from "./PendingActions";
import { ANSWERED_BADGE, PENDING_KEY, PendingStatusBadge, heldRunLink, isOwnAction, type PendingAction } from "./PendingActionShared";
import { ProposedCall } from "./ProposedCall";
import { RunStatusBadge } from "./runStatus";
import { relativeTime, runSourceOf } from "./runTitle";

// The inbox's and the action page's own words load with them (lazy routes, oaf-ui#137).
addCatalogue(needsYouWords);
addCatalogue(runsScreenWords);

const InlineConnectionSetup = lazyRoute(() => import("../m15/InlineConnectionSetup"));

/** `/runs/pending/<id>`: one request, what it asks, its answer, and the run it holds. */
export function PendingActionPage({ actionId }: { actionId: string }) {
  const t = useT();
  const query = usePendingAction(actionId);
  const back = (
    <Link href="/runs/pending" className="inline-flex w-fit items-center gap-inline-sm text-sm text-accent underline-offset-4 hover:underline">
      <ArrowLeft aria-hidden className="size-4" />
      {t("runs.pending.back")}
    </Link>
  );
  // Loading A: nothing for 300 ms, then the bar, "Loading the request" and the shape of its header.
  if (query.isPending)
    return (
      <Page width="wide" className="oaf-plate">
        {back}
        <Loading
          data-testid="pending-loading"
          thing={t("runs.pending.loading_request")}
          onRetry={() => void query.refetch()}
          skeleton={
            <div className="grid gap-stack-sm">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          }
        />
      </Page>
    );
  // A request that is not there or that this person may not open: one page for both, with no code or id.
  if (query.isError && isUnavailable("pending_action", query.error)) return <DefinitionUnavailable kind="pending_action" />;
  if (query.isError)
    return (
      <Page width="wide" className="oaf-plate">
        {back}
        <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />
      </Page>
    );
  return <Request action={query.data} back={back} />;
}

function Request({ action, back }: { action: PendingAction; back: ReactNode }) {
  const t = useT();
  const me = useMe();
  const subject = useSubject(action);
  const site = useSiteAsk(action);
  const isSite = action.kind === "host_access";
  const queryClient = useQueryClient();
  const run = useHeldRun(action.run_id);
  const what = useWhatRan(run.data);
  const [done, setDone] = useState<Done | null>(null);
  const [comment, setComment] = useState("");

  const own = isOwnAction(action, me);
  const open = action.status === "open";
  const connection = connectionKindOf(action) !== null;
  const yesOrNo = open && !connection && action.kind !== "form";
  const answerable = yesOrNo && !own;

  const answered = (next: PendingAction, how: Done) => {
    queryClient.setQueryData([...PENDING_KEY, "one", next.id], next);
    setDone(how);
  };
  const { decide, busy, error } = useAnswer(action, (next) => answered(next, next.status === "approved" ? "approved" : "rejected"));

  // Below 600 px the two answers sit under the title and its meta, each half the width (the mockup's
  // phone layout); from 600 px they sit at the header's end.
  // A site card: Allow once, Always for this agent (an agent's run only) and Deny (OpenAgenticFramework#55).
  const actions = answerable && isSite ? (
    <div role="group" aria-label={t("runs.pending.answered")}>
      <SiteAnswerButtons site={site} busy={busy} onAnswer={(decision, scope) => void decide(decision, comment, scope)} />
    </div>
  ) : answerable && (
    <div className="flex w-full gap-2 tablet:w-auto" role="group" aria-label={t("runs.pending.answered")}>
      {/* The pressed answer is busy, the other says why it waits (F-028). */}
      <Button
        className="flex-1 tablet:flex-none"
        variant="secondary"
        onClick={() => void decide("reject", comment)}
        busy={busy === "reject"}
        busyLabel={t("ds.busy.sending")}
        disabledReason={busy === "approve" ? t("ds.disabled.busy") : undefined}
      >
        <X aria-hidden />
        {t("runs.pending.reject")}
      </Button>
      <Button
        className="flex-1 tablet:flex-none"
        onClick={() => void decide("approve", comment)}
        busy={busy === "approve"}
        busyLabel={t("ds.busy.sending")}
        disabledReason={busy === "reject" ? t("ds.disabled.busy") : undefined}
      >
        <Check aria-hidden />
        {t("runs.pending.approve")}
      </Button>
    </div>
  );

  return (
    <Page width="wide" className="oaf-plate">
      <div className="grid gap-2">
        {back}
        <div className="flex flex-wrap items-start gap-3">
          <div className="grid min-w-0 flex-[1_1_20rem] gap-1">
            <PageHeader title={subject}>
              <PendingStatusBadge status={action.status} />
            </PageHeader>
            <PendingMeta action={action} what={what} />
          </div>
          {actions}
        </div>
      </div>

      {own && open && <OwnBanner />}
      {error && <AnswerError error={error} />}
      {open ? action.deadline && <DeadlineLine action={action} /> : <AnsweredLine action={action} done={done} />}
      {answerable && <CommentDisclosure value={comment} onChange={setComment} disabled={busy !== null} />}

      {/* Left out when the request says nothing more than its title and has nothing to fill in. */}
      {(action.description || action.change_diff || action.kind === "tool_approval" || (open && (action.kind === "form" || connection))) && (
        <section className="grid gap-3" aria-labelledby="pending-asked-title">
          <h2 id="pending-asked-title" className="text-lg font-semibold text-fg">
            {t("runs.pending.description")}
          </h2>
          {isSite ? <p className="text-sm text-fg">{t("runs.pending.site.why")}</p> : action.description && <RequestDescription text={action.description} testId="pending-description" />}
          <ProposedCall action={action} />
          {action.change_diff && <ChangeDiff diff={action.change_diff} level={3} />}
          {open && action.kind === "form" && !connection && <FormAnswer action={action} disabled={own} onAnswered={(next) => answered(next, "submitted")} />}
          {open && connection && (
            <Suspense>
              <InlineConnectionSetup action={action} level={3} />
            </Suspense>
          )}
        </section>
      )}

      {action.run_id && <HeldRun runId={action.run_id} open={open} name={what?.name} canOpen={what?.readable === true} />}
    </Page>
  );
}

/** "Workflow approval · Weekly newsletter · Asked by its run": the kind, what waits on it, who asked. */
function PendingMeta({ action, what }: { action: PendingAction; what: { name: string; href: string | null; agent?: { id: string; robotSeed: string | null; pictureFileId: string | null; pending: boolean } } | null }) {
  const t = useT();
  const me = useMe();
  const nameOf = usePersonName();
  return (
    <p className="text-sm text-fg-muted" data-testid="pending-meta">
      {t(`runs.pending.kind.${action.kind}`)}
      {what && (
        <>
          {" · "}
          {what.agent && <AgentRobotAvatar agentId={what.agent.id} robotSeed={what.agent.robotSeed} pictureFileId={what.agent.pictureFileId} pending={what.agent.pending} size={20} className="mr-inline-xs" />}
          {what.href ? (
            <Link href={what.href} className="text-fg-muted underline underline-offset-4 hover:text-fg" data-testid="pending-what">
              {what.name}
            </Link>
          ) : (
            <span data-testid="pending-what">{what.name}</span>
          )}
        </>
      )}
      {" · "}
      <span data-testid="pending-creator">
        {t("runs.pending.asked_by", {
          who: askedByText(action, me, t, nameOf),
        })}
      </span>
    </p>
  );
}

/** "Answer by Nov 30, 5:00 PM. If nobody does, it is rejected." */
function DeadlineLine({ action }: { action: PendingAction }) {
  const t = useT();
  const { i18n } = useTranslation();
  const when = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(action.deadline!));
  return (
    <p className="flex items-start gap-2 text-sm text-fg" data-testid="pending-deadline">
      <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-muted" />
      <span>
        {action.kind === "host_access" && action.deadline_outcome === "reject"
          ? t("runs.pending.site.deadline_line", { when })
          : t(`runs.pending.deadline_line.${action.deadline_outcome ?? "none"}`, {
              when,
            })}
      </span>
    </p>
  );
}

/** Who answered, how and when, and the comment; what was said, when it was answered here. */
function AnsweredLine({ action, done }: { action: PendingAction; done: Done | null }) {
  const t = useT();
  const me = useMe();
  const nameOf = usePersonName();
  const { i18n } = useTranslation();
  const line = answeredLine(action, me, t, nameOf);
  const { icon: Icon } = ANSWERED_BADGE[action.status as Exclude<PendingAction["status"], "open">];
  const at =
    action.answered_at &&
    new Intl.DateTimeFormat(i18n.language, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(action.answered_at));
  return (
    <div className="grid gap-stack-sm" data-testid="pending-answer">
      {/* Answered here: what was said, with its own mark (the check draws in for an approval). */}
      {done ? (
        <AnsweredHere done={done} site={action.kind === "host_access"} />
      ) : (
        <div className="flex items-start gap-2 text-sm text-fg">
          {/* Approved in the success tone (it went on); every other ending neutral. */}
          <Icon aria-hidden className={action.status === "approved" ? "mt-0.5 size-4 shrink-0 text-success" : "mt-0.5 size-4 shrink-0 text-fg-muted"} />
          <p>
            {line}
            {at && (
              <>
                {" "}
                <time dateTime={action.answered_at!} className="text-fg-muted">
                  {at}
                </time>
              </>
            )}
          </p>
        </div>
      )}
      {action.comment && (
        <p className="ps-6 text-sm text-fg">
          <span className="text-fg-muted">{t("runs.pending.comment")}: </span>
          <span data-testid="pending-comment" className="whitespace-pre-wrap">
            {action.comment}
          </span>
        </p>
      )}
    </div>
  );
}

/** A request you made: you cannot answer it, somebody else can; the link to send them. */
function OwnBanner() {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <Banner
      tone="info"
      title={t("runs.pending.own_title")}
      data-testid="pending-self-note"
      actions={
        <Button
          size="sm"
          variant="secondary"
          onClick={() =>
            void copyText(window.location.href).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          <Copy aria-hidden />
          <span aria-live="polite">{copied ? t("runs.pending.link_copied") : t("runs.pending.copy_link")}</span>
        </Button>
      }
    >
      <p>{t("runs.pending.own_body")}</p>
    </Banner>
  );
}

/** The run the request holds: what ran, how and when, its id, its state, and the way to it. */
function HeldRun({ runId, open, name, canOpen }: { runId: string; open: boolean; name: string | undefined; canOpen: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const run = useHeldRun(runId).data;
  const link = heldRunLink(run, runId, canOpen);
  return (
    <section className="grid gap-2" aria-labelledby="pending-run-title" data-testid="pending-run">
      <h2 id="pending-run-title" className="text-lg font-semibold text-fg">
        {t("runs.pending.run_held")}
      </h2>
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid min-w-0 flex-[1_1_16rem] gap-stack-xs">
          {run && (
            <p className="text-sm text-fg" data-testid="pending-run-title">
              {name}
              {" · "}
              {t(`runs.list.source.${runSourceOf({ ...run, trigger_id: run.trigger ? "trigger" : null })}`)}
              {" · "}
              {run.started_at ? <time dateTime={run.started_at}>{relativeTime(run.started_at, i18n.language)}</time> : t("runs.list.not_started")}
            </p>
          )}
          <p className="font-mono text-xs break-all text-fg-muted select-all" data-testid="run-id">
            {runId}
          </p>
        </div>
        {run && <RunStatusBadge status={run.status} />}
        <Link href={link.href} data-testid="pending-open-run" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          {t(link.canvas ? "runs.pending.open_run_canvas" : "runs.pending.open_run")}
        </Link>
      </div>
      {open && <p className="text-xs text-fg-muted">{t("runs.pending.run_also")}</p>}
    </section>
  );
}
