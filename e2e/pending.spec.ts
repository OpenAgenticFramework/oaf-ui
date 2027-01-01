// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Needs you (pending actions), run retention and the operator's run limits in a real browser (oaf-ui#10),
 * against `FakeApi` through the development harness.
 *
 * `?pending` plants a run waiting on a tool approval (`pact_tool`), an action the signed-in person
 * created (`pact_mine`), one somebody else created (`pact_other`) and one already approved.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const CODE = "123456";

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&pending&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

/** As the operator, answering the step-up the first operator call asks for (see operator2.spec.ts). */
async function visitAsOperator(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&operator&at=${encodeURIComponent(at)}${query}`);
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Code").fill(CODE);
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

test("approve_pending_action_with_comment_resumes_run", async ({ page }) => {
  test.setTimeout(90_000);
  await visit(page, "/runs", "&theme=light");
  await page.getByRole("link", { name: /^Needs you/ }).click();
  await expect(page.getByRole("heading", { name: "Needs you", level: 1 })).toBeVisible();
  // Open ones first: the approved one is not in the default view.
  await expect(page.getByText("Send last week's summary")).toHaveCount(0);

  await page.getByRole("link", { name: "Send the weekly report by email" }).click();
  // The comment is folded under "Add a comment"; Approve answers at once, no dialog asks again.
  await page.getByText("Add a comment").click();
  await page.getByLabel("Comment (optional)").fill("Twelve is fine.");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Approved." })).toContainText("Approved. The run it was holding goes on.");
  await expect(page.getByTestId("pending-comment")).toHaveText("Twelve is fine.");

  // The run it held goes on to the end.
  await page.getByTestId("pending-run").getByRole("link", { name: "Open its run" }).click();
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "succeeded", { timeout: 60_000 });
});

test("own_pending_action_cannot_be_answered", async ({ page }) => {
  await visit(page, "/runs/pending", "&theme=light");
  await page.getByRole("link", { name: "Publish Report bot" }).click();
  await expect(page.getByTestId("pending-self-note")).toContainText("You cannot answer a request you made");
  await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reject" })).toHaveCount(0);
  const calls = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(calls.filter((c) => c.startsWith("POST /v1/pending-actions"))).toEqual([]);
});

test("second_answer_shows_already_answered", async ({ page }) => {
  await visit(page, "/runs/pending/pact_other", "&theme=light");
  const reject = page.getByRole("button", { name: "Reject" });
  await expect(reject).toBeVisible();
  // Somebody else answers while the page is open.
  await page.evaluate(() => (window as unknown as { __oafAnswerElsewhere(id: string): void }).__oafAnswerElsewhere("pact_other"));
  await reject.click();
  await expect(page.getByRole("alert")).toContainText("This pending action has already been answered.");
  await expect(page.getByTestId("pending-answer")).toContainText("usr_other");
  await expect(page.getByRole("button", { name: "Reject" })).toHaveCount(0);
});

test("refused_answer_says_who_can_answer", async ({ page }) => {
  await visit(page, "/runs/pending/pact_other", "&theme=light");
  const reject = page.getByRole("button", { name: "Reject" });
  await expect(reject).toBeVisible();
  // The service refuses this person: 403, auth.forbidden.
  await page.evaluate(() => (window as unknown as { __oafRefuseAnswers(id: string): void }).__oafRefuseAnswers("pact_other"));
  await reject.click();
  const alert = page.getByRole("alert");
  await expect(alert).toHaveText("You can't answer this one. Ask the person who started the run or an admin.");
  await expect(alert).toBeFocused();
  // "Answer it" stays where it was, and a later answer goes through.
  await expect(page.getByRole("button", { name: "Approve" })).toBeEnabled();
  await expect(reject).toBeEnabled();
  await settled(page);
  expect(await axe(page)).toEqual([]);
  await reject.click();
  await expect(page.getByTestId("pending-answer")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("retention_out_of_range_shows_message", async ({ page }) => {
  await visit(page, "/settings", "&theme=light");
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: "Runs", exact: true }).click();
  const field = page.getByLabel("Keep ended runs for (days)");
  await expect(field).toHaveValue("30");
  await field.fill("400");
  // Saved on leaving the field (oaf-ui#135): Enter leaves it.
  await field.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Retention must be within the range this installation allows.");
});

test("operator_sets_workspace_run_cap", async ({ page }) => {
  await visitAsOperator(page, "/operator/run-limits", "&theme=light");
  await expect(page.getByRole("navigation", { name: "Server sections" }).getByRole("link", { name: "Run limits" })).toHaveAttribute("aria-current", "page");
  const section = page.getByRole("region", { name: "A workspace's limit" });
  await section.getByRole("combobox", { name: "Workspace" }).click();
  await page.getByRole("option", { name: "Beta Labs" }).click();
  await section.getByLabel("Runs at once").fill("25");
  await section.getByRole("button", { name: "Set limit" }).click();
  const dialog = page.getByRole("dialog", { name: "Change Beta Labs's limit?" });
  await dialog.getByRole("button", { name: "Change limit" }).click();
  await expect(section.getByRole("status")).toHaveText("Beta Labs may now have 25 runs at once.");
  const calls = await page.evaluate(() => (window as unknown as { __oafRequests(): string[] }).__oafRequests());
  expect(calls).toContain("PUT /v1/operator/workspaces/ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62/run-cap");
});

test("test_every_screen_passes_axe (pending actions, run settings, run limits)", async ({ page }) => {
  test.setTimeout(150_000);
  for (const theme of ["light", "dark"] as const) {
    for (const [at, ready] of [
      ["/runs/pending", "Send the weekly report by email"],
      ["/runs/pending/pact_tool", "The agent wants to call email.send with 12 recipients."],
      ["/runs/pending/pact_mine", "You cannot answer a request you made"],
      ["/runs/pending/pact_done", "Fine by me."],
      ["/settings/runs", "How long runs are kept"],
    ] as const) {
      await visit(page, at, `&theme=${theme}`);
      await expect(page.getByText(ready, { exact: true }).first()).toBeVisible();
      await inTheme(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} ${at}`).toEqual([]);
    }
    // The comment, unfolded: no dialog asks again, so this is everything an answer shows.
    await visit(page, "/runs/pending/pact_tool", `&theme=${theme}`);
    await inTheme(page, theme);
    await page.getByText("Add a comment").click();
    await expect(page.getByLabel("Comment (optional)")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} comment open`).toEqual([]);

    await visitAsOperator(page, "/operator/run-limits", `&theme=${theme}`);
    await expect(page.getByRole("navigation", { name: "Server sections" }).getByRole("link", { name: "Run limits" })).toHaveAttribute("aria-current", "page");
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /operator/run-limits`).toEqual([]);
  }
});
