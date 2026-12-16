// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A publish under a draft conversation keeps it** (oaf-ui#141, real-login pass A1), over `FakeApi`: a
 * publish approved elsewhere lands while the person talks to the draft; the conversation stays in
 * view, a line says which version is live, and its button is the way to that version.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, fillIn } from "./agentPageTest";

beforeEach(() => window.localStorage.clear());
const FAST = { pollMs: 5, lockRenewMs: 40, lockPollMs: 25, ...AUTOSAVE };
const target = () => screen.getByRole("radiogroup", { name: "Send messages to" });

test("the agent published during a draft conversation keeps the conversation and says what went live", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  const user = userEvent.setup();
  await user.click(screen.getByRole("tab", { name: "Chat" }));
  const form = screen.getByRole("form", { name: /draft$/ });
  await fillIn(user, within(form).getByLabelText("Your message"), "Sort this one.");
  await user.click(within(form).getByRole("button", { name: "Send" }));
  await screen.findByTestId("draft-turn");

  // The publish lands behind the screen; the page's poll reads it.
  fake.publishDraft(draft.id);
  await screen.findByRole("radiogroup", { name: "Send messages to" }, { timeout: 5000 });
  expect(within(target()).getByRole("radio", { name: "Draft" })).toBeChecked();
  expect(screen.getByTestId("draft-turn")).toBeVisible();
  expect(screen.getByTestId("draft-turn")).toHaveTextContent("Sort this one.");
  const line = screen.getByTestId("published-under");
  expect(line).toHaveTextContent("Published v1 is live now. This conversation stays with the draft.");
  expect(line.closest("[role=status]")).not.toBeNull();
  // The implicit choice was not written as the person's preference.
  expect(window.localStorage.getItem(`oaf.chatTarget.${draft.id}`)).toBeNull();

  await user.click(within(line).getByRole("button", { name: "Talk to Published v1" }));
  expect(within(target()).getByRole("radio", { name: "Published v1" })).toBeChecked();
  expect(screen.queryByTestId("published-under")).toBeNull();
  // The draft conversation is still there to come back to.
  await user.click(within(target()).getByRole("radio", { name: "Draft" }));
  expect(screen.getByTestId("draft-turn")).toHaveTextContent("Sort this one.");
});

test("a draft with no conversation goes to the published version once it is live, as before", async () => {
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...FAST} />);
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  fake.publishDraft(draft.id);
  await screen.findByRole("radiogroup", { name: "Send messages to" }, { timeout: 5000 });
  await waitFor(() => expect(within(target()).getByRole("radio", { name: "Published v1" })).toBeChecked());
  expect(screen.queryByTestId("published-under")).toBeNull();
});
