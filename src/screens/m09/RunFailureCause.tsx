// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Where a failed run failed and why, in its own words (OpenAgenticFramework#652), inside the run
 * page's failure banner: the code alone ("box_exited") tells a person nothing they can act on.
 * Rendered as text, never markup. Loaded lazily, so the run page's first load does not carry it; the
 * banner itself shows at once and this fills in.
 *
 * Two parts, for the banner's two layers (proposal §4.6, oaf-ui#129):
 * - `words`: what the run itself said went wrong (what a code step raised, the step's or the run's error
 *   message, else the last log line), in the banner's body, for everyone.
 * - `where`: the step it failed at and the failed step's error code in words, in the technical layer.
 */
import { useTranslation } from "react-i18next";
import type { RunEvent } from "../../api/runs";
import { useT } from "../../i18n";
import { failureCause } from "./failureCause";
import { reasonKey } from "./runStatus";

export default function RunFailureCause({ events, part, titleCode }: { events: readonly RunEvent[]; part: "words" | "where"; /** The banner's own code: its words are the title already. */ titleCode?: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  const cause = failureCause(events);
  if (!cause) return null;
  if (part === "words")
    return cause.text ? (
      <p data-testid="run-failure-cause" className="wrap-anywhere whitespace-pre-wrap">
        {cause.text}
      </p>
    ) : null;
  const codeWords = cause.code && cause.code !== titleCode && i18n.exists(reasonKey(cause.code)) ? t(reasonKey(cause.code)) : null;
  if (!cause.node && !codeWords) return null;
  return (
    <div className="grid gap-stack-xs">
      {cause.node && <p data-testid="run-failed-step">{t("runs.failure.at_step", { name: cause.node })}</p>}
      {codeWords && <p data-testid="run-failure-code">{codeWords}</p>}
    </div>
  );
}
