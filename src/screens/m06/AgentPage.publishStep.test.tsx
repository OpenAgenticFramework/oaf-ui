// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Publish on the agent page asks once** (oaf-ui#145, N6; decision 8, as the builder's publish card):
 * Publish opens one short step that says what gets published, the changes since the live version and
 * the tools it may use, and only its own Publish publishes. Cancel publishes nothing.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderFully, renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const CALM = { pollMs: 5, ...AUTOSAVE };

function withTools(fake: FakeApi) {
  fake.tools.push(
    { tool_id: "web.fetch", name: "Fetch a web page", description: "", effect: "read", source: "builtin", schema_version: 1, connection_kind: null, general: false },
    { tool_id: "email.send", name: "Send an email", description: "", effect: "write_act", source: "builtin", schema_version: 2, connection_kind: null, general: false },
  );
}

test("publish on the agent page opens one step with the changes since the live version and the tools, and only its confirm publishes", async () => {
  const fake = new FakeApi();
  withTools(fake);
  const agent = fake.publishAgent({ name: "Triage bot" });
  // The next version, saved: new instructions and one tool that acts outside OAF.
  agent.prompt = "Sort tickets by urgency.";
  agent.tools = [{ tool_id: "email.send", schema_version: 2, approval_off: false, safe_after_untrusted: false }];
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  // The page is drawn before the first look at it: on a loaded runner drawing it is more than a wait's second.
  await renderFully(fake);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Publish" }));
  const step = await screen.findByRole("dialog", { name: "Publish Triage bot" });
  // It opens on Publish, so Enter confirms what the person chose (user decision on oaf-ui#155).
  await waitFor(() => expect(within(step).getByRole("button", { name: "Publish" })).toHaveFocus());
  expect(within(step).getByText("This makes a new version. Published v1 keeps serving until you confirm.")).toBeVisible();
  const changes = await within(step).findByTestId("publish-changes");
  expect(within(changes).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Instructions", "Tools"]);
  const tools = within(step).getByTestId("publish-tools");
  expect(tools).toHaveTextContent("Send an email");
  expect(await within(tools).findByText("Needs approval")).toBeVisible();
  // Opening the step publishes nothing.
  expect(fake.requestsTo(`/v1/agents/${agent.id}/publish`, "POST")).toHaveLength(0);

  // Cancel publishes nothing either.
  await user.click(within(step).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo(`/v1/agents/${agent.id}/publish`, "POST")).toHaveLength(0);
  expect(agent.current_version).toBe(1);
  // Focus goes back to the Publish that opened the step, not to the top of the page (test pass, AGT-3).
  await waitFor(() => expect(screen.getByRole("button", { name: "Publish" })).toHaveFocus());

  // Confirmed once: one publish, no second dialog.
  await user.click(screen.getByRole("button", { name: "Publish" }));
  const again = await screen.findByRole("dialog", { name: "Publish Triage bot" });
  await user.click(within(again).getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(agent.current_version).toBe(2));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo(`/v1/agents/${agent.id}/publish`, "POST")).toHaveLength(1);
  // Nothing is left to publish, so Publish has left the page: the focus is on the page's heading, not the
  // body (review P2-1; the keeper's fallback, since the dialog gave it back to a Publish that then left).
  await waitFor(() => expect(screen.queryByRole("button", { name: "Publish" })).toBeNull());
  await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Triage bot" })).toHaveFocus());
});

test("the first publish says it makes version 1 and lists no changes, and a tool that acts unattended says so", async () => {
  const fake = new FakeApi();
  withTools(fake);
  const draft = fake.draftAgent("Invoice reader");
  draft.model = { provider_id: fake.providers[0]?.id ?? "prv_1", model_name: "model-1" };
  draft.tools = [
    { tool_id: "web.fetch", schema_version: 1, approval_off: false, safe_after_untrusted: false },
    { tool_id: "email.send", schema_version: 2, approval_off: true, safe_after_untrusted: false },
  ];
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...CALM} />);
  await renderFully(fake);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Publish" }));
  const step = await screen.findByRole("dialog", { name: "Publish Invoice reader" });
  expect(within(step).getByText("This makes version 1. It starts answering conversations, its triggers and the API.")).toBeVisible();
  expect(within(step).queryByTestId("publish-changes")).toBeNull();
  const rows = within(within(step).getByTestId("publish-tools")).getAllByRole("listitem");
  expect(rows[0]).toHaveTextContent("Fetch a web page");
  // A read-only tool carries no mark; one that acts with its approval off says it acts without asking.
  await waitFor(() => expect(rows[1]).toHaveTextContent("Send an emailActs without asking"));
  expect(rows[0]).not.toHaveTextContent("Needs approval");
});

test("a draft changed by someone else while the step is open is not published unseen: the step shows it and asks again", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  agent.prompt = "Sort tickets by urgency.";
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await renderFully(fake);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Publish" }));
  const step = await screen.findByRole("dialog", { name: "Publish Triage bot" });
  await within(step).findByTestId("publish-changes");
  // Somebody else saves a new limit meanwhile.
  agent.max_steps = 12;
  agent.revision += 1;
  await user.click(within(step).getByRole("button", { name: "Publish" }));
  expect(await within(step).findByText("The draft changed while this was open. Check what gets published, then confirm again.")).toBeVisible();
  expect(fake.requestsTo(`/v1/agents/${agent.id}/publish`, "POST")).toHaveLength(0);
  await waitFor(() => expect(within(within(step).getByTestId("publish-changes")).getAllByRole("listitem").map((li) => li.textContent)).toContain("Most steps per run"));

  await user.click(within(step).getByRole("button", { name: "Publish" }));
  await waitFor(() => expect(agent.current_version).toBe(2));
  expect(fake.requestsTo(`/v1/agents/${agent.id}/publish`, "POST")).toHaveLength(1);
});
