// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent's tools** (design 6.6, M06 section 1; one approval gate, R25): each tool with its two
 * per-tool switches, and a picker over M05's catalogue to add one.
 *
 * - **Ask before running** is on by default for a `write_act` tool; turning it off sets the tool's
 *   `approval_off`. A `read` tool is never asked about, so it has no switch.
 * - **Safe after untrusted input** (`safe_after_untrusted`) lets a tool run without asking even after
 *   the run has read outside content, which otherwise brings the approval back whatever the first
 *   switch says.
 *
 * Both are recorded in the audit log by M06 when they are set, and **both are visible on the profile
 * to everyone who can read it**, as a badge in the tool's row, read-only or not: a person deciding
 * whether to trust an agent must be able to see that it acts without asking.
 */
import { ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { asErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { useTools, type ToolSummary } from "./catalogue";
import type { ToolChoice } from "./draft";

addCatalogue(agentsScreenWords);

/** M06: at most 50 tools on a draft (`AgentDraftChange.tools`, `maxItems`). */
export const MAX_TOOLS = 50;

export function ToolPicker(props: { tools: ToolChoice[]; editable: boolean; technical: boolean; onChange(tools: ToolChoice[]): void }) {
  const t = useT();
  const id = useId();
  const catalogue = useTools();
  const [adding, setAdding] = useState("");
  const byId = new Map((catalogue.data ?? []).map((tool) => [tool.tool_id, tool]));
  const chosen = new Set(props.tools.map((tool) => tool.tool_id));
  // The assistant's own tools are in the catalogue for their names, and refused in an agent (oaf-api#175).
  const available = (catalogue.data ?? []).filter((tool) => !tool.assistant_only && !chosen.has(tool.tool_id));

  const update = (index: number, change: Partial<ToolChoice>) =>
    props.onChange(props.tools.map((tool, i) => (i === index ? { ...tool, ...change } : tool)));
  const add = (toolId: string) => {
    const tool = byId.get(toolId);
    if (!tool) return;
    props.onChange([...props.tools, { tool_id: tool.tool_id, schema_version: tool.schema_version, approval_off: false, safe_after_untrusted: false }]);
    setAdding("");
  };

  return (
    <section aria-labelledby={`${id}-tools`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 id={`${id}-tools`} className="text-base font-semibold">
        {t("agents.profile.tools")}
      </h2>
      {catalogue.isError && <ApiErrorMessage error={asErrorBody(catalogue.error)} />}
      {props.tools.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("agents.profile.no_tools")}</p>
      ) : (
        <ul className="grid gap-2" aria-label={t("agents.profile.tools")}>
          {props.tools.map((choice, i) => (
            <ToolRow
              key={choice.tool_id}
              choice={choice}
              tool={byId.get(choice.tool_id)}
              editable={props.editable}
              technical={props.technical}
              onChange={(change) => update(i, change)}
              onRemove={() => props.onChange(props.tools.filter((_, j) => j !== i))}
            />
          ))}
        </ul>
      )}
      {props.editable && (
        <div className="grid gap-stack-sm sm:max-w-sm">
          <label htmlFor={`${id}-add`} className="text-sm font-medium">
            {t("agents.profile.add_tool")}
          </label>
          <Select value={adding} onValueChange={add} disabled={available.length === 0 || props.tools.length >= MAX_TOOLS}>
            <SelectTrigger id={`${id}-add`}>
              <SelectValue placeholder={available.length === 0 ? t("agents.profile.no_more_tools") : t("ds.select.placeholder")} />
            </SelectTrigger>
            <SelectContent>
              {available.map((tool) => (
                <SelectItem key={tool.tool_id} value={tool.tool_id}>
                  {tool.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </section>
  );
}

function ToolRow(props: {
  choice: ToolChoice;
  tool: ToolSummary | undefined;
  editable: boolean;
  technical: boolean;
  onChange(change: Partial<ToolChoice>): void;
  onRemove(): void;
}) {
  const t = useT();
  const { choice, tool } = props;
  const name = tool?.name ?? choice.tool_id;
  // A tool the catalogue no longer lists is still shown with its switches: what it was set to is
  // exactly what somebody reviewing the agent needs to see.
  const acts = tool ? tool.effect === "write_act" : true;
  const asks = !choice.approval_off;
  return (
    <li className="grid gap-2 rounded-md border border-border p-3" data-testid="agent-tool">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{name}</span>
        {props.technical && <code className="font-mono text-xs text-fg-muted">{choice.tool_id}</code>}
        {acts && !asks && (
          <Badge tone="danger" icon={ShieldAlert}>
            {t("agents.profile.runs_without_asking")}
          </Badge>
        )}
        {choice.safe_after_untrusted && <Badge icon={ShieldCheck}>{t("agents.profile.safe_after_untrusted")}</Badge>}
        {props.editable && (
          <Button variant="ghost" size="sm" className="ml-auto" onClick={props.onRemove} aria-label={t("agents.profile.remove_tool", { name })}>
            <Trash2 aria-hidden />
          </Button>
        )}
      </div>
      {tool?.description && <p className="text-sm text-fg-muted">{tool.description}</p>}
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {acts && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-accent"
              checked={asks}
              disabled={!props.editable}
              onChange={(e) => props.onChange({ approval_off: !e.target.checked })}
            />
            {t("agents.profile.ask_before_running")}
          </label>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-accent"
            checked={!!choice.safe_after_untrusted}
            disabled={!props.editable}
            onChange={(e) => props.onChange({ safe_after_untrusted: e.target.checked })}
          />
          {t("agents.profile.safe_after_untrusted_switch")}
        </label>
      </div>
      {props.editable && (!asks || choice.safe_after_untrusted) && <p className="text-xs text-fg-muted">{t("agents.profile.audited")}</p>}
    </li>
  );
}
