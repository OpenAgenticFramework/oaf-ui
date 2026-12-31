// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **"Published as version N." after a publish on the agent page** (oaf-ui#364): the head says the version the publish
 * made, as the workflow's tests panel does, in one polite live region that is in the page before the publish, so it
 * is announced once. The focus stays on the heading (#366). It stays until the next action (Edit, Run, a change),
 * then the head's usual line comes back.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { queryClientOf, renderFully, renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const CALM = { pollMs: 5, ...AUTOSAVE };

const notice = () => screen.getByTestId("published-notice");

/** A published agent with a saved next version, on its page, published again through the step. */
async function publishNextVersion(name = "Triage bot", confirm = "Publish") {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name });
  agent.prompt = "Sort tickets by urgency.";
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await renderFully(fake);
  const user = userEvent.setup();
  const before = await waitFor(() => notice());
  await user.click(await screen.findByRole("button", { name: confirm }));
  const step = await screen.findByRole("dialog");
  await user.click(within(step).getByRole("button", { name: confirm }));
  await waitFor(() => expect(agent.current_version).toBe(2));
  return { fake, agent, user, before };
}

test("after a publish the head says the version it made, once, in the live region that was already there, and the focus stays on the heading", async () => {
  const { before } = await publishNextVersion();

  // The same polite region the page had before the publish, empty until now: the version is announced as it arrives.
  expect(before).toHaveAttribute("role", "status");
  await waitFor(() => expect(notice()).toHaveTextContent(/^Published as version 2\.$/));
  expect(notice()).toBe(before);
  // Said once: no other live region carries it.
  expect(screen.getAllByRole("status").filter((region) => region.textContent?.includes("Published as version 2."))).toHaveLength(1);
  // It stands in for the head's usual line; the focus is where the publish left it (#366), not on the notice.
  expect(screen.queryByTestId("run-line")).toBeNull();
  await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: "Triage bot" })).toHaveFocus());
});

test("before any publish the region is empty, so nothing is said on opening the page", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await renderFully(fake);
  await screen.findByTestId("run-line");
  expect(notice()).toBeEmptyDOMElement();
});

test("the notice stays until the next action: Edit takes it away", async () => {
  const { user } = await publishNextVersion();
  await waitFor(() => expect(notice()).toHaveTextContent("Published as version 2."));

  await user.click(screen.getByRole("button", { name: "Edit Triage bot" }));
  await waitFor(() => expect(notice()).toBeEmptyDOMElement());
});

test("Run is a next action too: the notice goes and the head's line comes back", async () => {
  const { user } = await publishNextVersion();
  await waitFor(() => expect(notice()).toHaveTextContent("Published as version 2."));

  await user.click(await screen.findByRole("button", { name: "Run Triage bot" }));
  await waitFor(() => expect(notice()).toBeEmptyDOMElement());
  expect(await screen.findByTestId("run-line")).toHaveTextContent("Runs Published v2");
});

test("a change saved after the publish takes the notice away", async () => {
  const { fake, agent } = await publishNextVersion();
  await waitFor(() => expect(notice()).toHaveTextContent("Published as version 2."));

  // Somebody (the assistant, a teammate) saves a change to the next version; the page reads it.
  agent.prompt = "Sort tickets by urgency, then by customer.";
  agent.revision += 1;
  await queryClientOf(fake).invalidateQueries();
  await waitFor(() => expect(notice()).toBeEmptyDOMElement());
});

test("in Spanish it reads as the workflow's notice does", async () => {
  await i18n.changeLanguage("es");
  try {
    await publishNextVersion("Triage bot", "Publicar");
    await waitFor(() => expect(notice()).toHaveTextContent(/^Publicado como versión 2\.$/));
  } finally {
    await i18n.changeLanguage("en");
  }
});
