// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent page's Run button (OpenAgenticFramework#593): a published agent with no declared input
 * offers a free-text Message, sent as `input.message`, and says so when it will run with none; a declared input is a form that refuses to start
 * until its required fields are filled; a role without `agent.run` sees no button; and the service's
 * refusal of an input is shown by its message key.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FAKE_RUN_ANSWER, FakeApi } from "../../api/fake";
import { createQueryClient } from "../../api/react";
import { provideQueryClient, renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

/** The Run button, once the version it runs has loaded (it waits for the version's declaration). */
async function runButton() {
  const button = await screen.findByRole("button", { name: "Run" });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}
const FEED = {
  type: "object",
  properties: { topic: { type: "string", title: "Topic" }, count: { type: "integer", title: "How many" } },
  required: ["topic"],
};

test("an_agent_with_no_declared_input_offers_a_message_and_sends_it_as_the_runs_input", async () => {
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  const agent = fake.publishAgent({ name: "Website to CSV" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await runButton());
  const dialog = await screen.findByRole("dialog", { name: "Run Website to CSV" });
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
  await user.type(within(dialog).getByLabelText("Message"), "https://news.ycombinator.com");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  // The dialog stays on the run: its live status, then its answer, where the question was asked.
  const live = await within(dialog).findByTestId("live-run");
  await waitFor(() => expect(live.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("succeeded"), { timeout: 8000 });
  expect(within(live).getByText("Done")).toBeVisible();
  expect(within(live).getByTestId("run-answer")).toHaveTextContent(FAKE_RUN_ANSWER);
  const [start] = fake.requestsTo("/v1/runs", "POST");
  expect(start.body).toEqual({
    definition: { kind: "agent", id: agent.id, version: 1 },
    input: { message: "https://news.ycombinator.com" },
    test: false,
  });
  expect(start.headers.get("idempotency-key")).toBeTruthy();
  const link = within(live).getByRole("link", { name: "Open the run" });
  expect(link.getAttribute("href")).toMatch(/^\/runs\/run_/);
  // Closed, the run stays in view on the profile.
  // The footer's Close (the dialog's own × is named the same).
  await user.click(within(dialog).getAllByRole("button", { name: "Close" }).at(-1)!);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(within(await screen.findByTestId("run-started")).getByRole("link", { name: "Open the run" })).toHaveAttribute("href", link.getAttribute("href"));
}, 15_000);

test("while_the_start_is_out_the_dialog_says_starting_and_announces_it", async () => {
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  const agent = fake.publishAgent({ name: "Slow starter" });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", "/v1/runs", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await runButton());
  const dialog = await screen.findByRole("dialog", { name: "Run Slow starter" });
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  // At once, before the service has answered: a busy button, the starting card, and an announcement.
  expect(await within(dialog).findByRole("button", { name: "Starting…" })).toBeDisabled();
  const starting = within(dialog).getByTestId("run-starting");
  expect(starting).toHaveTextContent("Starting…");
  await waitFor(() => expect(within(starting).getByTestId("run-announce")).toHaveTextContent("Run started"));
  release();
  // The id came back: the starting card gives way to the run itself.
  const live = await within(dialog).findByTestId("live-run");
  expect(within(dialog).queryByTestId("run-starting")).toBeNull();
  await waitFor(() => expect(live.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("succeeded"));
  // Read from the event stream, not by polling the list every second.
  expect(fake.requestsTo(`${live.getAttribute("data-run-id") ? `/v1/runs/${live.getAttribute("data-run-id")}/events/stream` : ""}`).length).toBeGreaterThanOrEqual(1);
});

test("an_empty_message_says_the_agent_runs_with_no_input_and_sends_none", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Digest bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await runButton());
  const dialog = await screen.findByRole("dialog", { name: "Run Digest bot" });
  const field = within(dialog).getByLabelText("Message");
  expect(field).toHaveAccessibleDescription("Empty, the agent runs with no input.");
  await user.type(field, "x");
  expect(field).not.toHaveAccessibleDescription("Empty, the agent runs with no input.");
  await user.clear(field);
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  expect(await within(dialog).findByTestId("live-run")).toBeVisible();
  const [start] = fake.requestsTo("/v1/runs", "POST");
  expect(start.body).toEqual({ definition: { kind: "agent", id: agent.id, version: 1 }, test: false });
});

test("a_declared_input_is_a_form_that_refuses_to_start_until_its_required_fields_are_filled", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Feed reader", inputSchema: FEED });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await runButton());
  const dialog = await screen.findByRole("dialog", { name: "Run Feed reader" });

  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  expect(await within(dialog).findByText("Fill this in to start.")).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);

  await user.type(within(dialog).getByLabelText("Topic (required)"), "Licensing");
  await user.type(within(dialog).getByLabelText("How many"), "4");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  expect(await within(dialog).findByTestId("live-run")).toBeVisible();
  const [start] = fake.requestsTo("/v1/runs", "POST");
  expect(start.body).toMatchObject({ definition: { kind: "agent", id: agent.id, version: 1 }, input: { topic: "Licensing", count: 4 } });
});

test("the_services_refusal_of_an_input_is_shown_in_the_form_by_its_message_key", async () => {
  const fake = new FakeApi();
  // The schema lets `message` be a number, which the form sends; the service refuses it, because
  // `message` is a string whatever the schema says (M06 #593 point 3). That refusal is what shows.
  const lax = { type: "object", properties: { message: { type: "integer", title: "Message" } }, required: ["message"] };
  const agent = fake.publishAgent({ name: "Strict", inputSchema: lax });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const user = userEvent.setup();
  await user.click(await runButton());
  const dialog = await screen.findByRole("dialog");
  await user.type(within(dialog).getByLabelText("Message (required)"), "3");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  expect(await within(dialog).findByRole("alert")).toBeVisible();
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
  expect(screen.queryByTestId("run-started")).toBeNull();
});

test("a_role_without_run_permission_sees_no_run_button_and_an_operator_does", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Digest bot" });
  fake.me.role = "viewer";
  const first = await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { name: "Digest bot" });
  expect(screen.queryByRole("button", { name: "Run" })).toBeNull();
  first.unmount();
  fake.me.role = "operator";
  // A fresh cache, as a new sign-in would have: the role's actions are read once per client.
  provideQueryClient(fake, createQueryClient());
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  expect(await screen.findByRole("button", { name: "Run" })).toBeVisible();
});

test("a_draft_agent_has_no_run_button", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Draft bot");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await screen.findByRole("heading", { name: "Draft bot" });
  expect(screen.queryByRole("button", { name: "Run" })).toBeNull();
});
