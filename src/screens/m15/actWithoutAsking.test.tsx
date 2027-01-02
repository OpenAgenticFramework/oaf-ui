// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Acting without asking (M15 section 3, OpenAgenticFramework#572): the banner Home and both builders
 * show while the setting is on, and the admin-only toggle on Workspace settings.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { expectSharedSwitchRow } from "../../testing/switchRow";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import Home from "../home/Home";
import Settings from "../settings/Settings";
import AgentBuilder from "./AgentBuilder";
import WorkflowBuilder from "./WorkflowBuilder";
import { ActWithoutAskingBanner } from "./actWithoutAsking";

function fakeWith(on: boolean, role: FakeApi["me"]["role"] = "owner"): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  fake.members.push({ user_id: "usr_admin", membership_id: "mem_9", name: "Bea Admin", email: "bea@example.test", role: "admin", language: "en" });
  if (on) fake.assistantSettings = { act_without_asking: true, changed_by: "usr_admin", changed_at: "2026-11-27T09:00:00.000Z" };
  return fake;
}

test("the banner is not shown while the setting is off", async () => {
  const fake = fakeWith(false);
  const off = await renderSignedIn(fake, () => <ActWithoutAskingBanner />);
  // The read must have answered, or "not shown" would only mean "not loaded yet".
  await waitFor(() => expect(fake.requestsTo("/v1/assistant/settings", "GET").length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.queryByTestId("yolo-banner")).toBeNull());
  // Positive control: the same render with the setting on does show it. The first render goes first: left
  // mounted, it shares the cache and shows the banner too, and the control would find two.
  off.unmount();
  fake.assistantSettings = { act_without_asking: true, changed_by: "usr_admin", changed_at: "2026-11-27T09:00:00.000Z" };
  await renderSignedIn(fake, () => <ActWithoutAskingBanner />);
  expect(await screen.findByTestId("yolo-banner")).toBeVisible();
});

test("an admin sees the banner, who turned it on, and Turn off", async () => {
  const fake = fakeWith(true, "admin");
  await renderSignedIn(fake, () => <ActWithoutAskingBanner />);
  const banner = await screen.findByTestId("yolo-banner");
  await waitFor(() => expect(banner).toHaveTextContent("The assistant is acting without asking (turned on by Bea Admin)."));
  expect(screen.getByTestId("yolo-turn-off")).toHaveTextContent("Turn off");
  expect(screen.queryByText("Ask an admin to turn it off.")).toBeNull();
});

test("a member who is not an admin sees the banner without a button, and is told to ask an admin", async () => {
  const fake = fakeWith(true, "builder");
  await renderSignedIn(fake, () => <ActWithoutAskingBanner />);
  expect(await screen.findByTestId("yolo-banner")).toHaveTextContent("The assistant is acting without asking");
  expect(screen.getByText("Ask an admin to turn it off.")).toBeVisible();
  expect(screen.queryByTestId("yolo-turn-off")).toBeNull();
});

test("Turn off sends false and the banner goes away", async () => {
  const fake = fakeWith(true, "owner");
  await renderSignedIn(fake, () => <ActWithoutAskingBanner />);
  const user = userEvent.setup();
  await user.click(await screen.findByTestId("yolo-turn-off"));

  await waitFor(() => expect(screen.queryByTestId("yolo-banner")).toBeNull());
  expect(fake.requestsTo("/v1/assistant/settings", "PUT").map((r) => r.body)).toEqual([{ act_without_asking: false }]);
  expect(fake.assistantSettings.act_without_asking).toBe(false);
});

