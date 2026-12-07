// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { CircleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { ApiErrorBody } from "../../api/errors";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";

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
 * M16: shows an API error by its `message_key`, never by parsing `message` (ADR 0007 point 5). A key
 * with no UI translation falls back to `ui.unknown_error_key` with the request id. The request id of
 * a known error is one click away.
 *
 * An error with no request id — a failure inside the page, before any request went out, or an answer
 * that carried none — says that there is no reference, rather than quoting an empty one. A thrown
 * `TypeError` reaches here as `ui.unknown_error_key` with an empty id, and was shown as the bare
 * catalogue text, `{request_id}` and all (oaf-ui#110).
 *
 * `children` add what the caller knows beyond the code, inside the same alert (the run page puts the
 * step a run failed at and its own words there, OpenAgenticFramework#652).
 */
export function ApiErrorMessage({ error, children }: { error: ApiErrorBody; children?: ReactNode }) {
  const t = useT();
  const { i18n } = useTranslation();
  const [showRef, setShowRef] = useState(false);
  const { message_key: key, request_id: requestId } = error.error;
  // `ui.unknown_error_key` is itself in the catalogue, but is never shown bare: it needs the id.
  const known = key !== "ui.unknown_error_key" && i18n.exists(key);
  const secret = known ? notAssigned(error) : null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-danger bg-surface px-3 py-2 text-sm text-danger">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="grid gap-1">
        <p>
          {secret
            ? t(`errors.connection.not_assigned_${secret.kind}`, { name: secret.name })
            : known
              ? t(key)
              : requestId
                ? t("ui.unknown_error_key", { request_id: requestId })
                : t("ui.unknown_error_no_reference")}
        </p>
        {secret && (
          <Link href={`/connections/services/${encodeURIComponent(secret.connectionId)}`} className="w-fit text-xs text-accent underline-offset-4 hover:underline">
            {t("errors.connection.open_secret", { name: secret.name })}
          </Link>
        )}
        {known && requestId && (
          showRef ? (
            <p className="font-mono text-xs text-fg-muted">{t("ds.error.reference", { request_id: requestId })}</p>
          ) : (
            <button type="button" className="w-fit text-xs text-accent underline-offset-4 hover:underline" onClick={() => setShowRef(true)}>
              {t("ds.error.show_reference")}
            </button>
          )
        )}
        {children}
      </div>
    </div>
  );
}
