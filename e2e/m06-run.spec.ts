// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Running a published agent from its page (OpenAgenticFramework#593), in a real browser against
 * `FakeApi` through the development harness.
 *
 * `?run` plants "Digest bot" (declares no input) and "Feed reader" (asks for a required topic, an
 * optional whole-number count and a yes/no switch). An agent with no declared input offers a free-text
 * Message, sent as `input.message`, and sends no input when it is left empty; a declared input opens a
 * form built from it that refuses to start until the required field is filled. A viewer, whose role
 * cannot run agents, is offered no Run button.
 */
import { expect, test, type Page } from "@playwright/test";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openAgent(page: Page, name: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&run&at=${encodeURIComponent("/agents")}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.locator("#main").getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

const starts = (page: Page) => page.evaluate(() => (window as unknown as { __oafRunStarts(): Record<string, unknown>[] }).__oafRunStarts());

test("an_agent_with_no_declared_input_offers_a_message_and_links_to_the_run", async ({ page }) => {
  await openAgent(page, "Digest bot");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Run Digest bot" });
  await expect(dialog.getByText("Empty, the agent runs with no input.")).toBeVisible();
  await dialog.getByLabel("Message").fill("Today's top stories");
  await dialog.getByRole("button", { name: "Start the run" }).click();
  // The dialog stays open on the run, live (a run is never silent): its status and the way to its page.
  const live = dialog.getByTestId("live-run");
  await expect(live).toBeVisible();
  await expect(live.getByText(/^(Queued|Working|Done)$/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Start the run" })).toHaveCount(0);
  const [sent] = await starts(page);
  expect(sent).toMatchObject({ definition: { kind: "agent", version: 1 }, input: { message: "Today's top stories" }, test: false });
  // Closed early, the same card stays on the profile, still in view.
  await dialog.getByText("Close", { exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("run-started").getByTestId("live-run")).toBeVisible();
  await page.getByRole("link", { name: "Open the run" }).click();
  await expect(page).toHaveURL(/\/runs\/run_/);
});

test("a_declared_input_is_a_form_that_refuses_to_start_until_the_required_field_is_filled", async ({ page }) => {
  await openAgent(page, "Feed reader");
  await page.getByRole("button", { name: "Run", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Run Feed reader" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Topic (required)")).toBeVisible();
  await expect(dialog.getByLabel("How many items")).toBeVisible();

  await dialog.getByRole("button", { name: "Start the run" }).click();
  await expect(dialog.getByText("Fill this in to start.")).toBeVisible();
  expect(await starts(page)).toHaveLength(0);

  await dialog.getByLabel("How many items").fill("2.5");
  await dialog.getByLabel("Topic (required)").fill("Open-source licensing");
  await dialog.getByRole("button", { name: "Start the run" }).click();
  await expect(dialog.getByText("Enter a whole number.")).toBeVisible();
  expect(await starts(page)).toHaveLength(0);

  await dialog.getByLabel("How many items").fill("3");
  await dialog.getByLabel("Include the sources").check();
  await dialog.getByRole("button", { name: "Start the run" }).click();
  await expect(dialog.getByTestId("live-run")).toBeVisible();
  const [sent] = await starts(page);
  expect(sent).toMatchObject({ input: { topic: "Open-source licensing", count: 3, include_sources: true } });
});

test("a_viewer_is_offered_no_run_button", async ({ page }) => {
  await openAgent(page, "Digest bot", "&role=viewer");
  await expect(page.getByRole("button", { name: "Run", exact: true })).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`axe on the run form and the live run (${theme})`, async ({ page }) => {
    await openAgent(page, "Feed reader", `&theme=${theme}`);
    await inTheme(page, theme);
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Start the run" }).click();
    await expect(page.getByText("Fill this in to start.")).toBeVisible();
    expect(await axe(page, "[role=dialog]"), `${theme} run form`).toEqual([]);

    // The run once it has an id: the dialog stays open on its live card, and closed it stays on the page.
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Topic (required)").fill("Open-source licensing");
    await dialog.getByRole("button", { name: "Start the run" }).click();
    await expect(dialog.getByTestId("live-run")).toBeVisible();
    await settled(page);
    expect(await axe(page, "[role=dialog]"), `${theme} live run in the dialog`).toEqual([]);
    await dialog.getByText("Close", { exact: true }).click();
    await expect(page.getByTestId("run-started")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} live run on the profile`).toEqual([]);
  });
}
