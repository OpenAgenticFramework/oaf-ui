// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { Check, CircleAlert, Copy, WifiOff } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ApiErrorBody } from "../../api/errors";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";
import { Button } from "../components/button";
import { cn } from "../cn";
import { ACTION_LINK } from "./ActionLink";
import { Banner, drawIconRef } from "./Banner";
import { useCopy } from "./copy";

/**
 * A refusal because a secret is not assigned to the agent or workflow (OpenAgenticFramework#671):
 * `connection.not_assigned` carries the secret's id and name and the target's kind in `details`, and
 * the screen names both ("The secret “Weather” is not assigned to this workflow"), with a link to the
 * secret's page, where someone who may assign it does so (M05 *Screens*; the name is shown to whoever
 * sees the refusal, owner decision of 2 Dec 2026). Without those details it reads the code's own text.
 */
function notAssigned(error: ApiErrorBody): { name: string; kind: "agent" | "workflow"; connectionId: string } | null {
  if (error.error.code !== "connection.not_assigned") return null;
  const details = (error.error.details ?? {}) as Record<string, unknown>;
  const { connection_name: name, connection_id: connectionId, target_kind: kind } = details;
  if (typeof name !== "string" || name === "" || typeof connectionId !== "string") return null;
  if (kind !== "agent" && kind !== "workflow") return null;
  return { name, kind, connectionId };
}

/**
 * A refusal because the tool is the assistant's own (oaf-api#175): `details.reason` says so and names
 * the tool, whichever code carries it (saving or publishing an agent, publishing a workflow). The
 * code's own text would blame the engine, or a version that went missing.
 */
function assistantOnlyTool(error: ApiErrorBody): string | null {
  const { reason, tool_name: name, tool_id: id } = (error.error.details ?? {}) as Record<string, unknown>;
  if (reason !== "assistant_only") return null;
  const tool = typeof name === "string" && name !== "" ? name : id;
  return typeof tool === "string" && tool !== "" ? tool : null;
}

type Secret = NonNullable<ReturnType<typeof notAssigned>>;

function SecretLink({ secret }: { secret: Secret }) {
  const t = useT();
  return (
    <Link href={`/connections/services/${encodeURIComponent(secret.connectionId)}`} className={cn(ACTION_LINK, "w-fit text-xs")}>
      {t("errors.connection.open_secret", { name: secret.name })}
    </Link>
  );
}

/**
 * The person's words for an API error, by its `message_key` (shared by the message and the banner).
 * `inTitle`: for the banner's title, which says what went wrong in words only; the reference of an
 * unknown error is in the banner's technical layer and its report, not in the title (oaf-ui#140).
 * `unknownTitle`: what the caller knows when the code has no words ("This run failed at step fetch."),
 * in place of the generic title.
 *
 * An unknown error never says "Something went wrong" (DS-9; `writing.md › Best practices`, "Write clear
 * error messages"): it says what is known (this could not be completed), and the message adds what to
 * do and the reference on a line of its own.
 */
function useApiErrorText(error: ApiErrorBody, inTitle = false, unknownTitle?: string): { text: string; known: boolean; secret: Secret | null; requestId: string; offline: boolean } {
  const t = useT();
  const { i18n } = useTranslation();
  const { message_key: key, request_id: requestId } = error.error;
  const offline = isNetworkError(error);
  // The browser knows it has no network: say so plainly. Otherwise the service is what cannot be reached.
  if (offline && typeof navigator !== "undefined" && navigator.onLine === false) {
    return { text: t("ds.offline.title"), known: true, secret: null, requestId, offline };
  }
  // `ui.unknown_error_key` is itself in the catalogue, but is never shown bare: it needs the id.
  const known = key !== "ui.unknown_error_key" && i18n.exists(key);
  const secret = known ? notAssigned(error) : null;
  const assistantTool = assistantOnlyTool(error);
  if (assistantTool !== null) return { text: t("errors.tool.assistant_only", { tool: assistantTool }), known: true, secret: null, requestId, offline };
  const text = secret
    ? t(`errors.connection.not_assigned_${secret.kind}`, { name: secret.name })
    : known
      ? t(key)
      : inTitle
        ? (unknownTitle ?? t("ui.unknown_error_title"))
        : t("ui.unknown_error_title");
  return { text, known, secret, requestId, offline };
}

