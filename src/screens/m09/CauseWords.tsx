// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A failure's cause in words, and the way to its line**, shared by the run page's failure banner, the
 * live run card and the run line over a workflow's canvas (one wording in all three):
 *
 * - `CauseWords` / `causeText`: the catalogue's words for the failed step's error code, then, when the
 *   structured event carries one that is a plain identifier, the exception type alone ("Error type:
 *   KeyError", `exceptionTypeOf`). Never the free message or any traceback text.
 * - `ShowInTimeline`: for a code step's failure, a link to that step in the run's timeline, where the
 *   full line stays. On the run page it acts in place (`onShow`); anywhere else it is the run page's
 *   address with the step (`timelineHref`). Not a modal (decision 20).
 */
import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { Link } from "../../shell/router";
import { causeKey, showsInTimeline, type FailureCause } from "./failureCause";
import { timelineHref } from "./stepReveal";

addCatalogue(runsScreenWords);

type Translate = ReturnType<typeof useT>;

/** The cause as one string: the code's words, then the exception type when there is one. */
export function causeText(t: Translate, exists: (key: string) => boolean, code: string, exceptionType: string | null): string {
  const words = t(causeKey(code, exists));
  return exceptionType ? `${words} ${t("runs.failure.exception_type", { type: exceptionType })}` : words;
}

/** The same, as inline content: the exception type in its own span, in the code's font. */
export function CauseWords({ code, exceptionType }: { code: string; exceptionType: string | null }) {
  const t = useT();
  const { i18n } = useTranslation();
  return (
    <>
      {t(causeKey(code, (key) => i18n.exists(key)))}
      {exceptionType && (
        <>
          {" "}
          <span data-testid="run-failure-exception" className="font-mono text-caption">
            {t("runs.failure.exception_type", { type: exceptionType })}
          </span>
        </>
      )}
    </>
  );
}

/** "Show in timeline" for a code step's failure; nothing for any other. */
export function ShowInTimeline({ runId, cause, onShow }: { runId: string; cause: FailureCause | null; /** On the run page: show it in place instead of opening the page. */ onShow?(step: string): void }) {
  const t = useT();
  if (!showsInTimeline(cause)) return null;
  const { step } = cause;
  const press = onShow
    ? (e: MouseEvent<HTMLAnchorElement>) => {
        // A new tab or window keeps the address; a plain press shows the step here.
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onShow(step);
      }
    : undefined;
  return (
    <Link href={timelineHref(runId, step)} onClick={press} data-testid="show-in-timeline" className="w-fit text-sm text-accent underline underline-offset-4">
      {t("runs.failure.show_in_timeline")}
    </Link>
  );
}
