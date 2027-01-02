// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * One model call in the trace: the model the agent asked for and **the model that answered**. When
 * they differ (a fallback, design 6.4) the row says so in words and with an icon, never by colour
 * alone: a run answered by another model than the one somebody chose must be plain to see.
 */
import { Bot, Shuffle } from "lucide-react";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import type { LlmCall } from "./trace";

addCatalogue(runsScreenWords);

export function LlmCallRow({ call }: { call: LlmCall }) {
  const t = useT();
  const differs = call.requested !== null && call.answered !== null && call.requested !== call.answered;
  return (
    <div className="grid gap-1" data-testid="trace-llm">
      <p className="flex flex-wrap items-center gap-2 text-sm wrap-anywhere">
        <Bot aria-hidden className="size-4 text-fg-muted" />
        <span className="font-medium">{t("runs.trace.llm_call")}</span>
        {call.answered !== null && (
          <span>
            {t("runs.trace.answered_by")} <code className="font-mono text-xs">{call.answered}</code>
          </span>
        )}
        {call.latencyMs !== null && <span className="text-xs text-fg-muted">{t("runs.trace.latency", { ms: call.latencyMs })}</span>}
      </p>
      {differs && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted" data-testid="trace-llm-fallback">
          <Shuffle aria-hidden className="size-4" />
          {t("runs.trace.fallback", { requested: call.requested!, answered: call.answered! })}
        </p>
      )}
      {call.tokens !== null && call.tokens !== "unknown" && (
        <p className="text-xs text-fg-muted">{t("runs.trace.tokens", { input: call.tokens.input, output: call.tokens.output })}</p>
      )}
    </div>
  );
}
