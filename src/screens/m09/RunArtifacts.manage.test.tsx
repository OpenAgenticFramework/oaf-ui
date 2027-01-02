// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Keep, Stop keeping and Delete on a run's files (oaf-ui#62; M18 `pinFile`, `unpinFile`, `deleteFile`), on the one
 * full list in the run summary.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import RunPage from "./RunPage";
import { openRunDetails } from "./runPage.testing";

const POLL = 5;
/** The run's keep time, pushed to its files once it ended: far enough ahead to be a date, not "the next clean-up". */
const UNTIL = "2099-01-31T12:00:00.000Z";
const UNTIL_EN = new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(UNTIL));

async function filesRegion(): Promise<HTMLElement> {
  return within(await openRunDetails()).getByRole("region", { name: "Files" });
}

function row(files: HTMLElement, name: string): HTMLElement {
  return within(files).getByText(name).closest("li")!;
}

test("keep_a_run_file: Keep marks it kept, says an admin is who opens it later, and Stop keeping gives its date back", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const file = fake.plantRunFile(runId, { name: "report.md", expiresAt: UNTIL });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const files = await filesRegion();
  await within(files).findByText("report.md");
  // When the run's files go, once for the list and on the row.
  await waitFor(() => expect(within(files).getByTestId("artifacts-until")).toHaveTextContent(`This run's files will be deleted on ${UNTIL_EN}, with the run.`));
  expect(within(row(files, "report.md")).getByTestId("artifact-expires")).toHaveTextContent(`Deletes on ${UNTIL_EN}`);

  await user.click(await within(files).findByRole("button", { name: "Actions for report.md" }));
  await user.click(await screen.findByRole("menuitem", { name: "Keep" }));
  await waitFor(() => expect(within(row(files, "report.md")).getByTestId("artifact-kept")).toHaveTextContent("Kept"));
  expect(fake.requestsTo(`/v1/files/${file}/pin`, "POST")).toHaveLength(1);
  expect(fake.files.get(file)!.pinned).toBe(true);
  expect(within(row(files, "report.md")).queryByTestId("artifact-expires")).toBeNull();
  expect(within(files).getByRole("status")).toHaveTextContent("report.md will be kept even when the run is deleted. From then on only an admin can open it.");
  // The focus comes back to the row's menu button, not to the top of the page.
  await waitFor(() => expect(within(files).getByRole("button", { name: "Actions for report.md" })).toHaveFocus());

  await user.click(await within(files).findByRole("button", { name: "Actions for report.md" }));
  await user.click(await screen.findByRole("menuitem", { name: "Stop keeping" }));
  await waitFor(() => expect(within(row(files, "report.md")).getByTestId("artifact-expires")).toHaveTextContent(`Deletes on ${UNTIL_EN}`));
  expect(fake.requestsTo(`/v1/files/${file}/pin`, "DELETE")).toHaveLength(1);
  expect(fake.files.get(file)!.pinned).toBe(false);
  expect(within(files).getByRole("status")).toHaveTextContent(`report.md will be deleted with the run again, on ${UNTIL_EN}.`);
});