/** What an unknown error tells the person to do next (`ApiErrorMessage`'s `nextStep`). */
export type UnknownErrorNextStep = "try_again" | "restart" | "setup";
const NEXT_STEP: Record<UnknownErrorNextStep, string> = {
  try_again: "ui.unknown_error_next",
  restart: "ui.unknown_error_next_restart",
  setup: "ui.unknown_error_next_setup",
};

/** A failure to reach the service at all (no answer came back), as opposed to a refusal. */
export function isNetworkError(error: ApiErrorBody): boolean {
  return error.error.code === "ui.network_unreachable";
}

/**
 * M16: shows an API error by its `message_key`, never by parsing `message` (ADR 0007 point 5). A key
 * with no UI translation reads as the unknown error (DS-9): "This could not be completed.", then what to
 * do (try again, then tell whoever runs OAF), then the reference as secondary text, shown at once since
 * it is what that person needs. The request id of a known error is one click away.
 *
 * An error with no request id (a failure inside the page, before any request went out, or an answer
 * that carried none) asks for what the person was doing, rather than quoting an empty reference. A
 * thrown `TypeError` reaches here as `ui.unknown_error_key` with an empty id, and was shown as the bare
 * catalogue text, `{request_id}` and all (oaf-ui#110).
 *
 * `nextStep` changes what an unknown error tells the person to do where "try again" is not the way: `restart` where
 * the only way on is Start again (a wizard with no retry), `setup` while OAF is being installed (the person reading it
 * is the one who runs OAF, so the service's logs are the next place to look).
 *
 * `lead` is what the caller says first, inside the same alert, so a screen reader hears it with the message (the agent
 * a refusal is about, when several are listed). `children` add what the caller knows beyond the code, inside the same alert (the run page puts the
 * step a run failed at and its own words there, OpenAgenticFramework#652).
 *
 * Feedback states (error B): it arrives once (`fb-enter`) and its icon pops. A network failure is the
 * offline variant (amber, WifiOff, "what you entered is still here"), not a red refusal: nothing was refused.
 */
export function ApiErrorMessage({ error, nextStep = "try_again", lead, children }: { error: ApiErrorBody; nextStep?: UnknownErrorNextStep; lead?: ReactNode; children?: ReactNode }) {
  const t = useT();
  const [showRef, setShowRef] = useState(false);
  const { text, known, secret, requestId, offline } = useApiErrorText(error);
  const Icon = offline ? WifiOff : CircleAlert;
  return (
    <div
      role="alert"
      data-tone={offline ? "offline" : "danger"}
      className={cn(
        "fb-enter flex items-start gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm",
        offline ? "text-fg" : "text-danger",
      )}
    >
      <Icon aria-hidden className={cn("fb-pop mt-0.5 size-4 shrink-0", offline && "text-offline")} />
      <div className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
        {lead}
        <p className={offline ? "font-medium" : undefined}>{text}</p>
        {offline && <p className="text-fg-muted">{t("ds.offline.action_body")}</p>}
        {!known && !offline && (
          <>
            <p className="text-fg" data-testid="unknown-error-next">
              {t(`${NEXT_STEP[nextStep]}${requestId ? "" : "_no_reference"}`)}
            </p>
            {requestId && (
              // Essential (the next step asks for it), so the ui role, kept secondary by colour, not by size.
              <p className="font-mono text-ui text-fg-muted" data-testid="unknown-error-reference">
                {t("ds.error.reference", { request_id: requestId })}
              </p>
            )}
          </>
        )}
        {secret && <SecretLink secret={secret} />}
        {known && requestId && (
          showRef ? (
            <p className="font-mono text-xs text-fg-muted">{t("ds.error.reference", { request_id: requestId })}</p>
          ) : (
            <button type="button" className={cn(ACTION_LINK, "w-fit text-xs")} onClick={() => setShowRef(true)}>
              {t("ds.error.show_reference")}
            </button>
          )
        )}
        {children}
      </div>
    </div>
  );
}

