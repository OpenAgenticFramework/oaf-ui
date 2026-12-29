// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The site card (`host_access`, oaf-ui#222, OpenAgenticFramework#55) wherever cards show: in the run's
 * card (Chat), on the run page, on the action's page and in Needs you. Each answer is asserted on the
 * body the service was sent: Allow once and Always for this agent are approves with `host_scope`, Deny
 * is a reject with none, and Always is offered only on an agent's run.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi, errorResponse } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { LiveRunCard } from "./LiveRun";
import PendingActions, { PendingActionPage } from "./PendingActions";
import RunPage from "./RunPage";

const POLL = 5;
const WHY = "The agent found this address itself while working. You did not ask for it by name.";

function siteCard(fake: FakeApi, opts: { workflowId?: string } = {}) {
  const agent = fake.draftAgent("Website Articles to CSV");
  return { agent, ...fake.plantSiteCard({ agentId: agent.id, host: "mistral.ai", workflowId: opts.workflowId }) };
}

const approves = (fake: FakeApi, id: string) => fake.requestsTo(`/v1/pending-actions/${id}/approve`, "POST").map((r) => r.body);
const rejects = (fake: FakeApi, id: string) => fake.requestsTo(`/v1/pending-actions/${id}/reject`, "POST").map((r) => r.body);

test("the card in a running run's card names the agent and the site, and Allow once sends host_scope once", async () => {
  const fake = new FakeApi();
  const { runId, actionId } = siteCard(fake);
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
  const user = userEvent.setup();

  // The run stays running: a site card never holds its run, and it is shown all the same.
  const card = await screen.findByTestId("pending-inline");
  expect(card).toHaveAttribute("data-action", actionId);
  expect(await within(card).findByRole("heading", { name: "Website Articles to CSV wants to open mistral.ai" })).toBeVisible();
  expect(card).toHaveTextContent(WHY);
  expect(within(card).getByTestId("pending-deadline")).toHaveTextContent("then denied.");
  expect(within(card).getByRole("button", { name: "Always for this agent" })).toBeVisible();
  expect(within(card).queryByRole("button", { name: "Approve" })).toBeNull();

  await user.click(within(card).getByRole("button", { name: "Allow once" }));
  await waitFor(() => expect(approves(fake, actionId)).toEqual([{ comment: null, host_scope: "once" }]));
  expect(await within(card).findByRole("status")).toHaveTextContent("Allowed.");
  expect(fake.hostGrants).toEqual([]);
});

test("Always for this agent sends host_scope always and saves the site on the agent", async () => {
  const fake = new FakeApi();
  const { agent, runId, actionId } = siteCard(fake);
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
  const user = userEvent.setup();

  const card = await screen.findByTestId("pending-inline");
  await user.click(within(card).getByRole("button", { name: "Always for this agent" }));
  await waitFor(() => expect(approves(fake, actionId)).toEqual([{ comment: null, host_scope: "always" }]));
  expect(fake.hostGrants).toMatchObject([{ agent_id: agent.id, host: "mistral.ai", from_run_id: runId }]);
});

test("Deny is a reject with no host_scope, and the run records the site", async () => {
  const fake = new FakeApi();
  const { runId, actionId } = siteCard(fake);
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
  const user = userEvent.setup();

  const card = await screen.findByTestId("pending-inline");
  await user.click(within(card).getByRole("button", { name: "Deny" }));
  await waitFor(() => expect(rejects(fake, actionId)).toEqual([{ comment: null }]));
  expect(approves(fake, actionId)).toEqual([]);
  expect(await within(card).findByRole("status")).toHaveTextContent("Denied. The agent will not open it.");
  expect(fake.runs.get(runId)!.run.denied_hosts).toEqual(["mistral.ai"]);
});

test("a workflow run's card offers no Always for this agent", async () => {
  const fake = new FakeApi();
  const { runId } = siteCard(fake, { workflowId: "wf_7" });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);

  const card = await screen.findByTestId("pending-inline");
  expect(within(card).getByRole("button", { name: "Allow once" })).toBeVisible();
  expect(within(card).getByRole("button", { name: "Deny" })).toBeVisible();
  expect(within(card).queryByRole("button", { name: "Always for this agent" })).toBeNull();
});