test("Home and both builders show the banner while it is on", async () => {
  const fake = fakeWith(true);
  fake.makeAssistantReady();
  const home = await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByTestId("yolo-banner")).toBeVisible();
  home.unmount();

  // The agent builder's banner is in its Assistant tab, so it needs a conversation (redesign C4b).
  const building = fake.plantConversation({ mode: "build_agent" });
  const agent = await renderSignedIn(fake, () => <AgentBuilder conversationId={building.id} />);
  expect(await screen.findByTestId("yolo-banner")).toBeVisible();
  agent.unmount();

  // So is the workflow builder's (oaf-ui#120: the same panel).
  const workflow = fake.plantConversation({ mode: "build_workflow" });
  await renderSignedIn(fake, () => <WorkflowBuilder conversationId={workflow.id} />);
  expect(await screen.findByTestId("yolo-banner")).toBeVisible();
});

test("the toggle is not offered to a role that may not change the setting", async () => {
  const fake = fakeWith(false, "builder");
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);
  await screen.findByRole("heading", { name: "Workspace settings" });
  expect(screen.queryByTestId("yolo-toggle")).toBeNull();
  expect(screen.queryByText("Let the assistant act without asking")).toBeNull();
});

test("an admin's toggle is off by default, and switching it on asks first", async () => {
  const fake = fakeWith(false, "admin");
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);
  const user = userEvent.setup();
  const toggle = await screen.findByTestId("yolo-toggle");
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).not.toBeChecked();
  expect(screen.getByText(/creates, edits, tests and publishes agents and workflows without asking/)).toBeVisible();

  // Cancelling the confirmation changes nothing.
  await user.click(toggle);
  expect(await screen.findByRole("dialog")).toHaveTextContent("Let the assistant act without asking?");
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(fake.requestsTo("/v1/assistant/settings", "PUT")).toHaveLength(0);
  expect(toggle).not.toBeChecked();

  await user.click(toggle);
  await user.click(await screen.findByRole("button", { name: "Turn on" }));
  await waitFor(() => expect(screen.getByTestId("yolo-toggle")).toBeChecked());
  expect(fake.requestsTo("/v1/assistant/settings", "PUT").map((r) => r.body)).toEqual([{ act_without_asking: true }]);
  expect(fake.assistantSettings).toMatchObject({ act_without_asking: true, changed_by: "usr_1" });

  // Switching it off needs no confirmation.
  await user.click(screen.getByTestId("yolo-toggle"));
  await waitFor(() => expect(screen.getByTestId("yolo-toggle")).not.toBeChecked());
  expect(fake.requestsTo("/v1/assistant/settings", "PUT").map((r) => r.body)).toEqual([{ act_without_asking: true }, { act_without_asking: false }]);
});

test("a read that started before Turn off and answers after it does not bring the old value back", async () => {
  const fake = fakeWith(true, "owner");
  await renderSignedIn(fake, () => <ActWithoutAskingBanner />);
  await screen.findByTestId("yolo-turn-off");

  // The next read (a second screen mounting) is held, and answers with what the server held when
  // it was asked: the setting on.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  fake.on("GET", "/v1/assistant/settings", async () => {
    const asked = { ...fake.assistantSettings };
    await gate;
    return new Response(JSON.stringify(asked), { status: 200, headers: { "content-type": "application/json" } });
  });
  await renderSignedIn(fake, () => <ActWithoutAskingBanner />);
  await waitFor(() => expect(fake.requestsTo("/v1/assistant/settings", "GET").length).toBeGreaterThanOrEqual(2));

  const user = userEvent.setup();
  await user.click(screen.getAllByTestId("yolo-turn-off")[0]);
  await waitFor(() => expect(screen.queryByTestId("yolo-banner")).toBeNull());
  expect(fake.assistantSettings.act_without_asking).toBe(false);

  // The stale answer lands now; the PUT's value must stay.
  release();
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(screen.queryByTestId("yolo-banner")).toBeNull();
});

