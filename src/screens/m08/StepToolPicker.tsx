// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A step's tool, by name**: the tools a step can be given (`stepTools`). A choice writes the id and
 * version the publish pins by; the arguments and the connection stay, and the connection's own field
 * says when it no longer fits.
 *
 * A saved tool the list does not hold (an older version, an import) is kept and shown by its id. While the list is not read, is empty, or the
 * value is not a tool at all, the field stays the JSON it was (`fallback`), so nothing is out of reach.
 */
import type { ReactNode } from "react";
import { Field } from "../../ds/components/form";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/stepConnection.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { useTools } from "../m06/catalogue";
import { stepTool, stepTools, type StepTool } from "./connectionFit";
import { SELECT_CLASS } from "./selectClass";

addCatalogue(words);
addCatalogue(workflowsScreenWords);

const keyOf = (tool: Pick<StepTool, "tool_id" | "schema_version">) => `${tool.tool_id}@${tool.schema_version}`;

export function StepToolPicker({ value, editable, onCommit, fallback }: { value: unknown; editable: boolean; onCommit(tool: { tool_id: string; schema_version: number }): void; fallback: ReactNode }) {
  const t = useT();
  const catalogue = useTools().data;
  const saved = stepTool(value);
  const offered = stepTools(catalogue ?? []);
  if (offered.length === 0 || (value !== undefined && saved === null)) return <>{fallback}</>;
  const listed = saved && offered.find((s) => keyOf(s) === keyOf(saved));
  const name = (s: { name: string; tool_id: string }) => (s.name === s.tool_id ? s.name : t("step_connection.tool_option", { name: s.name, id: s.tool_id }));
  return (
    <Field label={t("workflows.setting.tool")} description={t("workflows.panel.required")}>
      {(p) => (
        <select
          {...p}
          className={SELECT_CLASS}
          value={saved ? keyOf(saved) : ""}
          disabled={!editable}
          onChange={(e) => {
            const chosen = offered.find((s) => keyOf(s) === e.target.value);
            if (chosen) onCommit({ tool_id: chosen.tool_id, schema_version: chosen.schema_version });
          }}
        >
          {!saved && <option value="">{t("step_connection.choose_tool")}</option>}
          {saved && !listed && <option value={keyOf(saved)}>{t("step_connection.tool_version", { id: saved.tool_id, version: saved.schema_version })}</option>}
          {offered.map((s) => (
            <option key={keyOf(s)} value={keyOf(s)}>
              {name(s)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
