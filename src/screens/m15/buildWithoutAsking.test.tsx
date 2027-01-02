// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The per-build switch (M15 section 3 *A first build, and building without asking*,
 * OpenAgenticFramework#591): shown in a build conversation to its own user with a builder role,
 * and (OpenAgenticFramework#634) in a change conversation as "Change and publish without asking" to
 * one who may also publish; it sends the conversation's switch and shows the server's answer.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import { expectSharedSwitchRow } from "../../testing/switchRow";
import AgentBuilder from "./AgentBuilder";
import WorkflowBuilder from "./WorkflowBuilder";
import { forgetUnstored } from "./assistant";
import { BuildWithoutAskingSwitch } from "./buildWithoutAsking";

// Send leaves its message for the chat until the turn is stored; conversation ids repeat across fakes.
afterEach(() => forgetUnstored());

function fakeAs(role: FakeApi["me"]["role"]): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  return fake;
}

const settingsPath = (id: string) => `/v1/assistant/conversations/${id}/settings`;

test("a builder turns it on and off in a build conversation, and the server's answer shows", async () => {
  const fake = fakeAs("builder");
  const conversation = fake.plantConversation({ mode: "build_agent" });
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} />);
  const toggle = await screen.findByTestId("build-switch");
  expect(toggle).not.toBeChecked();
  expect(screen.getByText("Build and publish without asking")).toBeVisible();
  const user = userEvent.setup();
  await user.click(toggle);
  await waitFor(() => expect(screen.getByTestId("build-switch")).toBeChecked());
  await user.click(screen.getByTestId("build-switch"));
  await waitFor(() => expect(screen.getByTestId("build-switch")).not.toBeChecked());
  expect(fake.requestsTo(settingsPath(conversation.id), "PUT").map((r) => r.body)).toEqual([
    { build_without_asking: true },
    { build_without_asking: false },
  ]);
  expect(fake.buildSwitchWrites.map((w) => w.build_without_asking)).toEqual([true, false]);
  // It never touches the workspace setting.
  expect(fake.requestsTo("/v1/assistant/settings", "PUT")).toEqual([]);
});

test("it shows in a workflow build too", async () => {
  const fake = fakeAs("builder");
  const conversation = fake.plantConversation({ mode: "build_workflow" });
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={conversation.id} />);
  expect(await screen.findByTestId("build-switch")).toBeVisible();
});

test("in a change conversation it is Change and publish without asking, off at the start (OpenAgenticFramework#634)", async () => {
  const fake = fakeAs("builder");
  const change = fake.plantConversation({ mode: "change_agent" });
  await renderSignedIn(fake, () => <AgentBuilder conversationId={change.id} />);
  const toggle = await screen.findByTestId("build-switch");
  expect(toggle).not.toBeChecked();
  expect(screen.getByText("Change and publish without asking")).toBeVisible();
  expect(screen.queryByText("Build and publish without asking")).toBeNull();
  const user = userEvent.setup();
  await user.click(toggle);
  await waitFor(() => expect(screen.getByTestId("build-switch")).toBeChecked());
  expect(fake.requestsTo(settingsPath(change.id), "PUT").map((r) => r.body)).toEqual([{ build_without_asking: true }]);
  expect(fake.requestsTo("/v1/assistant/settings", "PUT")).toEqual([]);
});

test("it shows in a workflow change too", async () => {
  const fake = fakeAs("builder");
  const change = fake.plantConversation({ mode: "change_workflow" });
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={change.id} />);
  expect(await screen.findByTestId("build-switch")).toBeVisible();
  expect(screen.getByText("Change and publish without asking")).toBeVisible();
});

test("in a change conversation the server's refusal to someone who may not publish the target is shown", async () => {
  const fake = fakeAs("builder");
  const change = fake.plantConversation({ mode: "change_agent" });
  fake.failNext("PUT", settingsPath(change.id), 403, "auth.forbidden");
  await renderSignedIn(fake, () => <AgentBuilder conversationId={change.id} />);
  const user = userEvent.setup();
  await user.click(await screen.findByTestId("build-switch"));
  expect(await screen.findByText("You do not have permission to do this.")).toBeVisible();
  await waitFor(() => expect(screen.getByTestId("build-switch")).not.toBeChecked());
  expect(fake.buildSwitchWrites).toEqual([]);
});