/**
 * M16: **a page-level failure as the two-layer error** (proposal §4.6; `Banner`, mockup `run.html?state=failed`):
 * the page could not do what it is for (load what it shows, start what it runs). The message by its
 * `message_key`, once, as the title (an unknown key says "This could not be completed.", or the caller's
 * `unknownTitle` when it knows more, its reference in the technical layer); the next step as the body (`nextStep`, else "try again, then tell
 * whoever runs OAF"); the caller's `actions` (Try again) and Copy report; and the operator's layer (the
 * code and the reference) under "Show technical details", open at the technical level. `onRetry` (a
 * query's `refetch`) puts Try again first.
 *
 * Use `ApiErrorMessage` for a refusal inside a form or a dialog, where the person fixes it in place.
 * `children` add what the caller knows beyond the code, in the body (the step a run failed at).
 *
 * A network failure takes the offline tone (amber, WifiOff); its next step stays the usual one, since
 * the service itself may be what is down.
 */
export function ApiErrorBanner({
  error,
  nextStep,
  onRetry,
  actions,
  technical,
  page,
  unknownTitle,
  compact,
  children,
  ...rest
}: {
  error: ApiErrorBody;
  nextStep?: ReactNode;
  /** Try the failed read again (a query's `refetch`): shown first, as "Try again". */
  onRetry?: () => void;
  actions?: ReactNode;
  /** More of the operator's layer (a run's cause, its route), after the code and the reference. */
  technical?: ReactNode;
  page?: boolean;
  /** The title when the code has no words, from what the caller knows ("This run failed at step fetch."). */
  unknownTitle?: string;
  /** One line in a page's header (`Banner`'s `compact`): quiet actions and "Details" at the end of the line. */
  compact?: boolean;
  children?: ReactNode;
  "data-testid"?: string;
}) {
  const t = useT();
  const { text, secret, requestId, offline } = useApiErrorText(error, true, unknownTitle);
  const [copied, copy] = useCopy();
  const { code } = error.error;
  const lines: [string, string][] = [[t("ds.banner.code"), code]];
  if (requestId) lines.push([t("ds.banner.reference"), requestId]);
  const report = () =>
    copy([...lines, [t("ds.banner.page"), window.location.pathname], [t("ds.banner.at"), new Date().toISOString()]].map(([k, v]) => `${k}: ${v}`).join("\n"));
  return (
    <Banner
      tone={offline ? "offline" : "danger"}
      // A page's error pops a CircleAlert, as the d-outcome error B mockup and the inline message do; the
      // danger CircleX stays the mark of a failed run or step. Offline keeps its WifiOff.
      icon={offline ? undefined : CircleAlert}
      urgent
      page={page}
      compact={compact}
      title={text}
      data-testid={rest["data-testid"]}
      actions={
        <>
          {onRetry && (
            <Button size="sm" variant={compact ? "ghost" : "secondary"} onClick={onRetry}>
              {t("ds.retry")}
            </Button>
          )}
          {actions}
          <Button size="sm" variant={compact ? "ghost" : "secondary"} onClick={report}>
            {copied ? <Check aria-hidden ref={drawIconRef} data-copied className="fb-draw text-success" /> : <Copy aria-hidden />}
            {copied ? t("ds.banner.copied") : t("ds.banner.copy_report")}
          </Button>
        </>
      }
      technical={
        <>
          <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-border bg-inset px-inset-md py-inset-sm font-mono text-caption text-fg">
            {lines.map(([k, v]) => `${k.padEnd(10)} ${v}`).join("\n")}
          </pre>
          {technical}
        </>
      }
    >
      <p>{nextStep ?? t("ds.banner.next_step")}</p>
      {secret && <SecretLink secret={secret} />}
      {children}
    </Banner>
  );
}