test("the run page shows the card while the run is running", async () => {
  const fake = new FakeApi();
  const { runId, actionId } = siteCard(fake);
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const user = userEvent.setup();

  const card = await screen.findByTestId("pending-inline", {}, { timeout: 5000 });
  expect(await within(card).findByRole("heading", { name: "Website Articles to CSV wants to open mistral.ai" })).toBeVisible();
  await user.click(within(card).getByRole("button", { name: "Always for this agent" }));
  await waitFor(() => expect(approves(fake, actionId)).toEqual([{ comment: null, host_scope: "always" }]));
});

test("the action's page answers with the same three buttons and says the deadline", async () => {
  const fake = new FakeApi();
  const { actionId } = siteCard(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={actionId} />);
  const user = userEvent.setup();

  expect(await screen.findByRole("heading", { level: 1, name: "Website Articles to CSV wants to open mistral.ai" })).toBeVisible();
  expect(screen.getByText(WHY)).toBeVisible();
  expect(screen.getByTestId("pending-deadline")).toHaveTextContent("If nobody does, it is denied.");
  expect(screen.getByTestId("pending-meta")).toHaveTextContent("Site access");
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();

  await user.click(screen.getByRole("button", { name: "Allow once" }));
  await waitFor(() => expect(approves(fake, actionId)).toEqual([{ comment: null, host_scope: "once" }]));
  expect(await screen.findByText("Allowed.")).toBeVisible();
});

test("the action's page of a workflow run offers no Always for this agent", async () => {
  const fake = new FakeApi();
  const { actionId } = siteCard(fake, { workflowId: "wf_7" });
  await renderSignedIn(fake, () => <PendingActionPage actionId={actionId} />);
  await screen.findByRole("button", { name: "Allow once" });
  expect(screen.getByRole("button", { name: "Deny" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Always for this agent" })).toBeNull();
});

test("Needs you lists the card by the agent's name and the site", async () => {
  const fake = new FakeApi();
  const { actionId } = siteCard(fake);
  await renderSignedIn(fake, () => <PendingActions />);

  const link = await screen.findByRole("link", { name: "Website Articles to CSV wants to open mistral.ai" });
  expect(link).toHaveAttribute("href", `/runs/pending/${actionId}`);
  expect(screen.getByTestId("pending-meta")).toHaveTextContent("Site access");
});

test("the waiting card is in the Needs you look, and the pressed answer is busy while the others say why they wait", async () => {
  const fake = new FakeApi();
  const { runId, actionId } = siteCard(fake);
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("POST", `/v1/pending-actions/${actionId}/approve`, async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={POLL} />);
  const user = userEvent.setup();

  const card = await screen.findByTestId("pending-inline");
  // The strong neutral edge and the solid Needs you pill, as every open card.
  expect(card).toHaveClass("border-border-strong");
  expect(within(card).getByText("Needs you").closest("[data-state]")).toHaveAttribute("data-state", "waiting_for_person");

  const once = within(card).getByRole("button", { name: "Allow once" });
  await user.click(once);
  const busy = await within(card).findByRole("button", { name: /Sending/ });
  expect(busy).toHaveAttribute("aria-busy", "true");
  const deny = within(card).getByRole("button", { name: "Deny" });
  expect(deny).toHaveAttribute("aria-disabled", "true");
  expect(deny).toHaveAccessibleDescription("Wait until the current action finishes.");
  await user.click(deny);
  release();
  await waitFor(() => expect(approves(fake, actionId)).toEqual([{ comment: null, host_scope: "once" }]));
  expect(rejects(fake, actionId)).toEqual([]);
});

test("an agent the person may not read is never named by its id: the words once refused, no id while read", async () => {
  const fake = new FakeApi();
  const { actionId } = fake.plantSiteCard({ agentId: "agt_hidden", host: "example.com" });
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("GET", "/v1/agents/agt_hidden", async () => {
    await held;
    return errorResponse(404, "agent.not_found");
  });
  await renderSignedIn(fake, () => <PendingActionPage actionId={actionId} />);

  // While the agent is read: the generic subject, with no id.
  expect(await screen.findByRole("heading", { level: 1, name: "An agent wants to open example.com" })).toBeVisible();
  expect(document.body).not.toHaveTextContent("agt_hidden");

  // Once the read is refused: the words for an agent the person cannot see.
  release();
  expect(await screen.findByRole("heading", { level: 1, name: "An agent you can't see wants to open example.com" })).toBeVisible();
  expect(document.body).not.toHaveTextContent("agt_hidden");
});
