// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The assistant gate against a cached package list (oaf-ui#9). The Extensions screen reads the same
 * list under the same cache key, so a visit there can leave an answer the server no longer gives.
 * Each test warms the cache from the Extensions screen, changes what the server holds, and reads the
 * gate while its fresh read is still in flight: nothing may be decided, or started, from the old answer.
 */
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { FAKE_ONBOARDING_QUESTIONS, FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { queryClientOf, renderSignedIn } from "../harness";
import Home from "../home/Home";
import Connections from "../m05/Connections";
import { CONVERSATION_WAIT } from "./AssistantStopped";
import { forgetUnstored } from "./assistant";

afterEach(async () => {
  await act(async () => {
    await i18n.changeLanguage("en");
  });
  window.history.replaceState(null, "", "/");
  CONVERSATION_WAIT.pollMs = 2000;
  forgetUnstored();
  sessionStorage.clear();
});

const NOT_HERE = "The assistant isn't part of this version";

/** A ready assistant whose package list the Extensions screen has already read and cached. */
async function warmedFake(installed: boolean): Promise<FakeApi> {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  if (!installed) fake.connections.packages.length = 0;
  await renderSignedIn(fake, () => <Connections path="/connections/extensions" />);
  if (installed) expect(await screen.findByText("oaf/assistant")).toBeVisible();
  else expect(await screen.findByText("No extensions installed")).toBeVisible();
  cleanup(); // the cache outlives the screen, as it does when a person moves on
  return fake;
}

/** Holds the next read of the package list until `release()`, then answers it as the server would. */
function holdPackagesRead(fake: FakeApi): () => void {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("GET", "/v1/extension-packages", async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  return release;
}

test("a stale cached empty list does not render AssistantNotInstalled while the fresh read is in flight (oaf-ui#9)", async () => {
  const fake = await warmedFake(false);
  // The package arrives after the cache was filled: the server now has what the cache says is missing.
  const kept = new FakeApi().connections.packages[0];
  fake.connections.packages.push(kept);
  const release = holdPackagesRead(fake);

  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("Starting the conversation…")).toBeVisible();
  expect(screen.queryByText(NOT_HERE)).toBeNull();

  await act(async () => release());
  expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
  expect(screen.queryByText(NOT_HERE)).toBeNull();
});

test("a stale cached installed list does not post a conversation while the fresh read is in flight (oaf-ui#9)", async () => {
  const fake = await warmedFake(true);
  // The package was removed after the cache was filled: the server no longer has it.
  fake.connections.packages.length = 0;
  const release = holdPackagesRead(fake);

  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText("Starting the conversation…")).toBeVisible();
  // Held for a beat so a conversation started from the old answer would have been posted by now.
  await new Promise((r) => setTimeout(r, 200));
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(0);
  expect(screen.queryByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeNull();

  await act(async () => release());
  expect(await screen.findByText(NOT_HERE)).toBeVisible();
  expect(fake.requestsTo("/v1/assistant/conversations", "POST")).toHaveLength(0);
});

test("a cached list the server still agrees with is read again and then decides (oaf-ui#9)", async () => {
  const fake = await warmedFake(true);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
  expect(fake.requestsTo("/v1/extension-packages", "GET").length).toBeGreaterThanOrEqual(2);
  expect(screen.queryByText(NOT_HERE)).toBeNull();
});

test("a later refetch does not take the wizard away once the gate has decided (oaf-ui#9)", async () => {
  const fake = await warmedFake(true);
  await renderSignedIn(fake, () => <Home />);
  expect(await screen.findByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
  const release = holdPackagesRead(fake);
  void queryClientOf(fake).invalidateQueries({ queryKey: ["m05", "extension-packages"] });
  await waitFor(() => expect(fake.requestsTo("/v1/extension-packages", "GET").length).toBeGreaterThanOrEqual(3));
  expect(screen.getByText(FAKE_ONBOARDING_QUESTIONS[0])).toBeVisible();
  expect(screen.queryByText("Starting the conversation…")).toBeNull();
  await act(async () => release());
});
