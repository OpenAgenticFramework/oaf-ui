// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Publishing…** (oaf-ui#141, real-login pass A1), over `FakeApi`: an approved publish runs when the
 * assistant takes it up, which on a real server can be minutes later. Until a new version exists the
 * builder says it is publishing, offers no second Publish and no "The draft is ready"; the version then
 * shows by itself.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import type { PendingAction } from "../m09/PendingActions";
import { renderSignedIn } from "../harness";
import AgentBuilder from "./AgentBuilder";
import { forgetUnstored } from "./assistant";

vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  forgetUnstored();
  vi.restoreAllMocks();
  window.history.pushState(null, "", "/");
});

async function post(fake: FakeApi, path: string, body: unknown) {
  const r = await fake.fetch(`${fake.baseUrl}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  return (await r.json()) as { id: string; run_id: string };
}

test("after an approved publish the builder says Publishing… until the version exists, with no second Publish", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  // The test request approved: the assistant asks to publish next.
  const testRequest = fake.pendingActions.find((a) => a.status === "open")!;
  await post(fake, `/v1/pending-actions/${testRequest.id}/approve`, { comment: null });
  // The publish waits for the assistant to take it up (held here, as a busy server does).
  const assistant = fake.agentAssistant;
  const original = assistant.answered.bind(assistant);
  let held: (() => void) | null = null;
  vi.spyOn(assistant, "answered").mockImplementation((action: PendingAction, opts?: { byRule?: boolean }) => {
    if (action.status === "approved" && action.confirms?.operation_id === "publishAgent") {
      held = () => void original(action, opts);
      return true;
    }
    return original(action, opts);
  });

  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const panel = await screen.findByRole("region", { name: "Builder panel" }, { timeout: 5000 });
  const card = await within(panel).findByTestId("approval-card", {}, { timeout: 5000 });
  expect(card).toHaveTextContent("Publish");
  await user.click(within(card).getByRole("button", { name: "Approve" }));

  const publishing = await within(panel).findByTestId("builder-publishing");
  expect(publishing).toHaveAttribute("role", "status");
  expect(publishing).toHaveTextContent(/^Publishing/);
  expect(publishing).toHaveTextContent(/the assistant publishes .+ next/);
  expect(within(panel).getByTestId("save-state")).toHaveTextContent(/^Publishing/);
  expect(within(panel).getByTestId("save-state")).toHaveAttribute("data-state", "publishing");
  // Nothing offers to publish again meanwhile, and the draft is not called ready.
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(within(panel).queryByTestId("builder-next-steps")).toBeNull();
  expect(within(panel).queryByTestId("builder-publish")).toBeNull();
  expect(within(panel).getByTestId("builder-publishing")).toBeVisible();

  // The assistant takes it up: the version shows, and the next steps with it.
  expect(held).not.toBeNull();
  held!();
  await waitFor(() => expect(within(panel).queryByTestId("builder-publishing")).toBeNull(), { timeout: 5000 });
  expect(await within(panel).findByText("Published v1")).toBeVisible();
  expect(within(panel).getByTestId("save-state")).not.toHaveTextContent(/Publishing/);
});

test("a publish approved on the Needs you page shows Publishing… in the builder without a click there (oaf-ui#170)", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  const testRequest = fake.pendingActions.find((a) => a.status === "open")!;
  await post(fake, `/v1/pending-actions/${testRequest.id}/approve`, { comment: null });
  // The publish is held until the assistant takes it up, as a busy server does.
  const assistant = fake.agentAssistant;
  const original = assistant.answered.bind(assistant);
  let held: (() => void) | null = null;
  vi.spyOn(assistant, "answered").mockImplementation((action: PendingAction, opts?: { byRule?: boolean }) => {
    if (action.status === "approved" && action.confirms?.operation_id === "publishAgent") {
      held = () => void original(action, opts);
      return true;
    }
    return original(action, opts);
  });
  // Approved elsewhere (the Needs you page answers the same request), before the builder is open.
  const publishRequest = fake.pendingActions.find((a) => a.status === "open" && a.confirms?.operation_id === "publishAgent")!;
  await post(fake, `/v1/pending-actions/${publishRequest.id}/approve`, { comment: null });

  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const panel = await screen.findByRole("region", { name: "Builder panel" }, { timeout: 5000 });
  await waitFor(() => expect(within(panel).getByTestId("save-state")).toHaveAttribute("data-state", "publishing"), { timeout: 5000 });
  expect(within(panel).getByTestId("builder-publishing")).toHaveTextContent(/^Publishing/);
  expect(within(panel).queryByTestId("builder-publish")).toBeNull();

  // The assistant takes it up: the approval is used, the version shows, and Publishing… ends by itself.
  expect(held).not.toBeNull();
  held!();
  await waitFor(() => expect(within(panel).queryByTestId("builder-publishing")).toBeNull(), { timeout: 5000 });
  expect(await within(panel).findByText("Published v1")).toBeVisible();
});

test("the header's state and Needs you sit in one row under the name, never stacked beside it (oaf-ui#170)", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const panel = await screen.findByRole("region", { name: "Builder panel" }, { timeout: 5000 });
  const needsYou = await within(panel).findByTestId("needs-you", {}, { timeout: 5000 });
  const head = panel.querySelector(".oaf-panel-head")!;
  // Nothing beside the name: the first row holds the name and the actions only.
  expect(head.querySelector(".oaf-panel-head__badges")).toBeNull();
  const row = within(panel).getByTestId("builder-badges");
  expect(row.closest(".oaf-panel-head__below")).not.toBeNull();
  expect(row).toContainElement(needsYou);
  expect(row).toHaveTextContent(/^Draft/);
  // The save state follows them on the same line.
  expect(row.nextElementSibling).toBe(within(panel).getByTestId("save-state"));
});

test("a publish the platform refuses ends Publishing…, shows why, and offers Publish again (review of #399)", async () => {
  // oaf-api rolls a refused publish back and leaves its approval approved and unused, so a retry after a fix can
  // use it: the unused approval alone must not hold "Publishing…" for ever.
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  const testRequest = fake.pendingActions.find((a) => a.status === "open")!;
  await post(fake, `/v1/pending-actions/${testRequest.id}/approve`, { comment: null });
  fake.agentAssistant.publishRefusal = "agent.tests_failed";
  const publishRequest = fake.pendingActions.find((a) => a.status === "open" && a.confirms?.operation_id === "publishAgent")!;
  await post(fake, `/v1/pending-actions/${publishRequest.id}/approve`, { comment: null });
  expect(fake.pendingActions.find((a) => a.id === publishRequest.id)).toMatchObject({ status: "approved", used_at: null });

  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={20} pendingPollMs={20} />);
  const panel = await screen.findByRole("region", { name: "Builder panel" }, { timeout: 5000 });
  const last = await within(panel).findByTestId("builder-last-step", {}, { timeout: 5000 });
  await waitFor(() => expect(last).toHaveTextContent(/^Last step was refused/), { timeout: 5000 });
  expect(within(last).getByTestId("builder-last-step-reason")).toHaveTextContent("The agent's tests did not pass, so it was not published.");
  // Read again a few times: the unused approval stays in the API, and Publishing… does not come back.
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(within(panel).queryByTestId("builder-publishing")).toBeNull();
  expect(within(panel).getByTestId("save-state")).toHaveAttribute("data-state", "saved");
  expect(within(panel).getByTestId("builder-publish")).toBeVisible();
});
