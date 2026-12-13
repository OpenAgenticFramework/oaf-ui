// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One refusal from the export or import, in plain words** (oaf-ui#73: "each refusal from the
 * server is shown in plain words").
 *
 * The general `ApiErrorMessage` shows a refusal by its `message_key`, which is the right thing for
 * a code whose own sentence says everything — `auth.forbidden`, `connection.not_found`. It is the
 * wrong thing for these three operations, where **`request.validation` is one code for eleven
 * different problems** and the only thing that tells them apart is `details.reason`. "The request is
 * not valid" over a file somebody is trying to move between installs says nothing about what to do.
 *
 * So `refusalOf` decides: a code and details this screen has better words for are said here, with
 * the request id one click away exactly as the general message offers it; anything else goes to
 * `ApiErrorMessage`, including anything unforeseen, which must keep its reference rather than be
 * dressed up as a problem we recognise.
 */
import { CircleAlert } from "lucide-react";
import { useState } from "react";
import type { ApiErrorBody } from "../../api/errors";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { refusalOf, type FileProblem } from "./portability";

export function Refusal({ error }: { error: ApiErrorBody }) {
  const t = useT();
  const [showRef, setShowRef] = useState(false);
  const said = refusalOf(error);
  if (!said) return <ApiErrorMessage error={error} />;
  const requestId = error.error.request_id;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-danger bg-surface px-3 py-2 text-sm text-danger">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="grid gap-1">
        <p>{t(said.key, said.vars)}</p>
        {requestId &&
          (showRef ? (
            <p className="font-mono text-xs text-fg-muted">{t("ds.error.reference", { request_id: requestId })}</p>
          ) : (
            <button type="button" className="w-fit text-xs text-accent underline-offset-4 hover:underline" onClick={() => setShowRef(true)}>
              {t("ds.error.show_reference")}
            </button>
          ))}
      </div>
    </div>
  );
}

/** A problem with the chosen file: no request was made, so there is no code and no reference. */
export function FileProblemMessage({ problem }: { problem: FileProblem }) {
  const t = useT();
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-danger bg-surface px-3 py-2 text-sm text-danger">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p>{t(`portability.${problem}`)}</p>
    </div>
  );
}
