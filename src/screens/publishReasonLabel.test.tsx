// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **One label for the reason to publish with failing tests** (user decision 2026-12-30): the agent's publish step and
 * the workflow's ask it in the same words, in English and Spanish, whether the publish was refused or the workflow's
 * latest test is known to have failed; only a workflow with no passing test at all asks its own question.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../api/fake";
import type { WorkflowGraph } from "../ds/canvas/graph";
import { i18n } from "../i18n";
import { renderSignedIn } from "./harness";
import type { Agent } from "./m06/agents";
import { PublishDialog } from "./m06/PublishDialog";
import WorkflowPublishDialog from "./m08/WorkflowPublishDialog";
import { PublishWithTests } from "./m08/TestsPanel";
import { testGateOf, type Workflow } from "./m08/workflows";
import type { PendingAction } from "./m09/PendingActions";
import { ApprovalCard } from "./m15/ApprovalCard";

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

/** The workflow as its page holds it, with this person holding its lock and the latest test the service recorded. */
function heldWorkflow(fake: FakeApi, lastTest: Workflow["last_test"]) {
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Weekly report", GRAPH);
  fake.workflows.locks.set(wf.id, { holder: fake.me.user_id, acquired_at: "", renewed_at: "", expires_at: new Date(Date.now() + 60_000).toISOString() });
  if (lastTest) fake.workflows.lastTests.set(wf.id, lastTest);
  return { ...fake.workflows.row(wf.id)!, lock: null, problems: [], last_test: lastTest } as unknown as Workflow;
}

const FAILED = { run_id: "run_failed1", outcome: "failed", finished_at: new Date().toISOString() } as Workflow["last_test"];
const NO_PASSING_TEST = { en: "Why publish without a passing test?", es: "¿Por qué publicas sin una prueba aprobada?" } as const;

test.each(LABELS)("a workflow whose latest test failed opens Publish on the failing-tests question (%s)", async (language, label) => {
  await i18n.changeLanguage(language);
  const fake = new FakeApi();
  const workflow = heldWorkflow(fake, FAILED);
  await renderSignedIn(fake, () => <PublishWithTests workflow={workflow} sync={{ flush: async () => workflow.revision, refresh: async () => undefined }} ready graph={GRAPH} />);
  await userEvent.setup().click(within(screen.getByTestId("publish-with-tests")).getByRole("button", { name: i18n.t("workflows.tests.publish") }));
  const step = await screen.findByRole("dialog");
  await waitFor(() => expect(within(step).getByLabelText(label)).toHaveFocus());
  expect(within(step).queryByLabelText(NO_PASSING_TEST[language])).toBeNull();
});

test("a workflow with no completed test keeps its own question on Publish", async () => {
  const fake = new FakeApi();
  const workflow = heldWorkflow(fake, null);
  await renderSignedIn(fake, () => <PublishWithTests workflow={workflow} sync={{ flush: async () => workflow.revision, refresh: async () => undefined }} ready graph={GRAPH} />);
  await userEvent.setup().click(within(screen.getByTestId("publish-with-tests")).getByRole("button", { name: "Publish" }));
  const step = await screen.findByRole("dialog");
  await waitFor(() => expect(within(step).getByLabelText(NO_PASSING_TEST.en)).toHaveFocus());
});

const ASSISTANT_PUBLISH = {
  id: "pa_1",
  kind: "assistant_change",
  status: "open",
  subject: "Publish this workflow: Digest",
  description: null,
  change_diff: null,
  confirms: { operation_id: "publishWorkflow", target_kind: "workflow", target_id: "wf_1", revision: 3 },
} as unknown as PendingAction;

test.each([
  ["en", FAILED, LABELS[0][1]],
  ["es", FAILED, LABELS[1][1]],
  ["en", null, NO_PASSING_TEST.en],
] as const)("the assistant's publish card asks the same question as the publish step (%s, last test %o)", async (language, lastTest, label) => {
  await i18n.changeLanguage(language);
  const fake = new FakeApi();
  const gate = testGateOf({ last_test: lastTest } as unknown as Workflow);
  await renderSignedIn(fake, () => <ApprovalCard action={ASSISTANT_PUBLISH} gate={gate} onPublishAnyway={async () => 2} onAnswered={() => undefined} />);
  const card = await screen.findByTestId("approval-card");
  await userEvent.setup().click(within(card).getByRole("button", { name: i18n.t("workflows.tests.publish_anyway") }));
  expect(await within(card).findByLabelText(label)).toBeVisible();
});
