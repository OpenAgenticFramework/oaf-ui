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
import { useTranslation } from "react-i18next";
import type { RunEvent } from "../../api/runs";
import { useT } from "../../i18n";
import { causeKey, failureCause } from "./failureCause";
import { quotableCode } from "./events";

export default function RunFailureCause({ events, part, titleCode }: { events: readonly RunEvent[]; part: "words" | "where"; /** The banner's own code: its words are the title already. */ titleCode?: string }) {
  const t = useT();
  const { i18n } = useTranslation();
  const cause = failureCause(events);
  if (!cause) return null;
  const exists = (key: string) => i18n.exists(key);
  if (part === "words")
    return cause.code && cause.code !== titleCode ? <p data-testid="run-failure-cause">{t(causeKey(cause.code, exists))}</p> : null;
  const code = cause.code && cause.code !== titleCode ? quotableCode(cause.code) : null;
  if (!cause.node && !code) return null;
  return (
    <div className="grid gap-stack-xs">
      {cause.node && <p data-testid="run-failed-step">{t("runs.failure.at_step", { name: cause.node })}</p>}
      {code && (
        <p data-testid="run-failure-code" className="font-mono text-caption">
          {t("runs.failure.step_code", { code })}
        </p>
      )}
    </div>
  );
}
