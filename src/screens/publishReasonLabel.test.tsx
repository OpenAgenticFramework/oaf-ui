// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One label for the reason to publish with failing tests** (user decision 2026-12-30): the agent's publish step and
 * the workflow's ask it in the same words, in English and Spanish.
 */
import { screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../api/fake";
import type { WorkflowGraph } from "../ds/canvas/graph";
import { i18n } from "../i18n";
import { renderSignedIn } from "./harness";
import type { Agent } from "./m06/agents";
import { PublishDialog } from "./m06/PublishDialog";
import WorkflowPublishDialog from "./m08/WorkflowPublishDialog";
import type { Workflow } from "./m08/workflows";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

const LABELS = [
  ["en", "Why publish with failing tests?"],
  ["es", "¿Por qué publicar con pruebas fallidas?"],
] as const;

const GRAPH: WorkflowGraph = { nodes: [{ id: "start", kind: { slug: "trigger.schedule", version: 1 }, settings: { cron: "0 9 * * 1" }, position: { x: 0, y: 0 }, mode: "all_items" }], edges: [] };
const none = () => undefined;

test.each(LABELS)("the agent's publish step, refused for failing tests, asks the reason as the workflow's does (%s)", async (language, label) => {
  await i18n.changeLanguage(language);
  const fake = new FakeApi();
  const draft = fake.draftAgent("Triage bot");
  const agent = fake.agents.find((a) => a.id === draft.id) as Agent;
  await renderSignedIn(fake, () => <PublishDialog agent={agent} failing={[]} error={null} busy={false} onConfirm={none} onOverride={none} onClose={none} />);
  expect(await screen.findByLabelText(label)).toBeVisible();
});

test.each(LABELS)("the workflow's publish step, refused for failing tests, asks the reason as the agent's does (%s)", async (language, label) => {
  await i18n.changeLanguage(language);
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Weekly report", GRAPH);
  const workflow = { ...fake.workflows.row(wf.id)!, lock: null, problems: [] } as unknown as Workflow;
  await renderSignedIn(fake, () => <WorkflowPublishDialog workflow={workflow} graph={GRAPH} gate={null} failing error={null} busy={false} onConfirm={none} onOverride={none} onClose={none} />);
  expect(await screen.findByLabelText(label)).toBeVisible();
});
