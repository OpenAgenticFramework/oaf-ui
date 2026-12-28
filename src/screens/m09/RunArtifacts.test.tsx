// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { ARTIFACTS_PAGE, sameOriginLink } from "./RunArtifacts";
import RunPage from "./RunPage";
import { openRunDetails } from "./runPage.testing";

const POLL = 5;

/** Every address the page sent the browser to through a link click, in order. */
function watchFollowed(): string[] {
  const followed: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    followed.push(this.href);
  });
  return followed;
}

afterEach(() => vi.restoreAllMocks());

test("a download link is followed only on the API's own origin, over http(s)", () => {
  const api = "https://api.example.com/base";
  expect(sameOriginLink("https://api.example.com/v1/files/f/content?link=l", api)).toBe("https://api.example.com/v1/files/f/content?link=l");
  expect(sameOriginLink("https://evil.example.com/v1/files/f/content", api)).toBeNull();
  expect(sameOriginLink("http://api.example.com/v1/files/f/content", api)).toBeNull();
  expect(sameOriginLink("javascript:alert(1)", api)).toBeNull();
  expect(sameOriginLink("/v1/files/f/content", api)).toBeNull();
  expect(sameOriginLink(42, api)).toBeNull();
});

test("download_artifact_from_run_view", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const file = fake.plantRunFile(runId, { name: "report.md", size: 2048 });
  const followed = watchFollowed();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const files = within(await openRunDetails()).getByRole("region", { name: "Files" });
  await within(files).findByText("report.md");
  // The link is asked for when the button is pressed, not before.
  expect(fake.requestsTo(`/v1/files/${file}/download-link`)).toHaveLength(0);
  expect(fake.requestsTo("/v1/files", "GET").at(-1)!.query.get("owner_kind")).toBe("run");
  expect(fake.requestsTo("/v1/files", "GET").at(-1)!.query.get("owner_id")).toBe(runId);

  await user.click(within(files).getByRole("button", { name: "Download report.md" }));
  await waitFor(() => expect(followed).toEqual([`${fake.baseUrl}/v1/files/${file}/content?link=lnk_${file}&secret=fake&sig=fake`]));
  expect(fake.requestsTo(`/v1/files/${file}/download-link`, "POST")).toHaveLength(1);
  // The link is not left in the page for anyone to copy later.
  expect(document.body.innerHTML).not.toContain("secret=fake");
});

test("a link pointing anywhere but the API is refused, with the file named", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const file = fake.plantRunFile(runId, { name: "report.md" });
  fake.downloadOrigin = "https://elsewhere.example.com";
  const followed = watchFollowed();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const files = within(await openRunDetails()).getByRole("region", { name: "Files" });
  await user.click(await within(files).findByRole("button", { name: "Download report.md" }));
  // Its own words: the same link comes back every time, so it never says Try again.
  const alert = await within(files).findByRole("alert");
  expect(alert).toHaveTextContent("points somewhere other than OAF, so it was not opened");
  expect(alert).not.toHaveTextContent(/Try again\./);
  await user.click(within(alert).getByRole("button", { name: "Show reference" }));
  expect(within(files).getByText(`Reference: ${file}`)).toBeVisible();
  expect(followed).toEqual([]);
});

test("a file not yet stored has no download, and a refused link shows its key", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.plantRunFile(runId, { name: "partial.bin", state: "pending" });
  const stored = fake.plantRunFile(runId, { name: "done.txt" });
  fake.failNext("POST", `/v1/files/${stored}/download-link`, 409, "file.not_uploaded");
  const followed = watchFollowed();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const files = within(await openRunDetails()).getByRole("region", { name: "Files" });
  const pending = (await within(files).findByText("partial.bin")).closest("li")!;
  expect(within(pending).queryByRole("button")).toBeNull();
  expect(within(pending).getByTestId("artifact-state")).toHaveTextContent("Still uploading");

  await user.click(within(files).getByRole("button", { name: "Download done.txt" }));
  expect(await within(files).findByText("This file has not finished uploading.")).toBeVisible();
  expect(followed).toEqual([]);
});

test("a run with no files says so", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const files = within(await openRunDetails()).getByRole("region", { name: "Files" });
  expect(await within(files).findByText("This run produced no files.")).toBeVisible();
});

