// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The change an approval asks about, in words (oaf-ui#117), from the diff shapes the service renders:
 * M08's list of entries for a workflow and M06's field lines for an agent.
 */
import { render, screen, within } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { ChangeDiff } from "./ChangeDiff";
import { readDiff } from "./changeDiffModel";
import builderWords from "../../i18n/lazy/builderWords.json";

function show(diff: string, language: "en" | "es" = "en") {
  render(
    <I18nextProvider i18n={createI18n(language)}>
      <ChangeDiff diff={diff} label="The change" />
    </I18nextProvider>,
  );
  return screen.getByTestId("approval-diff");
}

// As the tester's card carried it (2026-11-27), trimmed: a workflow's first test run.
const WORKFLOW = JSON.stringify([
  { target: "node", id: "ask_support", change: "added", before: null, after: { always_run: false, id: "ask_support", kind: { slug: "agent.published", version: 1 }, mode: "per_item", on_error: "stop", settings: { agent_id: "agt_1" }, position: { x: 0, y: 0 } } },
  { target: "node", id: "intake", change: "changed", before: { id: "intake", kind: { slug: "trigger.webhook", version: 1 }, settings: { path: "a" }, position: { x: 0, y: 0 } }, after: { id: "intake", kind: { slug: "trigger.webhook", version: 1 }, settings: { path: "b" }, position: { x: 9, y: 9 } } },
  { target: "node", id: "old_step", change: "removed", before: { id: "old_step", kind: { slug: "logic.wait", version: 1 } }, after: null },
  { target: "edge", id: "intake.main->ask_support.main", change: "added", before: null, after: { from_node: "intake", from_port: "main", to_node: "ask_support", to_port: "main" } },
  { target: "edge", id: "intake.main->old_step.main", change: "removed", before: null, after: null },
  { target: "setting", id: "name", change: "changed", before: "Support", after: "Webhook support question" },
  { target: "setting", id: "summary_only", change: "added", before: null, after: false },
  { target: "setting", id: "max_run_time_s", change: "added", before: null, after: null },
]);

test("a workflow's diff reads as steps, connections and settings, with no JSON", () => {
  const diff = show(WORKFLOW);
  const items = within(diff).getAllByRole("listitem").map((li) => li.textContent);
  expect(items).toEqual([
    "Adds the step ask support (Agent)",
    "Changes the step intake (Webhook): path",
    "Removes the step old step (Wait)",
    "Connects intake to ask support",
    "Disconnects intake from old step",
    "NameBefore: SupportNow: Webhook support question",
    "Keep only a summary of each runNow: No",
    "Longest run (seconds)Now: (empty)",
  ]);
  expect(diff.textContent).not.toMatch(/[{}[\]"]/);
});

test("an agent's diff reads as each field before and now, and the hosts it may reach", () => {
  const diff = show(['name: null -> "Invoice reader"', 'prompt: "Read invoices." -> "Read invoices -> file them."', 'tools: null -> ["web.fetch","files.write"]', "summary_only: null -> false", 'allowed_hosts (unchanged): ["api.example.com"]'].join("\n"));
  const items = within(diff).getAllByRole("listitem").map((li) => li.textContent);
  expect(items).toEqual([
    "NameNow: Invoice reader",
    "InstructionsBefore: Read invoices.Now: Read invoices -> file them.",
    "ToolsNow: web.fetch, files.write",
    "Keep only a summary of each runNow: No",
    "Sites it may reach (unchanged)Now: api.example.com",
  ]);
});

test("Spanish reads the same change in Spanish", () => {
  const diff = show(WORKFLOW, "es");
  const items = within(diff).getAllByRole("listitem");
  expect(items[0].textContent).toBe("Añade el paso ask support (Agente)");
  expect(items.at(-2)!.textContent).toBe("Guardar solo un resumen de cada ejecuciónAhora: No");
});

test("JSON the screen cannot read is counted, with the service's text behind the technical view", () => {
  const diff = show('[{"op": "replace", "path": "/x"}, {"op": "add"}]');
  expect(diff.textContent).toContain("Changes: 2. This screen cannot show them in words.");
  expect(within(diff).getByText("Technical view")).toBeVisible();
  expect(diff.querySelector("details")?.open).toBe(false);
});

test("text that is already words is shown as the service wrote it", () => {
  expect(show("- schedule: daily 09:00\n+ schedule: mondays 09:00").textContent).toBe("- schedule: daily 09:00\n+ schedule: mondays 09:00");
});

test("readDiff tells the shapes apart", () => {
  expect(readDiff("[]").kind).toBe("workflow");
  expect(readDiff('name: "a" -> "b"').kind).toBe("agent");
  // One line that is not a field line makes the whole diff text, shown as written.
  expect(readDiff('name: "a" -> "b"\nsomething else').kind).toBe("text");
  expect(readDiff("name: not json -> \"b\"").kind).toBe("text");
  expect(readDiff('{"a": 1}').kind).toBe("unknown");
  expect(readDiff('[{"target": "node", "id": "x", "change": "renamed"}]').kind).toBe("unknown");
});

test("an input or output schema reads as its fields, and input_schema is named Input fields (OpenAgenticFramework#643)", () => {
  const input = { type: "object", properties: { org: { type: "string", default: "SemClone" }, limit: { type: "integer" } }, required: ["limit"], additionalProperties: false };
  const output = { type: "object", properties: { answer: { type: "string" } }, required: ["answer"], additionalProperties: false };
  const i18n = createI18n("en");
  i18n.addResourceBundle("en", "translation", builderWords.en, true, false);
  render(
    <I18nextProvider i18n={i18n}>
      <ChangeDiff diff={[`input_schema: null -> ${JSON.stringify(input)}`, `output_schema: null -> ${JSON.stringify(output)}`].join("\n")} label="The change" />
    </I18nextProvider>,
  );
  const diff = screen.getByTestId("approval-diff");
  expect(diff).not.toHaveTextContent("additionalProperties");
  expect(diff).toHaveTextContent("Input fields");
  const lists = within(diff).getAllByTestId("schema-fields");
  expect(within(lists[0]).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["org: text, default SemClone", "limit: whole number, required"]);
  expect(within(lists[1]).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["answer: text, required"]);
});

test("a schema the field list cannot say all of is shown as its text, so a constraint never changes unseen", () => {
  const i18n = createI18n("en");
  i18n.addResourceBundle("en", "translation", builderWords.en, true, false);
  const before = { type: "object", properties: { level: { type: "string", enum: ["low"] } }, additionalProperties: false };
  const after = { type: "object", properties: { level: { type: "string", enum: ["low", "high"] } }, additionalProperties: false };
  render(
    <I18nextProvider i18n={i18n}>
      <ChangeDiff diff={`input_schema: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`} label="The change" />
    </I18nextProvider>,
  );
  const diff = screen.getByTestId("approval-diff");
  expect(within(diff).queryByTestId("schema-fields")).toBeNull();
  expect(diff).toHaveTextContent("high");
});
