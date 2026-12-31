// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A run's live card lists what the run produced once it has ended (oaf-ui#174): the first files with their name,
 * size and Download, why one was not saved, and the way to the rest on the run page. The same card is the Run tab's,
 * the agent Chat's and Run agent's.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { LiveRunCard } from "./LiveRun";
import { CARD_FILES } from "./RunArtifacts";

afterEach(() => vi.restoreAllMocks());
vi.setConfig({ testTimeout: 20_000 });

const ended = (card: HTMLElement) => waitFor(() => expect(card).toHaveAttribute("data-look", "done"), { timeout: 8000 });

test("a_run_that_ended_lists_its_file_under_the_answer_with_name_size_and_download", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Report bot" });
  const runId = fake.plantRun({ ended: true });
  const file = fake.plantRunFile(runId, { name: "tickets.csv", size: 18_400 });
  const followed: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    followed.push(this.href);
  });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await ended(card);
  const files = await within(card).findByRole("region", { name: "Files" });
  expect(within(files).getByRole("heading", { level: 3, name: "Files" })).toBeVisible();
  expect(within(files).getByText("tickets.csv")).toBeVisible();
  expect(within(files).getByText("18.4 kB")).toBeVisible();
  // Under the answer, before the card's own actions and status line.
  expect(within(card).getByTestId("run-answer").compareDocumentPosition(files) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(files).queryByTestId("run-card-files-all")).toBeNull();
  await user.click(within(files).getByRole("button", { name: "Download tickets.csv" }));
  await waitFor(() => expect(followed).toHaveLength(1));
  expect(fake.requestsTo(`/v1/files/${file}/download-link`, "POST")).toHaveLength(1);
});

test("a_run_with_more_files_than_the_card_lists_points_to_all_of_them_on_the_run_page_and_leaves_deleted_ones_out", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Report bot" });
  const runId = fake.plantRun({ ended: true });
  fake.plantRunFile(runId, { name: "gone.txt", state: "tombstoned" });
  for (const name of ["a.csv", "b.csv", "c.csv", "d.csv", "e.csv"]) fake.plantRunFile(runId, { name });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await ended(card);
  const files = await within(card).findByRole("region", { name: "Files" });
  expect(within(files).getAllByRole("listitem")).toHaveLength(CARD_FILES);
  expect(within(files).queryByText("gone.txt")).toBeNull();
  const all = within(files).getByRole("link", { name: "See all 5 files on the run page" });
  expect(all).toHaveAttribute("href", `/runs/${runId}`);
  // A link on its own line is a control (TOKENS.md "Sizes"): it carries the 44 px target.
  expect(all).toHaveClass("hit-target");
  // Stacked rows are drawn 44 tall, so their Download targets meet and never overlap.
  for (const row of within(files).getAllByRole("listitem")) expect(row).toHaveClass("min-h-target");
  // The section names the list; the list is not named a second time.
  expect(within(files).getByRole("list")).not.toHaveAttribute("aria-labelledby");
  expect(within(files).getByRole("list")).toHaveAccessibleName("");
});

test("a_file_a_failed_run_did_not_save_says_so_instead_of_offering_a_download", async () => {
  const fake = new FakeApi();
  fake.liveRunStreams = "full";
  fake.publishAgent({ name: "Report bot" });
  const runId = fake.plantRun({ outcome: "failed" });
  fake.plantRunFile(runId, { name: "partial.csv", state: "pending" });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(card).toHaveAttribute("data-look", "failed"), { timeout: 8000 });
  const files = await within(card).findByRole("region", { name: "Files" });
  expect(within(files).getByText("Not saved (the run failed)")).toBeVisible();
  expect(within(files).queryByRole("button", { name: /^Download/ })).toBeNull();
});

test("a_run_that_has_not_ended_shows_no_files_and_does_not_read_them", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Report bot" });
  const { runId } = fake.plantWaitingRun({ agentId: agent.id });
  fake.plantRunFile(runId, { name: "draft.csv" });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await waitFor(() => expect(card.querySelector("[data-run-status]")?.getAttribute("data-run-status")).toBe("waiting"));
  expect(within(card).queryByRole("region", { name: "Files" })).toBeNull();
  expect(fake.requestsTo("/v1/files", "GET")).toHaveLength(0);
});

test("a_run_that_ended_with_no_files_shows_no_files_section", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Report bot" });
  const runId = fake.plantRun({ ended: true });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const card = await screen.findByTestId("live-run");
  await ended(card);
  await waitFor(() => expect(fake.requestsTo("/v1/files", "GET").length).toBeGreaterThan(0));
  expect(within(card).queryByTestId("run-card-files")).toBeNull();
});
