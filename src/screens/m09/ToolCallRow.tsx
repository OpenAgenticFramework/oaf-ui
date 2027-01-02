// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * One tool call in the trace: the tool by its catalogue name, how it went, its input and output one
 * click away, the **outside content** mark when the result came from outside (M05 `untrusted`), and
 * the knowledge note when a search used full text only.
 *
 * Input and output are the box's data, rendered as text (`DetailOnDemand` prints JSON into a
 * `<pre>`), never as markup. A summary-only run keeps neither, so the row shows no detail. A failure
 * reads through its code in the catalogue; the error's `message` is the agent's and is never shown.
 */
import { CircleAlert, ShieldAlert, Wrench } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "../../ds/patterns/Badge";
import { DetailOnDemand } from "../../ds/patterns/DetailOnDemand";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { quotableCode } from "./events";
import type { ToolCall } from "./trace";

addCatalogue(runsScreenWords);

export function ToolCallRow({ call, toolName, showData = true }: { call: ToolCall; toolName: string | undefined; /** Off where the input and output have their own box (the run page's Input | Output). */ showData?: boolean }) {
  const t = useT();
  const { i18n } = useTranslation();
  const hasData = showData && (call.input !== undefined || call.output !== undefined);
  const summary = (
    <div className="grid gap-1">
      <p className="flex flex-wrap items-center gap-2 text-sm wrap-anywhere">
        <Wrench aria-hidden className="size-4 text-fg-muted" />
        <span className="font-medium">{toolName ?? call.toolId}</span>
        {toolName !== undefined && <code className="font-mono text-xs text-fg-muted">{call.toolId}</code>}
        {/* A call the run ended under is not still running, and the tool did not say it failed. */}
        {call.state === "stopped" ? <StatusBadge state="skipped" label={t("runs.trace.tool_stopped")} /> : <StatusBadge state={call.state} />}
        {call.untrusted && (
          <Badge tone="warning" icon={ShieldAlert}>
            {t("runs.trace.untrusted")}
          </Badge>
        )}
      </p>
      {call.state === "failed" && (
        <p className="flex items-start gap-inline-xs text-sm text-fg" data-testid="trace-tool-failure">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
          <span>
            {call.errorCode !== null && i18n.exists(`errors.${call.errorCode}`) ? (
              t(`errors.${call.errorCode}`)
            ) : (
              <>
                {t("runs.run.tool_failed")}{" "}
                {call.errorCode !== null && quotableCode(call.errorCode) !== null && <code className="font-mono text-xs">{quotableCode(call.errorCode)}</code>}
              </>
            )}
          </span>
        </p>
      )}
      {call.state === "stopped" && (
        <p className="text-sm text-fg-muted" data-testid="trace-tool-stopped">
          {t("runs.trace.tool_stopped_note")}
        </p>
      )}
      {call.textOnly && (
        <p className="text-sm text-fg-muted" data-testid="trace-text-only">
          {t("runs.trace.text_only")}
        </p>
      )}
    </div>
  );
  return (
    <div data-testid="trace-tool">
      {hasData ? <DetailOnDemand summary={summary} raw={{ input: call.input ?? null, output: call.output ?? null }} /> : summary}
    </div>
  );
}