test("it is not shown in an explain conversation", async () => {
  const fake = fakeAs("builder");
  const explain = fake.plantConversation({ mode: "explain" });
  await renderSignedIn(fake, () => <AgentBuilder conversationId={explain.id} />);
  await rendered(fake, explain.id);
  expect(screen.queryByTestId("build-switch")).toBeNull();
});

test("a refusal is shown and the switch keeps the server's value", async () => {
  const fake = fakeAs("builder");
  const conversation = fake.plantConversation({ mode: "build_agent" });
  fake.failNext("PUT", settingsPath(conversation.id), 409, "assistant.conversation_closed");
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} />);
  const user = userEvent.setup();
  await user.click(await screen.findByTestId("build-switch"));
  expect(await screen.findByText("This conversation has ended. Start a new one.")).toBeVisible();
  await waitFor(() => expect(screen.getByTestId("build-switch")).not.toBeChecked());
  expect(fake.buildSwitchWrites).toEqual([]);
});

/** The builder has rendered the conversation: its screen shows the conversation's split view. */
async function rendered(fake: FakeApi, id: string): Promise<void> {
  await waitFor(() => expect(fake.requestsTo(`/v1/assistant/conversations/${id}`, "GET").length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
}

test("it is not shown to a role without the action, nor on somebody else's build", async () => {
  // A role that may build agents (`agent.edit` and `assistant.converse`) but holds no `assistant.build_settings`:
  // a role without the builder's own actions never reaches the screen (`AgentBuilder`'s route gate, oaf-ui#7).
  const operator = fakeAs("operator");
  operator.on(
    "GET",
    "/v1/roles",
    () => new Response(JSON.stringify([{ role: "operator", actions: ["provider.read", "assistant.read", "assistant.converse", "agent.read", "agent.edit"] }]), { status: 200, headers: { "content-type": "application/json" } }),
    Infinity,
  );
  const own = operator.plantConversation({ mode: "build_agent" });
  await renderSignedIn(operator, () => <AgentBuilder conversationId={own.id} />);
  await rendered(operator, own.id);
  expect(screen.queryByTestId("build-switch")).toBeNull();

  const admin = fakeAs("admin");
  const theirs = admin.plantConversation({ mode: "build_agent", userId: "usr_someone_else" });
  await renderSignedIn(admin, () => <AgentBuilder conversationId={theirs.id} />);
  await rendered(admin, theirs.id);
  expect(screen.queryByTestId("build-switch")).toBeNull();
  // Positive control: the same admin on their own build sees it.
  const mine = admin.plantConversation({ mode: "build_agent" });
  await renderSignedIn(admin, () => <AgentBuilder conversationId={mine.id} />);
  expect(await screen.findByTestId("build-switch")).toBeVisible();
});

// ---- OpenAgenticFramework#610: beside Send, once per screen ---------------------------------------

// Both start forms are retired: an agent starts in the New agent modal (redesign C4b), a workflow in New
// workflow (oaf-ui#121), whose own tests put the switch on before the first message.
test("in the builder it sits beside Send, once, and shows the conversation's state", async () => {
  const fake = fakeAs("builder");
  const conversation = fake.plantConversation({ mode: "build_workflow" });
  (conversation as typeof conversation & { build_without_asking: boolean }).build_without_asking = true;
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={conversation.id} />);
  const toggle = await screen.findByTestId("build-switch");
  expect(screen.getAllByTestId("build-switch")).toHaveLength(1);
  expect(toggle).toBeChecked();
  // Send and the switch share the box's row (Send sits in its reason wrapper while the box is empty).
  expect(screen.getByRole("button", { name: "Send" }).closest("[data-composer] > div:last-child")).toContainElement(toggle);
});

test("Send waits while the switch is being written, so the next turn runs under the new value", async () => {
  const fake = fakeAs("builder");
  const conversation = fake.plantConversation({ mode: "build_agent" });
  // Hold the switch's write until the test lets it go.
  let release: () => void = () => undefined;
  const held = new Promise<void>((r) => (release = r));
  const fetch = fake.fetch;
  Object.defineProperty(fake, "fetch", {
    value: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (method === "PUT" && url.endsWith(settingsPath(conversation.id))) await held;
      return fetch(input, init);
    },
  });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} />);
  await user.type(await screen.findByLabelText("Message the assistant"), "Make it more formal.");
  // Read afresh each time: the button with a reason sits in a wrapper (DS Button), so it is a new node.
  const send = () => screen.getByRole("button", { name: "Send" });
  // Held means aria-disabled with its reason shown (feedback states, 7a).
  await waitFor(() => expect(send()).not.toHaveAttribute("aria-disabled"));
  await user.click(screen.getByTestId("build-switch"));
  await waitFor(() => expect(send()).toHaveAttribute("aria-disabled", "true"));
  expect(screen.getByText("Wait until the current action finishes.")).toBeVisible();
  release();
  await waitFor(() => expect(screen.getByTestId("build-switch")).toBeChecked());
  await waitFor(() => expect(send()).not.toHaveAttribute("aria-disabled"));
});

