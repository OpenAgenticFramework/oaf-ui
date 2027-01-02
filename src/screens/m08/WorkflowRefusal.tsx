// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A refused publish or test run. `workflow.graph_invalid` names what is wrong in `details.problems`
 * (a connection that does not fit its tool is found only there, never by the draft save:
 * OpenAgenticFramework#671), so each is said by its own text, with its step.
 *
 * `workflow.quick_agent_invalid` names the step (`node_id`), the setting (`setting`, a path such as
 * `quick_agent.settings.temperature`) and the rule (`reason`) in its details
 * (OpenAgenticFramework#769), so the line says which step's setting to change and why. A step or
 * setting that is not a plain name, or a rule this UI does not know, is not said.
 */
import { useTranslation } from "react-i18next";
import type { ApiErrorBody } from "../../api/errors";
import type { GraphProblem } from "../../ds/canvas/graph";
import { problemText } from "../../ds/canvas/problems";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/stepConnection.json";
import quickAgentRefusalScreenWords from "../../i18n/lazy/quickAgentRefusalScreen.json";

addCatalogue(words);
addCatalogue(quickAgentRefusalScreenWords);

function problemsOf(error: ApiErrorBody): GraphProblem[] {
  const sent = error.error.code === "workflow.graph_invalid" ? (error.error.details as Record<string, unknown> | undefined)?.problems : undefined;
  if (!Array.isArray(sent)) return [];
  return sent.filter((p): p is GraphProblem => typeof p === "object" && p !== null && typeof (p as GraphProblem).message_key === "string" && typeof (p as GraphProblem).code === "string");
}

const QUICK_RULES = ["required", "invalid", "not_allowed", "not_found", "unsupported", "provider_unsupported", "engine_not_found"] as const;
type QuickRule = (typeof QUICK_RULES)[number];
const PLAIN = /^[A-Za-z0-9_.:@/$-]{1,80}$/;
const plain = (v: unknown): v is string => typeof v === "string" && PLAIN.test(v);

function quickAgentOf(error: ApiErrorBody): { step: string; setting: string; rule: QuickRule; unsupported: string[] } | null {
  if (error.error.code !== "workflow.quick_agent_invalid") return null;
  const d = (error.error.details ?? {}) as Record<string, unknown>;
  const rule = QUICK_RULES.find((r) => r === d.reason);
  if (!plain(d.node_id) || !plain(d.setting) || rule === undefined) return null;
  const unsupported = rule === "unsupported" && Array.isArray(d.unsupported) ? d.unsupported.filter(plain) : [];
  return { step: d.node_id, setting: d.setting, rule, unsupported };
}

export function WorkflowRefusal({ error }: { error: ApiErrorBody }) {
  const t = useT();
  const { i18n } = useTranslation();
  const problems = problemsOf(error);
  const quick = quickAgentOf(error);
  return (
    <ApiErrorMessage error={error}>
      {quick && (
        <p>
          {t("quick_agent_refusal.at", { step: quick.step, setting: quick.setting, rule: t(`quick_agent_refusal.rule.${quick.rule}`) })}
          {quick.unsupported.length > 1 && <> {t("quick_agent_refusal.unsupported_list", { names: quick.unsupported.join(", ") })}</>}
        </p>
      )}
      {problems.length > 0 && (
        <ul className="grid gap-1">
          {problems.map((p, i) => {
            const text = problemText(t, (k) => i18n.exists(k), p);
            return <li key={i}>{p.node_id ? t("step_connection.at_step", { step: p.node_id, problem: text }) : text}</li>;
          })}
        </ul>
      )}
    </ApiErrorMessage>
  );
}