test("stop keeping a file whose date has passed says it goes at the next clean-up", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.plantRunFile(runId, { name: "old.csv", pinned: true, expiresAt: "2020-01-01T00:00:00.000Z" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const files = await filesRegion();
  await within(files).findByText("old.csv");
  expect(within(row(files, "old.csv")).getByTestId("artifact-kept")).toBeVisible();
  await user.click(await within(files).findByRole("button", { name: "Actions for old.csv" }));
  await user.click(await screen.findByRole("menuitem", { name: "Stop keeping" }));
  await waitFor(() => expect(within(files).getByRole("status")).toHaveTextContent("old.csv will go at the next clean-up: its date has passed."));
});

test("delete_a_run_file: the question takes the focus, Cancel sends nothing, the confirm deletes and the row goes", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const file = fake.plantRunFile(runId, { name: "report.md", expiresAt: UNTIL });
  fake.plantRunFile(runId, { name: "notes.txt", expiresAt: UNTIL });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);

  const files = await filesRegion();
  await within(files).findByText("report.md");
  const more = await within(files).findByRole("button", { name: "Actions for report.md" });

  await user.click(more);
  await user.click(await screen.findByRole("menuitem", { name: "Delete…" }));
  const question = await within(files).findByRole("group", { name: "Delete report.md?" });
  // Its words are read first and no button is the default (oaf-ui#437): the focus is on the question itself.
  await waitFor(() => expect(question).toHaveFocus());
  expect(question).toHaveTextContent("This can't be undone.");
  // The person chose to delete, so the confirm is the normal primary, not red (COMPONENTS.md "Destructive button rule").
  const confirm = within(question).getByRole("button", { name: "Delete file" });
  expect(confirm).toHaveClass("bg-accent");
  expect(confirm).not.toHaveClass("bg-danger");
  expect(fake.requestsTo(`/v1/files/${file}`, "DELETE")).toHaveLength(0);

  // Cancel: nothing is sent, and the focus goes back to the row's menu button.
  await user.click(within(question).getByRole("button", { name: "Cancel" }));
  expect(within(files).queryByRole("group", { name: "Delete report.md?" })).toBeNull();
  await waitFor(() => expect(within(files).getByRole("button", { name: "Actions for report.md" })).toHaveFocus());
  expect(fake.requestsTo(`/v1/files/${file}`, "DELETE")).toHaveLength(0);

  await user.click(await within(files).findByRole("button", { name: "Actions for report.md" }));
  await user.click(await screen.findByRole("menuitem", { name: "Delete…" }));
  await user.click(within(await within(files).findByRole("group", { name: "Delete report.md?" })).getByRole("button", { name: "Delete file" }));
  await waitFor(() => expect(within(files).queryByText("report.md", { selector: "[data-testid=artifact-name]" })).toBeNull());
  expect(fake.requestsTo(`/v1/files/${file}`, "DELETE")).toHaveLength(1);
  expect(fake.files.get(file)!.state).toBe("tombstoned");
  expect(within(files).getByText("notes.txt")).toBeVisible();
  expect(within(files).getByRole("status")).toHaveTextContent("report.md was deleted.");
  // The row the focus was in is gone: it goes to the list's heading.
  await waitFor(() => expect(within(files).getByRole("heading", { name: "Files" })).toHaveFocus());
});

test("a kept file's question says it is deleted anyway", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.plantRunFile(runId, { name: "kept.md", pinned: true, expiresAt: UNTIL });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const files = await filesRegion();
  await user.click(await within(files).findByRole("button", { name: "Actions for kept.md" }));
  await user.click(await screen.findByRole("menuitem", { name: "Delete…" }));
  expect(await within(files).findByRole("group", { name: "Delete kept.md?" })).toHaveTextContent("It is kept, but it is deleted anyway.");
});

test("a refused delete stays on its row with the API's words, and the file stays listed", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const file = fake.plantRunFile(runId, { name: "report.md", expiresAt: UNTIL });
  fake.failNext("DELETE", `/v1/files/${file}`, 503, "service.unavailable");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const files = await filesRegion();
  await user.click(await within(files).findByRole("button", { name: "Actions for report.md" }));
  await user.click(await screen.findByRole("menuitem", { name: "Delete…" }));
  await user.click(within(await within(files).findByRole("group", { name: "Delete report.md?" })).getByRole("button", { name: "Delete file" }));
  expect(await within(row(files, "report.md")).findByRole("alert")).toBeVisible();
  expect(within(files).getByText("report.md")).toBeVisible();
  expect(within(files).getByRole("status")).toHaveTextContent("");
});

test("a person whose role can neither keep nor delete gets the download only, with the dates still shown", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.plantRunFile(runId, { name: "report.md", expiresAt: UNTIL });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const files = await filesRegion();
  await within(files).findByText("report.md");
  expect(within(files).getByRole("button", { name: "Download report.md" })).toBeVisible();
  expect(within(files).queryByRole("button", { name: "Actions for report.md" })).toBeNull();
  expect(within(row(files, "report.md")).getByTestId("artifact-expires")).toHaveTextContent(`Deletes on ${UNTIL_EN}`);
  // "Keep the ones you want" is for a person who can keep.
  expect(within(files).queryByTestId("artifacts-until")).toBeNull();
});

