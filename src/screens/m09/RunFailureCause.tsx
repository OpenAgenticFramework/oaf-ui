// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Where a failed run failed and why (OpenAgenticFramework#652), inside the run page's failure banner:
 * the code alone ("box_exited") tells a person nothing they can act on. Loaded lazily, so the run
 * page's first load does not carry it; the banner itself shows at once and this fills in.
 *
 * Two parts, for the banner's two layers (proposal §4.6, oaf-ui#129):
 * - `words`: the catalogue's words for the failure's error code (`causeKey`; a code with no words
 *   reads as the generic ones), in the banner's body, for everyone. Never the free text an engine or
 *   a box sent beside the code.
 * - `where`: the step it failed at, and the error code itself for support, in the technical layer.
 */
import type { RunEvent } from "../../api/runs";
import { useTranslation } from "react-i18next";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { CauseWords } from "./CauseWords";
import { failureCause } from "./failureCause";
import { quotableCode } from "./events";

addCatalogue(runsScreenWords);

export default function RunFailureCause({
  events,
  part,
  titleCode,
  titleKey,
}: {
  events: readonly RunEvent[];
  part: "words" | "where";
  /** The banner's own code: its words are the title already. */
  titleCode?: string;
  /** The banner's message key: one with no words makes the title "This run failed at step X.", so the step is not said again. */
  titleKey?: string;
}) {
  const t = useT();
  const { i18n } = useTranslation();
  const stepInTitle = titleKey !== undefined && (titleKey === "ui.unknown_error_key" || !i18n.exists(titleKey));
  const cause = failureCause(events);
  if (!cause) return null;
  if (part === "words")
    return cause.code && cause.code !== titleCode ? (
      <p data-testid="run-failure-cause">
        <CauseWords code={cause.code} exceptionType={cause.exceptionType} />
      </p>
    ) : null;
  const code = cause.code && cause.code !== titleCode ? quotableCode(cause.code) : null;
  if ((!cause.node || stepInTitle) && !code) return null;
  return (
    <div className="grid gap-stack-xs">
      {cause.node && !stepInTitle && <p data-testid="run-failed-step">{t("runs.failure.at_step", { name: cause.node })}</p>}
      {code && (
        <p data-testid="run-failure-code" className="font-mono text-caption">
          {t("runs.failure.step_code", { code })}
        </p>
      )}
    </div>
  );
}
