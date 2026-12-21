// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useEffect, useRef } from "react";
import { CircleAlert } from "lucide-react";
import type { ApiErrorBody } from "../../api/errors";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import answerForbiddenWords from "../../i18n/lazy/answerForbidden.json";
import { addCatalogue } from "../../i18n/lazy";
import { useT } from "../../i18n";

addCatalogue(answerForbiddenWords);

/** The code the service gives when the caller is not allowed to answer (HTTP 403). */
export const ANSWER_FORBIDDEN = "auth.forbidden";

/**
 * Why an answer did not go through, shown where the answer buttons are.
 *
 * "Answer it" is offered to everyone who can see a request, because the service gives no flag that
 * says who may answer. When it refuses (`auth.forbidden`), the generic "You do not have permission"
 * says nothing about what to do; this says who can answer instead. Any other refusal keeps the
 * general message (`ApiErrorMessage`).
 *
 * The plain message is an alert, so it is read out when it appears, and it takes the focus: the
 * button that was pressed was busy while the answer was on its way, and the refusal is what the person
 * needs next. The buttons stay on the page, so the person can still move on from here.
 *
 * Feedback states (error B): the same arrival as `ApiErrorMessage`, an entry and the icon's pop.
 */
export function AnswerError({ error }: { error: ApiErrorBody }) {
  if (error.error.code === ANSWER_FORBIDDEN) return <CannotAnswer />;
  return <ApiErrorMessage error={error} />;
}

function CannotAnswer() {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      data-testid="answer-forbidden"
      data-tone="danger"
      className="fb-enter flex items-start gap-2 rounded-md border border-danger bg-surface px-3 py-2 text-sm text-danger focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {/* Arrives once and its icon pops, as every inline error does (d-outcome error B); still under reduced motion. */}
      <CircleAlert aria-hidden className="fb-pop mt-0.5 size-4 shrink-0" />
      <p className="min-w-0 flex-1 wrap-anywhere">{t("runs.pending.cannot_answer")}</p>
    </div>
  );
}