test("a file not yet stored has no menu: there is nothing to keep or delete yet", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  fake.plantRunFile(runId, { name: "partial.bin", state: "pending" });
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const files = await filesRegion();
  await within(files).findByText("partial.bin");
  expect(within(files).queryByRole("button", { name: "Actions for partial.bin" })).toBeNull();
});

test("Escape on the delete question cancels it, sends nothing and gives the focus back to the row's menu button", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const file = fake.plantRunFile(runId, { name: "report.md", expiresAt: UNTIL });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const files = await filesRegion();
  await user.click(await within(files).findByRole("button", { name: "Actions for report.md" }));
  await user.click(await screen.findByRole("menuitem", { name: "Delete…" }));
  const question = await within(files).findByRole("group", { name: "Delete report.md?" });
  await waitFor(() => expect(question).toHaveFocus());
  await user.keyboard("{Escape}");
  expect(within(files).queryByRole("group", { name: "Delete report.md?" })).toBeNull();
  await waitFor(() => expect(within(files).getByRole("button", { name: "Actions for report.md" })).toHaveFocus());
  expect(fake.requestsTo(`/v1/files/${file}`, "DELETE")).toHaveLength(0);
});

test("a file someone else already deleted leaves the list when deleted again, said as already deleted", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const file = fake.plantRunFile(runId, { name: "report.md", expiresAt: UNTIL });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const files = await filesRegion();
  await user.click(await within(files).findByRole("button", { name: "Actions for report.md" }));
  await user.click(await screen.findByRole("menuitem", { name: "Delete…" }));
  // Meanwhile, somebody else deletes it.
  fake.files.get(file)!.state = "tombstoned";
  await user.click(within(await within(files).findByRole("group", { name: "Delete report.md?" })).getByRole("button", { name: "Delete file" }));
  await waitFor(() => expect(within(files).queryByText("report.md", { selector: "[data-testid=artifact-name]" })).toBeNull());
  expect(within(files).getByRole("status")).toHaveTextContent("report.md was already deleted, maybe by someone else.");
  expect(within(files).queryByRole("alert")).toBeNull();
  await waitFor(() => expect(within(files).getByRole("heading", { name: "Files" })).toHaveFocus());
});

test("Keep on a file someone else already deleted drops it too, rather than leaving a row that can only fail", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const file = fake.plantRunFile(runId, { name: "report.md", expiresAt: UNTIL });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const files = await filesRegion();
  await user.click(await within(files).findByRole("button", { name: "Actions for report.md" }));
  fake.files.get(file)!.state = "tombstoned";
  await user.click(await screen.findByRole("menuitem", { name: "Keep" }));
  await waitFor(() => expect(within(files).getByRole("status")).toHaveTextContent("report.md was already deleted, maybe by someone else."));
  expect(within(files).queryByText("report.md", { selector: "[data-testid=artifact-name]" })).toBeNull();
});

test("the More button stays enabled while Keep works, so the focus is never dropped to the page", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Trial agent" });
  const runId = fake.plantRun();
  const file = fake.plantRunFile(runId, { name: "report.md", expiresAt: UNTIL });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("POST", `/v1/files/${file}/pin`, async () => {
    await held;
    fake.files.get(file)!.pinned = true;
    return new Response(JSON.stringify(fake.files.get(file)), { status: 200, headers: { "content-type": "application/json" } });
  });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <RunPage runId={runId} pollMs={POLL} />);
  const files = await filesRegion();
  await user.click(await within(files).findByRole("button", { name: "Actions for report.md" }));
  await user.click(await screen.findByRole("menuitem", { name: "Keep" }));
  const more = within(files).getByRole("button", { name: "Actions for report.md" });
  // A disabled button cannot hold the focus (a real browser drops it to the body): it stays enabled and focused.
  await waitFor(() => expect(more).toHaveFocus());
  expect(more).toBeEnabled();
  release();
  await waitFor(() => expect(within(row(files, "report.md")).getByTestId("artifact-kept")).toBeVisible());
  expect(within(files).getByRole("button", { name: "Actions for report.md" })).toHaveFocus();
});
