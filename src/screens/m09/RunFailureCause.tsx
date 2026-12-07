// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Where a failed run failed and why, in its own words (OpenAgenticFramework#652), inside the run
 * page's failure alert: the code alone ("box_exited") tells a person nothing they can act on.
 * Rendered as text, never markup. Loaded lazily, so the run page's first load does not carry it; the
 * alert itself shows at once and this fills in beneath it.
 */
import { useTranslation } from "react-i18next";
import type { RunEvent } from "../../api/runs";
import { useT } from "../../i18n";
import { failureCause } from "./failureCause";

export default function RunFailureCause({ events }: { events: readonly RunEvent[] }) {
  const t = useT();
  const { i18n } = useTranslation();
  const cause = failureCause(events);
  if (!cause) return null;
  return (
    <>
      {cause.node && (
        <p data-testid="run-failed-step" className="text-fg">
          {t("runs.failure.at_step", { name: cause.node })}
        </p>
      )}
      {cause.code && i18n.exists(`errors.${cause.code}`) && <p className="text-fg">{t(`errors.${cause.code}`)}</p>}
      {cause.text && (
        <p data-testid="run-failure-cause" className="font-mono text-xs break-all whitespace-pre-wrap text-fg">
          {cause.text}
        </p>
      )}
    </>
  );
}
