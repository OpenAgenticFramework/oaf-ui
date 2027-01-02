// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Publish asks once, for a workflow too** (oaf-ui#155): the publish step `PublishWithTests` opens over
 * `FakeApi`, what it says, where the focus goes and what it holds off.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import type { DraftSync } from "./samples";
import { PublishWithTests } from "./TestsPanel";
import type { Workflow } from "./workflows";

vi.setConfig({ testTimeout: 20_000 });

afterEach(async () => {
  await i18n.changeLanguage("en");
});

const START = { id: "start", kind: { slug: "trigger.schedule", version: 1 }, settings: { cron: "0 9 * * 1" }, position: { x: 0, y: 0 }, mode: "all_items" } as const;
const NOTIFY = { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { to: "ops@example.test", subject: "Weekly", body: "Done" }, position: { x: 280, y: 0 }, mode: "per_item" } as const;
const GRAPH: WorkflowGraph = { nodes: [START, NOTIFY], edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }] };

function agentStep(id: string, agentId: string) {
  return { id, kind: { slug: "agent.published", version: 1 }, settings: { agent_id: agentId }, position: { x: 140, y: 120 }, mode: "per_item" as const };
}

/** The workflow as the page holds it, with this person holding its lock. */
function held(fake: FakeApi, id: string, extra: Partial<Workflow> = {}): Workflow {
  fake.workflows.locks.set(id, { holder: fake.me.user_id, acquired_at: "", renewed_at: "", expires_at: new Date(Date.now() + 60_000).toISOString() });
  return { ...fake.workflows.row(id)!, lock: null, problems: [], ...extra } as unknown as Workflow;
}

const syncOf = (fake: FakeApi, id: string): DraftSync => ({ flush: async () => fake.workflows.row(id)!.revision, refresh: async () => undefined });

const opener = () => within(screen.getByTestId("publish-with-tests")).getByRole("button", { name: "Publish" });

test("Publish asks first: version 1, what it may do outside OAF, focus on Publish, and Esc publishes nothing", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Weekly report", GRAPH);
  const workflow = held(fake, wf.id);
  await renderSignedIn(fake, () => <PublishWithTests workflow={workflow} sync={syncOf(fake, wf.id)} ready graph={GRAPH} />);

  expect(opener()).toHaveAttribute("aria-haspopup", "dialog");
  await user.click(opener());
  const step = await screen.findByRole("dialog", { name: "Publish Weekly report" });
  expect(step).toHaveAccessibleDescription("This makes version 1.");
  // Its one schedule step is armed by the publish; nothing runs yet, so no run finishes on an older one.
  expect(within(step).getByTestId("publish-step-running")).toHaveTextContent("Its trigger starts the new version.");
  expect(within(step).getByTestId("publish-step-running")).not.toHaveTextContent("Runs already going");
  expect(within(step).getByTestId("publish-step-outside")).toHaveTextContent("Will be able to send messages");
  // Enter confirms what the person chose: the focus starts on Publish (user decision on #155).
  await waitFor(() => expect(within(step).getByRole("button", { name: "Publish" })).toHaveFocus());

  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(opener()).toHaveFocus());
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(0);

  await user.click(opener());
  await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Publish" })).toHaveFocus());
  await user.keyboard("{Enter}");
  expect(await screen.findByText("Published as version 1.")).toBeVisible();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(1);
  // The step is gone and its Publish is still here: the focus goes back to it, not to the body (review P2-1).
  await waitFor(() => expect(opener()).toHaveFocus());
});