test("an on from the toggle and an off from the banner, overlapping, run in order and end on the server's value", async () => {
  const fake = fakeWith(false, "admin");
  // The first PUT reaches the server at once, but its answer is held.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  fake.on("PUT", "/v1/assistant/settings", async (req) => {
    const answer = await fake.answerUnheld(req);
    await gate;
    return answer;
  });
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);
  const user = userEvent.setup();
  const toggle = await screen.findByTestId("yolo-toggle");
  await waitFor(() => expect(toggle).toBeEnabled());
  await user.click(toggle);
  await user.click(await screen.findByRole("button", { name: "Turn on" }));
  await waitFor(() => expect(fake.assistantSettings.act_without_asking).toBe(true));

  // Another screen mounts, reads the server (on) and offers Turn off while the on is still out.
  await renderSignedIn(fake, () => <ActWithoutAskingBanner />);
  // The confirmation is still open (its on has not answered), so the click skips its pointer guard.
  await userEvent.setup({ pointerEventsCheck: 0 }).click(await screen.findByTestId("yolo-turn-off"));
  // The off waits for the on to settle: one PUT so far.
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(fake.requestsTo("/v1/assistant/settings", "PUT")).toHaveLength(1);

  release();
  await waitFor(() => expect(fake.requestsTo("/v1/assistant/settings", "PUT").map((r) => r.body)).toEqual([{ act_without_asking: true }, { act_without_asking: false }]));
  await waitFor(() => expect(screen.queryByTestId("yolo-banner")).toBeNull());
  expect(fake.assistantSettings.act_without_asking).toBe(false);
  await waitFor(() => expect(screen.getByTestId("yolo-toggle")).not.toBeChecked());
});

// ---- It switches itself off after 24 hours (amended 2026-12-02, OpenAgenticFramework#572) -------

const ENDS = "2026-11-28T09:00:00.000Z";
const endsIn = (language: string) => new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ENDS));

test("the banner says until when, from the server's ends_at, in English and Spanish", async () => {
  const fake = fakeWith(true, "admin");
  fake.assistantSettings = { ...fake.assistantSettings, ends_at: ENDS };
  await renderSignedIn(fake, () => <ActWithoutAskingBanner />);
  const banner = await screen.findByTestId("yolo-banner");
  await waitFor(() => expect(banner).toHaveTextContent(`The assistant is acting without asking until ${endsIn("en")} (turned on by Bea Admin).`));
  try {
    await i18n.changeLanguage("es");
    await waitFor(() => expect(banner).toHaveTextContent(`El asistente está actuando sin preguntar hasta ${endsIn("es")} (activado por Bea Admin).`));
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("the settings say it switches itself off after 24 hours, in English and Spanish", async () => {
  const fake = fakeWith(false, "admin");
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);
  expect(await screen.findByText("It switches itself off 24 hours after it is turned on.")).toBeVisible();
  try {
    await i18n.changeLanguage("es");
    expect(await screen.findByText("Se desactiva sola 24 horas después de activarla.")).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("the fake ends it 24 hours after it was turned on, as the service does", async () => {
  const fake = fakeWith(false, "admin");
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);
  const user = userEvent.setup();
  await user.click(await screen.findByTestId("yolo-toggle"));
  await user.click(screen.getByRole("button", { name: "Turn on" }));
  await waitFor(() => expect(fake.assistantSettings.act_without_asking).toBe(true));
  const on = fake.assistantSettings;
  expect(Date.parse(on.ends_at!) - Date.parse(on.changed_at!)).toBe(24 * 60 * 60 * 1000);
  fake.advanceClock(24 * 60 * 60 * 1000 - 60_000);
  expect((fake.readAssistantSettings()).act_without_asking).toBe(true);
  fake.advanceClock(60_000);
  const off = fake.readAssistantSettings();
  expect([off.act_without_asking, off.ends_at]).toEqual([false, null]);
});

test("the workspace toggle is the shared switch row, with no On or Off words beside it (oaf-ui#466)", async () => {
  const fake = fakeWith(false, "admin");
  await renderSignedIn(fake, () => <Settings path="/settings/security" />);
  const toggle = await screen.findByTestId("yolo-toggle");
  await waitFor(() => expect(toggle).toBeEnabled());
  expectSharedSwitchRow(toggle, "Let the assistant act without asking");
  expect(screen.queryByText("(Off)")).toBeNull();
});