test("more files than a page are reached through next_cursor with Show more", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  for (let i = 1; i <= ARTIFACTS_PAGE + 3; i++) fake.plantRunFile(runId, { name: `f${String(i).padStart(3, "0")}.txt` });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const files = within(await openRunDetails()).getByRole("region", { name: "Files" });
  const names = () => within(files).getAllByTestId("artifact-name").map((n) => n.textContent);
  await waitFor(() => expect(names()).toHaveLength(ARTIFACTS_PAGE));
  await user.click(within(files).getByRole("button", { name: "Show more files" }));
  await waitFor(() => expect(names()).toHaveLength(ARTIFACTS_PAGE + 3));
  expect(names().at(-1)).toBe(`f${String(ARTIFACTS_PAGE + 3).padStart(3, "0")}.txt`);
  expect(fake.requestsTo("/v1/files", "GET").some((r) => r.query.get("cursor") === `fcur_${ARTIFACTS_PAGE}`)).toBe(true);
  // Everything is shown, so there is nothing more to ask for.
  expect(within(files).queryByRole("button", { name: "Show more files" })).toBeNull();
});

test("files a run writes while it runs appear, and the list stops being read once it ends", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.holdRuns = true;
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const files = within(await openRunDetails()).getByRole("region", { name: "Files" });
  expect(await within(files).findByText("This run produced no files.")).toBeVisible();
  // Written later in a long run: it shows up without a reload.
  fake.plantRunFile(runId, { name: "late.txt" });
  expect(await within(files).findByText("late.txt")).toBeVisible();

  // The run ends; the list is read once more and then left alone.
  fake.holdRuns = false;
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded"));
  await new Promise((r) => setTimeout(r, POLL * 10));
  const settled = fake.requestsTo("/v1/files", "GET").length;
  await new Promise((r) => setTimeout(r, POLL * 20));
  expect(fake.requestsTo("/v1/files", "GET").length).toBe(settled);
});

test("a file still pending once the run failed says it was not saved, not still uploading", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun({ outcome: "failed" });
  fake.plantRunFile(runId, { name: "news-digest.json", state: "pending" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "failed"));
  const files = within(await openRunDetails()).getByRole("region", { name: "Files" });
  const row = (await within(files).findByText("news-digest.json")).closest("li")!;
  expect(within(row).getByTestId("artifact-state")).toHaveTextContent("Not saved (the run failed)");
});

test("a run's files show under its answer, with name, size and a download, and Details keeps the full list", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const file = fake.plantRunFile(runId, { name: "report.md", size: 2048 });
  fake.plantRunFile(runId, { name: "old.txt", state: "tombstoned" });
  const followed = watchFollowed();
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  // Under the answer, a pointer to the files, never a second list of them (runs step 2).
  const answer = await screen.findByRole("region", { name: "Answer" });
  const beside = await within(answer).findByTestId("run-answer-files");
  await waitFor(() => expect(beside).toHaveTextContent("This run kept 1 file."));
  expect(within(beside).queryByText("report.md")).toBeNull();
  expect(within(beside).queryByRole("button", { name: "Download report.md" })).toBeNull();

  // Their one list, in the run summary: every file, a deleted one too, each with its download.
  const details = within(await openRunDetails()).getByRole("region", { name: "Files" });
  await waitFor(() => expect(within(details).getByText("report.md")).toBeVisible());
  expect(within(details).getByText("old.txt")).toBeVisible();
  await user.click(within(details).getByRole("button", { name: "Download report.md" }));
  await waitFor(() => expect(followed).toEqual([`${fake.baseUrl}/v1/files/${file}/content?link=lnk_${file}&secret=fake&sig=fake`]));
  // One list read for both places.
  expect(new Set(fake.requestsTo("/v1/files", "GET").map((r) => r.query.get("cursor"))).size).toBe(1);
});

test("the pointer under the answer takes the person to the run summary's files", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  for (let i = 1; i <= 7; i++) fake.plantRunFile(runId, { name: `f${i}.txt` });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const answer = await screen.findByRole("region", { name: "Answer" });
  const beside = await within(answer).findByTestId("run-answer-files");
  await waitFor(() => expect(beside).toHaveTextContent("This run kept 7 files."));
  await user.click(within(beside).getByRole("button", { name: "See them in the run summary" }));
  const summary = screen.getByTestId("run-summary");
  await waitFor(() => expect(within(summary).getByRole("heading", { level: 3, name: "Files" })).toHaveFocus());
  expect(within(summary).getAllByTestId("artifact-name")).toHaveLength(7);
});

test("a run without files shows nothing more under its answer", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  await waitFor(() => expect(screen.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded"));
  await waitFor(() => expect(fake.requestsTo("/v1/files", "GET").length).toBeGreaterThan(0));
  expect(screen.queryByTestId("run-answer-files")).toBeNull();
});