test("a double click, or Enter held down, on the step's Publish publishes once (the busy Publish takes no second press)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Weekly report", GRAPH);
  const workflow = held(fake, wf.id);
  await renderSignedIn(fake, () => <PublishWithTests workflow={workflow} sync={syncOf(fake, wf.id)} ready graph={GRAPH} />);
  await user.click(opener());
  const step = await screen.findByRole("dialog", { name: "Publish Weekly report" });
  await user.dblClick(within(step).getByRole("button", { name: "Publish" }));
  expect(await screen.findByText("Published as version 1.")).toBeVisible();
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(1);

  const other = fake.workflows.draft("Daily digest", GRAPH);
  const second = held(fake, other.id);
  await renderSignedIn(fake, () => <PublishWithTests workflow={second} sync={syncOf(fake, other.id)} ready graph={GRAPH} />);
  await user.click(within(screen.getAllByTestId("publish-with-tests")[1]).getByRole("button", { name: "Publish" }));
  const next = await screen.findByRole("dialog", { name: "Publish Daily digest" });
  await waitFor(() => expect(within(next).getByRole("button", { name: "Publish" })).toHaveFocus());
  await user.keyboard("{Enter>3/}");
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${other.id}/publish`, "POST")).toHaveLength(1));
});

test("after Unpublish the step says it makes a new version, not version 1 (its versions are kept)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Weekly report", GRAPH);
  // As `stopWorkflow` leaves it: a draft again, nothing live, its last live version remembered.
  const workflow = held(fake, wf.id, { state: "draft", published_version: null, last_live_version: 2, first_published_at: "2026-12-01T09:00:00Z" } as Partial<Workflow>);
  await renderSignedIn(fake, () => <PublishWithTests workflow={workflow} sync={syncOf(fake, wf.id)} ready graph={GRAPH} />);
  await user.click(opener());
  const step = await screen.findByRole("dialog", { name: "Publish Weekly report" });
  expect(step).toHaveAccessibleDescription("This makes a new version.");
  // Nothing is live, so no run is said to finish on an older version.
  expect(within(step).getByTestId("publish-step-running")).not.toHaveTextContent("Runs already going");
  await i18n.changeLanguage("es");
  expect(await screen.findByRole("dialog", { name: "Publicar Weekly report" })).toHaveAccessibleDescription("Esto crea una versión nueva.");
});

test("a known failed test opens straight on the reason, with no refused publish first (#173, point 3)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Weekly report", GRAPH);
  fake.workflows.lastTests.set(wf.id, { run_id: "run_failed1", outcome: "failed", finished_at: new Date().toISOString() });
  const workflow = held(fake, wf.id, { last_test: fake.workflows.lastTests.get(wf.id) });
  await renderSignedIn(fake, () => <PublishWithTests workflow={workflow} sync={syncOf(fake, wf.id)} ready graph={GRAPH} />);

  await user.click(opener());
  const step = await screen.findByRole("dialog", { name: "Publish Weekly report" });
  expect(within(step).getByTestId("publish-step-gate")).toHaveTextContent("Last test failed.");
  expect(within(step).getByRole("link", { name: "See the test run" })).toHaveAttribute("href", "/runs/run_failed1");
  const reason = within(step).getByLabelText("Why publish with failing tests?");
  await waitFor(() => expect(reason).toHaveFocus());
  expect(reason).toHaveAttribute("maxlength", "500");
  expect(within(step).queryByRole("button", { name: "Publish" })).toBeNull();
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(0);

  await user.click(within(step).getByRole("button", { name: "Publish anyway" }));
  expect(await within(step).findByText("Give a reason to publish anyway.")).toBeVisible();
  expect(fake.requestsTo(`/v1/workflows/${wf.id}/publish`, "POST")).toHaveLength(0);
  await user.type(reason, "The feed is down today");
  await user.click(within(step).getByRole("button", { name: "Publish anyway" }));
  expect(await screen.findByText("Published as version 1.")).toBeVisible();
  expect(fake.workflowSamples.lastOverride).toBe("The feed is down today");
});

test("a step's agent never published holds Publish off, says why, and Publish the agent there lets it go", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const reader = fake.draftAgent("Page reader");
  const graph: WorkflowGraph = { nodes: [START, agentStep("read", reader.id)], edges: [{ from_node: "start", from_port: "main", to_node: "read", to_port: "main" }] };
  const wf = fake.workflows.draft("Weekly report", graph);
  const workflow = held(fake, wf.id);
  await renderSignedIn(fake, () => <PublishWithTests workflow={workflow} sync={syncOf(fake, wf.id)} ready graph={graph} />);

  await user.click(opener());
  const step = await screen.findByRole("dialog", { name: "Publish Weekly report" });
  const notice = await within(step).findByTestId("run-agent-unpublished");
  expect(notice).toHaveTextContent("“Page reader” is not published yet");
  const publish = within(step).getByRole("button", { name: "Publish" });
  expect(publish).toBeDisabled();
  expect(publish).toHaveAccessibleDescription("Publishing is refused until it is published. Publish it first, then this workflow.");
  // Not on Cancel (oaf-ui#437): the step itself, with the notice next in reach.
  await waitFor(() => expect(step).toHaveFocus());
  expect(within(step).getByRole("button", { name: "Cancel" })).not.toHaveFocus();

  await user.click(within(notice).getByRole("button", { name: "Publish the agent" }));
  await waitFor(() => expect(within(step).queryByTestId("run-agent-unpublished")).toBeNull(), { timeout: 5_000 });
  expect(within(step).getByRole("button", { name: "Publish" })).toBeEnabled();
});

test("a next version says what changes for the people who run it, in English and Spanish", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "owner";
  const writer = fake.publishAgent({ name: "Report writer" });
  const first: WorkflowGraph = { nodes: [START, agentStep("write", writer.id), NOTIFY], edges: [{ from_node: "start", from_port: "main", to_node: "write", to_port: "main" }, { from_node: "write", from_port: "main", to_node: "notify", to_port: "main" }] };
  const wf = fake.workflows.draft("Weekly report", first);
  fake.workflows.publishAsSomebody(wf.id);
  // The agent changed since: a step runs its published version, without those changes.
  writer.prompt = "Shorter, please.";
  // The draft adds a step, changes another and only moves a third on the canvas.
  const draft: WorkflowGraph = {
    nodes: [{ ...START, position: { x: 40, y: 40 } }, agentStep("write", writer.id), { ...NOTIFY, settings: { ...NOTIFY.settings, subject: "Weekly, again" } }, { id: "archive", kind: { slug: "data.set", version: 1 }, settings: {}, position: { x: 560, y: 0 }, mode: "per_item" }],
    edges: [...first.edges, { from_node: "notify", from_port: "main", to_node: "archive", to_port: "main" }],
  };
  const workflow = held(fake, wf.id, { state: "published", published_version: 1, unpublished_changes: true } as Partial<Workflow>);
  await renderSignedIn(fake, () => <PublishWithTests workflow={workflow} sync={syncOf(fake, wf.id)} ready graph={draft} />);

  await user.click(opener());
  let step = await screen.findByRole("dialog", { name: "Publish Weekly report" });
  expect(step).toHaveAccessibleDescription("This makes a new version. Published v1 keeps running until you confirm.");
  expect(within(step).getByTestId("publish-step-running")).toHaveTextContent("Runs already going finish on v1.");
  const changes = await within(step).findByTestId("publish-step-changes");
  expect(changes).toHaveTextContent("Adds the step archive");
  expect(changes).toHaveTextContent("Changes the step notify");
  expect(changes).toHaveTextContent("1 connection between steps changes.");
  expect(changes).not.toHaveTextContent("start");
  expect(changes).not.toHaveTextContent("write");
  const agents = await within(step).findByTestId("publish-step-agents");
  expect(agents).toHaveTextContent("Report writer runs its Published v1. Its unpublished changes are not included.");
  // The agent's robot before its name, as everywhere an agent is named.
  expect(within(agents).getByTestId("agent-avatar")).toBeInTheDocument();

  await user.click(within(step).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await i18n.changeLanguage("es");
  await user.click(within(screen.getByTestId("publish-with-tests")).getByRole("button", { name: "Publicar" }));
  step = await screen.findByRole("dialog", { name: "Publicar Weekly report" });
  expect(step).toHaveAccessibleDescription("Esto crea una versión nueva. Publicado v1 sigue en servicio hasta que confirmes.");
  expect(within(step).getByTestId("publish-step-running")).toHaveTextContent("Las ejecuciones en curso terminan en v1.");
  expect(await within(step).findByTestId("publish-step-changes")).toHaveTextContent("Añade el paso archive");
  expect(within(step).getByTestId("publish-step-running")).toHaveTextContent("Su activador inicia la versión nueva.");
  expect(await within(step).findByTestId("publish-step-agents")).toHaveTextContent("Report writer ejecuta su Publicado v1. Sus cambios sin publicar no se incluyen.");
});
