// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A conversation started before an upgrade that changed the agent box says so, and offers a new
 * conversation (OpenAgenticFramework#607). The engine ends its run with `engine.setting_unsupported`
 * ("the assistant's tool package was refused at box start: CodeMismatch"), which had no words in the
 * catalogue: the person read "Something went wrong" and a reference.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import AgentBuilder from "./AgentBuilder";
import { forgetUnstored } from "./assistant";

vi.setConfig({ testTimeout: 30_000 });
const REFUSED_AT_START = "the assistant's tool package was refused at box start: CodeMismatch";

afterEach(async () => {
  window.history.pushState(null, "", "/");
  forgetUnstored();
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

function upgradedFake() {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  const conversation = fake.plantConversation({ turns: [["user", "Build me an agent"]] });
  fake.assistantRunFails(conversation.id, "engine.setting_unsupported", REFUSED_AT_START);
  return { fake, conversation };
}

test("a conversation the new box cannot continue says it was started on an earlier version, and Try again opens a new one", async () => {
  const { fake, conversation } = upgradedFake();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  const stopped = await screen.findByTestId("assistant-stopped");
  const alert = await within(stopped).findByRole("alert");
  expect(alert).toHaveTextContent("This conversation was started on an earlier version of the platform, and the assistant can no longer continue it.");
  expect(within(stopped).queryByText(/Something went wrong/)).toBeNull();
  // The engine's own words are never shown.
  expect(within(stopped).queryByText(/CodeMismatch/)).toBeNull();

  await user.click(await within(stopped).findByRole("button", { name: "Try again" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/agents\/build\/asc_/));
  const next = decodeURIComponent(window.location.pathname.split("/").at(-1)!);
  expect(next).not.toBe(conversation.id);
  expect(fake.requestsTo(`/v1/assistant/conversations/${next}/messages`, "POST").map((r) => r.body)).toEqual([{ text: "Build me an agent" }]);
});

test("the same in Spanish", async () => {
  const { fake, conversation } = upgradedFake();
  await act(async () => {
    await i18n.changeLanguage("es");
  });
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  const stopped = await screen.findByTestId("assistant-stopped");
  expect(await within(stopped).findByRole("alert")).toHaveTextContent("Esta conversación se empezó en una versión anterior de la plataforma");
});

test("any other failure keeps its own words, and a builder still offers Try again (OpenAgenticFramework#53)", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  const conversation = fake.plantConversation({ turns: [["user", "Build me an agent"]] });
  fake.assistantRunFails(conversation.id, "engine.gave_up", "gave up");
  await renderSignedIn(fake, () => <AgentBuilder conversationId={conversation.id} pollMs={10} />);
  const stopped = await screen.findByTestId("assistant-stopped");
  expect(await within(stopped).findByRole("alert")).not.toHaveTextContent(/earlier version/);
  expect(await within(stopped).findByRole("button", { name: "Try again" })).toBeVisible();
});