// ---- OpenAgenticFramework#572: the switch while the workspace's Act without asking is on --------

const WORKSPACE_ON_EN = "Acting without asking is on for the workspace: the assistant publishes without asking you, whatever this switch says.";
const WORKSPACE_ON_ES = "Actuar sin preguntar está activado para el espacio de trabajo: el asistente publica sin preguntarte, diga lo que diga este interruptor.";

function workspaceOn(fake: FakeApi): void {
  fake.assistantSettings = { act_without_asking: true, changed_by: "usr_admin", changed_at: "2026-11-27T09:00:00.000Z" };
}

test("with the workspace setting on, the switch beside Send keeps its own value and says the workspace answers, in Spanish too", async () => {
  const fake = fakeAs("builder");
  workspaceOn(fake);
  const conversation = fake.plantConversation({ mode: "build_agent" });
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} />);
  const toggle = await screen.findByTestId("build-switch");
  expect(toggle).not.toBeChecked();
  expect(toggle).toBeEnabled();
  expect(await screen.findByTestId("build-switch-workspace-on")).toHaveTextContent(WORKSPACE_ON_EN);
  try {
    await i18n.changeLanguage("es");
    expect(await screen.findByText(WORKSPACE_ON_ES)).toBeInTheDocument();
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("in a change conversation the switch says it too", async () => {
  const fake = fakeAs("builder");
  workspaceOn(fake);
  const change = fake.plantConversation({ mode: "change_workflow" });
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={change.id} />);
  expect(await screen.findByTestId("build-switch-workspace-on")).toHaveTextContent(WORKSPACE_ON_EN);
});

test("with the workspace setting off, the switch says nothing about it", async () => {
  const fake = fakeAs("builder");
  const conversation = fake.plantConversation({ mode: "build_agent" });
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} />);
  await screen.findByTestId("build-switch");
  await waitFor(() => expect(fake.requestsTo("/v1/assistant/settings", "GET").length).toBeGreaterThan(0));
  expect(screen.queryByTestId("build-switch-workspace-on")).toBeNull();
  expect(screen.queryByText(WORKSPACE_ON_EN)).toBeNull();
});

test("the switch is the shared row on its own line under Send, with no on or off words (oaf-ui#466)", async () => {
  const fake = fakeAs("builder");
  const conversation = fake.plantConversation({ mode: "build_agent" });
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} />);
  const toggle = await screen.findByTestId("build-switch");
  expectSharedSwitchRow(toggle, "Build and publish without asking");
  // A row of its own: the full width of the composer's wrapping row, after Send.
  expect(toggle.closest(".oaf-switch-row")!.parentElement).toHaveClass("basis-full");
  expect(screen.queryByText("(off)")).toBeNull();
  await userEvent.setup().click(toggle);
  await waitFor(() => expect(screen.getByTestId("build-switch")).toBeChecked());
  expect(screen.queryByText("(on)")).toBeNull();
});

test("in a closed conversation the switch is unavailable, not busy (review 472 P2-1)", async () => {
  const fake = fakeAs("builder");
  // The switch as it stands once its conversation has closed (the builder drops its composer then; the switch itself
  // still answers for a closed conversation).
  const closed = { id: "cnv_closed", user_id: fake.me.user_id, mode: "build_agent", state: "closed", build_without_asking: true };
  await renderSignedIn(fake, () => <BuildWithoutAskingSwitch conversation={closed} />);
  const toggle = await screen.findByTestId("build-switch");
  expect(toggle).toBeDisabled();
  // Disabled for good: dimmed, with no progress cursor, which only a saving change shows.
  expect(toggle).not.toHaveAttribute("aria-busy");
});
