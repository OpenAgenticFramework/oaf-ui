// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Explain on a failed run** (oaf-ui#102; proposal v1 decision 20), over `FakeApi`: it opens beside the
 * run, never as a modal, with the run still on the page; Esc and × close it with focus back on Explain,
 * and opening it again shows the same conversation rather than asking again.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";

const POLL = 5;
const ANSWER = /It failed because the AI provider could not be reached/;

async function failedRun() {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.publishAgent({ name: "Trial agent" });
  fake.runOutcome = "failed";
  const runId = fake.plantRun({ ended: true });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveTextContent("Failed"));
  return fake;
}

const explain = () => screen.getByRole("button", { name: "Explain" });
const started = (fake: FakeApi) => fake.requestsTo("/v1/assistant/conversations", "POST");

test("Explain on a failed run opens beside the run, not in a dialog, and keeps its conversation", async () => {
  const fake = await failedRun();
  const user = userEvent.setup();
  expect(explain()).toHaveAttribute("aria-expanded", "false");
  // Explain is one of the failure banner's actions (oaf-ui#129).
  expect(within(screen.getByTestId("run-failure")).getByRole("button", { name: "Explain" })).toBe(explain());
  await user.click(explain());

  const panel = await screen.findByRole("region", { name: "Explanation" });
  await waitFor(() => expect(panel).toHaveTextContent(ANSWER));
  expect(screen.queryByRole("dialog")).toBeNull();
  // The page keeps its one h1 and the run's own sections beside the panel.
  expect(within(panel).getByRole("heading", { level: 2, name: "Why did this run fail?" })).toBeInTheDocument();
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("list", { name: "Steps" })).toBeVisible();
  expect(explain()).toHaveAttribute("aria-expanded", "true");
  expect(explain()).toHaveAttribute("aria-controls", panel.id);
  expect(started(fake)).toHaveLength(1);
  expect(started(fake)[0].body).toMatchObject({ mode: "explain" });

  // Esc from inside closes it; focus goes back to Explain.
  within(panel).getByRole("tab", { name: "Assistant" }).focus();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("region", { name: "Explanation" })).toBeNull());
  expect(explain()).toHaveFocus();

  // Opening it again: the same conversation, nothing asked twice.
  await user.click(explain());
  const again = await screen.findByRole("region", { name: "Explanation" });
  await waitFor(() => expect(again).toHaveTextContent(ANSWER));
  expect(started(fake)).toHaveLength(1);

  await user.click(within(again).getByRole("button", { name: "Close the explanation" }));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Explanation" })).toBeNull());
  expect(explain()).toHaveFocus();
});
