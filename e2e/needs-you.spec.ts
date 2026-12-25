// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * "Needs you", answered where the run is (oaf-ui#108), in a real browser against `FakeApi`: in the
 * run's turn in Chat without leaving it, on the run's page, the Runs header's count and its Workflow
 * filter, and axe in both themes.
 *
 * `?run_waits` stops every run started at a person's answer; `window.__oafRunAsks(runId)` plants what
 * the run asks. `?pending` plants `run_1` waiting on `pact_tool`.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, failOnShapeRefusals, inTheme, settled } from "./helpers";

// The harness fake refuses rows and events the API never sends; a test that met one fails (review #284 P2-B).
failOnShapeRefusals(test);

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

/** Sends a message to Digest bot's published chat and makes its run ask for an approval. */
async function askInChat(page: Page) {
  await page.locator("#main").getByRole("link", { name: "Digest bot" }).click();
  const chat = page.getByTestId("chat-published");
  await chat.getByLabel("Your message").fill("Email the summary to the team");
  await chat.getByRole("button", { name: "Send" }).click();
  const card = chat.getByTestId("live-run");
  const runId = (await card.getAttribute("data-run-id"))!;
  await page.evaluate((id) => (window as unknown as { __oafRunAsks(id: string): string }).__oafRunAsks(id), runId);
  return { chat, card, runId };
}

test("approve_in_the_chat_run_card_without_leaving_chat", async ({ page }) => {
  test.setTimeout(90_000);
  await visit(page, "/agents", "&run&run_waits&theme=light");
  const { card } = await askInChat(page);
  const url = page.url();

  const inline = card.getByTestId("pending-inline");
  await expect(inline.getByRole("heading", { name: "Send the summary by email" })).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText("Needs you").first()).toBeVisible();
  // A waiting run says since when, not a clock counting up.
  await expect(card.getByTestId("run-waiting-since")).toHaveText(/^Waiting since /);
  // Approve answers at once (oaf-ui#137): the comment is folded in the card, and no dialog asks again.
  await inline.getByText("Add a comment").click();
  await inline.getByLabel("Comment (optional)").fill("Fine.");
  await inline.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await expect(inline.getByRole("status")).toHaveText("Approved. The run it was holding goes on.");
  await expect(card.getByText("Done", { exact: true })).toBeVisible({ timeout: 30_000 });
  // Answered in Chat: the address never changed.
  expect(page.url()).toBe(url);
});

test("reject_on_the_run_page", async ({ page }) => {
  test.setTimeout(60_000);
  await visit(page, "/runs/run_1", "&pending&theme=light");
  const waiting = page.getByTestId("run-waiting-on");
  const inline = waiting.getByTestId("pending-inline");
  await expect(inline.getByRole("heading", { name: "Send the weekly report by email" })).toBeVisible();
  await expect(inline).toContainText("The agent wants to call email.send with 12 recipients.");
  await inline.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(inline.getByRole("status")).toHaveText("Rejected.");
  await expect(page.getByTestId("run-status")).toHaveAttribute("data-run-status", "failed", { timeout: 30_000 });
});

test("runs_header_counts_what_needs_you_and_filters_by_workflow", async ({ page }) => {
  await visit(page, "/runs", "&pending&workflow_run&theme=light");
  // `pact_tool`, `pact_other`, `pact_mine` and the workflow run's approval wait on somebody.
  const link = page.getByRole("link", { name: /^Needs you \d+\+? waiting for you$/ });
  await expect(link).toBeVisible();
  // One What ran picker for agents and workflows (oaf-ui#131): a workflow narrows to its own runs.
  await page.locator("#main").getByRole("button", { name: /^What ran: / }).click();
  await page.getByRole("listbox", { name: "What ran" }).getByRole("option", { name: "Support intake" }).click();
  const rows = page.getByRole("table", { name: "Runs" }).getByRole("row");
  // The header and the five runs of Support intake (the fifth waits on its agent step, oaf-ui#142).
  await expect(rows).toHaveCount(6);
  // Each row is titled by its workflow's name, with the run id as the line under it.
  await expect(rows.nth(1).getByTestId("run-workflow")).toHaveText("Support intake");
  await expect(rows.nth(1).getByTestId("run-id")).toHaveText(/^run_/);
  await link.click();
  await expect(page.getByRole("heading", { name: "Needs you", level: 1 })).toBeVisible();
  // People by name: the one who asked to delete the exports.
  await page.getByRole("radiogroup", { name: "Show" }).getByText("All", { exact: true }).click();
  await expect(page.locator('[data-pending-id="pact_other"]')).toContainText("Bruno Díaz");
});

test("needs_you_answered_in_place_passes_axe", async ({ page }) => {
  test.setTimeout(150_000);
  for (const theme of ["light", "dark"] as const) {
    await visit(page, "/agents", `&run&run_waits&theme=${theme}`);
    const { card } = await askInChat(page);
    await expect(card.getByTestId("pending-inline")).toBeVisible({ timeout: 30_000 });
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} chat card`).toEqual([]);

    await visit(page, "/runs/run_1", `&pending&theme=${theme}`);
    await expect(page.getByTestId("pending-inline")).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} run page`).toEqual([]);

    await visit(page, "/runs", `&pending&workflow_run&theme=${theme}`);
    await expect(page.getByRole("link", { name: /^Needs you \d+\+? waiting for you$/ })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} runs`).toEqual([]);
  }
});

test("a_run_that_comes_to_need_a_person_says_so_once_on_the_card_line", async ({ page }) => {
  test.setTimeout(90_000);
  await visit(page, "/agents", "&run&run_waits&theme=light");
  await page.locator("#main").getByRole("link", { name: "Digest bot" }).click();
  const chat = page.getByTestId("chat-published");
  await chat.getByLabel("Your message").fill("Email the summary to the team");
  await chat.getByRole("button", { name: "Send" }).click();
  const card = chat.getByTestId("live-run");
  const line = card.getByTestId("run-announce");
  await expect(line).toBeAttached();
  // Every text the card's one status line comes to hold, in order.
  await line.evaluate((region) => {
    const heard: string[] = [];
    (window as unknown as { __heard: string[] }).__heard = heard;
    new MutationObserver(() => {
      const text = region.textContent ?? "";
      if (text !== "" && heard.at(-1) !== text) heard.push(text);
    }).observe(region, { childList: true, subtree: true, characterData: true });
  });
  const runId = (await card.getAttribute("data-run-id"))!;
  await page.evaluate((id) => (window as unknown as { __oafRunAsks(id: string): string }).__oafRunAsks(id), runId);
  await expect(line).toHaveText("Needs you: this run is waiting for your answer.", { timeout: 30_000 });
  // Several polls go by while it waits: nothing more is said.
  await page.waitForTimeout(3_000);
  const heard = await page.evaluate(() => (window as unknown as { __heard: string[] }).__heard);
  // Once, in one set of words: not "Status: Needs you" first while what it waits on is still being read.
  expect(heard.filter((said) => said.includes("Needs you"))).toEqual(["Needs you: this run is waiting for your answer."]);
});
