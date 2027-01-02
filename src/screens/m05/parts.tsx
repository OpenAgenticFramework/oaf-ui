// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** Small pieces the M05 screens share: a connection's status, a time, and who may change one. */
import { CircleAlert, CircleCheck, CircleDashed, LoaderCircle, Lock, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useMe, useMyActions } from "../../api/react";
import { Button } from "../../ds/components/button";
import { Badge } from "../../ds/patterns/Badge";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import type { Connection } from "./data";

addCatalogue(connectionsScreenWords);

export const CONNECTION_MANAGE = "connection.manage";
export const ENTERS_BOX = "connection.enters_box";

/** May the viewer change `connection`? A hint from their role and the creator; never the check. */
export function useMayManage(): (connection: Connection) => boolean {
  const actions = useMyActions();
  const me = useMe();
  return (connection) => actions.has(CONNECTION_MANAGE) && (connection.created_by === me.user_id || actions.has(ENTERS_BOX));
}

/** A connection's status: icon plus label, never colour alone. */
export function ConnectionStatus({ status }: { status: Connection["status"] }) {
  const t = useT();
  if (status === "ok")
    return (
      <Badge tone="ok" icon={CircleCheck}>
        {t("connections.status.ok")}
      </Badge>
    );
  if (status === "needs_attention")
    return (
      // Something to do rather than something broken for good: the warning tone, as the row's Reconnect.
      <Badge tone="warning" icon={TriangleAlert}>
        {t("connections.status.needs_attention")}
      </Badge>
    );
  return (
    <Badge tone="neutral" icon={CircleDashed}>
      {t("connections.status.untested")}
    </Badge>
  );
}

export function When({ at }: { at: string | null }) {
  const t = useT();
  const { i18n } = useTranslation();
  if (!at) return <span className="text-fg-muted">{t("connections.services.never")}</span>;
  return <time dateTime={at}>{new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(at))}</time>;
}

/** How an action came out: done, done with something to fix, or not done; or still under way. */
export type ResultTone = "success" | "warning" | "danger" | "activity";

/**
 * The line that says how an action came out (feedback states, F-059), where it happened, and it stays:
 * success draws its check in the success colour, a warning tilts its triangle once in the warning colour,
 * a failure pops its alert icon in the danger colour; while the action is still under way (`activity`)
 * the activity spinner turns beside its gerund. Icon, colour and words, never colour alone.
 *
 * Success and warning are said by one polite status that stays mounted (empty while there is nothing to
 * say), so each new result is announced; a failure is its own `role="alert"`.
 */
export function ResultLine({ tone, text, className }: { tone?: ResultTone; text?: string | null; className?: string }) {
  const said = text ? text : "";
  const failed = tone === "danger" && said !== "";
  return (
    <>
      <p role="status" data-result={!failed && said ? (tone ?? "success") : undefined} className={cn("text-sm text-fg empty:hidden", className)}>
        {!failed && said && (
          <span key={said} className="fb-enter inline-flex items-start gap-inline-xs">
            {tone === "activity" ? (
              <LoaderCircle aria-hidden className="fb-spin mt-0.5 size-icon-sm shrink-0 text-activity" />
            ) : tone === "warning" ? (
              <TriangleAlert aria-hidden className="fb-tilt-once mt-0.5 size-icon-sm shrink-0 text-warning" />
            ) : (
              <DrawIcon icon={CircleCheck} className="mt-0.5 size-icon-sm shrink-0 text-success" />
            )}
            <span>{said}</span>
          </span>
        )}
      </p>
      {failed && (
        <p role="alert" data-result="danger" className={cn("fb-enter inline-flex items-start gap-inline-xs text-sm text-danger", className)}>
          <CircleAlert aria-hidden className="fb-pop mt-0.5 size-icon-sm shrink-0" />
          <span>{said}</span>
        </p>
      )}
    </>
  );
}

/**
 * A part of the page whose read failed (feedback states, F-058): the alert icon, the words in the danger
 * colour and Try again, as one `role="alert"`. The rest of the page stays usable.
 */
export function ReadFailed({ text, onRetry }: { text: string; onRetry(): void }) {
  const t = useT();
  return (
    <div role="alert" data-read-failed="" className="fb-enter flex flex-wrap items-center gap-inline-sm text-sm text-danger">
      <span className="inline-flex items-start gap-inline-xs">
        <CircleAlert aria-hidden className="fb-pop mt-0.5 size-icon-sm shrink-0" />
        <span>{text}</span>
      </span>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {t("ds.retry")}
      </Button>
    </div>
  );
}

/**
 * Why a control is not offered to this person (feedback states, blocked B): a lock in the blocked tone
 * and the reason, in muted words. Not an alert: it is how the page is, not something that happened.
 */
export function BlockedNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p data-blocked-note="" className={cn("flex items-start gap-inline-xs text-sm text-fg-muted", className)}>
      <Lock aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-blocked" />
      <span>{children}</span>
    </p>
  );
}
