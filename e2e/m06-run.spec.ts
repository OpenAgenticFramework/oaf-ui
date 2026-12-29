// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Running a published agent from its page (OpenAgenticFramework#593), in a real browser against
 * `FakeApi` through the development harness.
 *
 * `?run` plants "Digest bot" (declares no input) and "Feed reader" (asks for a required topic, an
 * optional whole-number count and a yes/no switch). Run is always in the panel's head for a published
 * agent (the user's ask, 2026-12-29), named "Run <agent>". With no declared input it opens Chat on the
 * published version with the message box focused: one message one run, sent as `input.message`. A
 * declared input says "Run…" and opens a form built from it that refuses to start until the required
 * field is filled. A viewer, whose role cannot run agents, is offered no Run button.
 *
 * The dialog is only the form (decision 20): once the run has an id it closes, and the run is a turn of
 * the published version in Chat, live with its steps and the way to its page, the diagram following it.
 * `&run_step_ms=N` slows each step of a run so it is seen working.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openAgent(page: Page, name: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&run&at=${encodeURIComponent("/agents")}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

const starts = (page: Page) => page.evaluate(() => (window as unknown as { __oafRunStarts(): Record<string, unknown>[] }).__oafRunStarts());

test("an_agent_with_no_declared_input_is_run_from_its_chat_and_links_to_the_run", async ({ page }) => {
  await openAgent(page, "Digest bot");
  // Run in the head: Chat on the published version, the box focused, its hint saying a message runs it.
  await page.getByRole("tab", { name: "Runs", exact: true }).click();
  const run = page.getByRole("button", { name: "Run Digest bot", exact: true });
  await expect(run).toHaveText("Run");
  await run.click();
  await expect(page.getByRole("tab", { name: "Chat", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("chat-published").getByLabel("Your message")).toBeFocused();
  await expect(page.getByTestId("chat-published").getByLabel("Your message")).toHaveAttribute("placeholder", "Write a message to run Published v1");
  // Its version doesn't remember the conversation: each message is a run of its own.
  const chat = page.getByTestId("chat-published");
  await expect(chat.getByTestId("chat-memory")).toBeVisible();
  const box = chat.getByLabel("Your message");
  await box.fill("Today's top stories");
  await box.press("ControlOrMeta+Enter");
  const turn = chat.getByTestId("chat-turn");
  await expect(turn).toContainText("Today's top stories");
  const live = turn.getByTestId("live-run");
  await expect(live).toBeVisible();
  await expect(live.getByText(/^(Queued|Working|Done)$/)).toBeVisible();
  const [sent] = await starts(page);
  expect(sent).toMatchObject({ definition: { kind: "agent", version: 1 }, input: { message: "Today's top stories" }, test: false });
  expect(sent).not.toHaveProperty("thread_key");
  await turn.getByRole("link", { name: "Open the run" }).click();
  await expect(page).toHaveURL(/\/runs\/run_/);
});

test("a_declared_input_is_a_form_that_refuses_to_start_until_the_required_field_is_filled", async ({ page }) => {
  await openAgent(page, "Feed reader", "&run_step_ms=600");
  await page.getByRole("button", { name: "Run Feed reader", exact: true }).click();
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
  // The dialog closes: the run is a turn of the published version in Chat, what was sent by field.
  await expect(dialog).toBeHidden();
  const chat = page.getByTestId("chat-published");
  const turn = chat.getByTestId("form-run-turn");
  await expect(turn).toContainText("You, with the input form");
  await expect(turn).toContainText("Topic: Open-source licensing");
  await expect(turn).toContainText("How many items: 3");
  const live = turn.getByTestId("live-run");
  await expect(live).toBeVisible();
  // While it works the diagram marks the agent and the edge in flows; done, the path stays.
  await expect(page.locator('.oaf-ad__node[data-run="live"]')).toHaveCount(1);
  await expect(live).toHaveAttribute("data-look", "done", { timeout: 30_000 });
  await expect(page.locator('.oaf-ad__node[data-run="live"]')).toHaveCount(0);
  expect(await page.locator('.oaf-ad__line[data-run="run"]').count()).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId("run-started")).toHaveCount(0);
  const [sent] = await starts(page);
  expect(sent).toMatchObject({ input: { topic: "Open-source licensing", count: 3, include_sources: true } });
  await turn.getByRole("link", { name: "Open the run" }).click();
  await expect(page).toHaveURL(/\/runs\/run_/);
});

test("a_viewer_is_offered_no_run_button", async ({ page }) => {
  await openAgent(page, "Digest bot", "&role=viewer");
  await expect(page.getByRole("button", { name: /^Run/ })).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`axe on the run form and the run in Chat (${theme})`, async ({ page }) => {
    await openAgent(page, "Feed reader", `&theme=${theme}`);
    await inTheme(page, theme);
    await page.getByRole("button", { name: "Run Feed reader", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Start the run" }).click();
    await expect(page.getByText("Fill this in to start.")).toBeVisible();
    expect(await axe(page, "[role=dialog]"), `${theme} run form`).toEqual([]);

    // The run once it has an id: the dialog closes and the run is a turn in Chat (decision 20).
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Topic (required)").fill("Open-source licensing");
    await dialog.getByRole("button", { name: "Start the run" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("form-run-turn").getByTestId("live-run")).toHaveAttribute("data-look", "done", { timeout: 30_000 });
    await settled(page);
    expect(await axe(page), `${theme} the run in Chat`).toEqual([]);
  });
}

test("the_chat_run_card_line_says_each_step_in_words_not_catalogue_keys", async ({ page }) => {
  // The line's step words load lazily with the run page: a card in the agent's chat must bring them itself.
  await openAgent(page, "Digest bot", "&run_tools&run_step_ms=400");
  const chat = page.getByTestId("chat-published");
  const box = chat.getByLabel("Your message");
  await box.fill("Today's top stories");
  await box.press("ControlOrMeta+Enter");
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
  await expect(card).toHaveAttribute("data-look", "done", { timeout: 30_000 });
  await expect(line).toHaveText("Answer ready");
  const heard = await page.evaluate(() => (window as unknown as { __heard: string[] }).__heard);
  expect(heard.some((said) => said.startsWith("Now: "))).toBe(true);
  for (const said of heard) expect(said).not.toMatch(/\b(run_page|runs\.live|runs\.status|ds\.activity)\./);
  expect(new Set(heard).size).toBe(heard.length);
});

test("a_long_file_name_leaves_send_on_the_screen", async ({ page }) => {
  await openAgent(page, "Digest bot");
  const chat = page.getByTestId("chat-published");
  await expect(chat.getByTestId("chat-memory")).toBeVisible();
  const name = "a-very-long-supplier-statement-name-for-december-2026-final-version.pdf";
  await chat.getByTestId("attach-input").setInputFiles({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF") });
  await expect(chat.getByRole("button", { name: `Remove ${name}` })).toBeInViewport({ ratio: 1 });
  await expect(chat.getByRole("button", { name: "Send" })).toBeInViewport({ ratio: 1 });
});

test("a_file_attached_to_a_message_goes_with_its_run", async ({ page }) => {
  await openAgent(page, "Digest bot");
  const chat = page.getByTestId("chat-published");
  await expect(chat.getByTestId("chat-memory")).toBeVisible();
  // The button opens the browser's own file picker.
  const picker = page.waitForEvent("filechooser");
  await chat.getByRole("button", { name: "Attach files" }).click();
  await (await picker).setFiles({ name: "invoice.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") });
  await expect(chat.getByRole("button", { name: "Remove invoice.pdf" })).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);
  await chat.getByLabel("Your message").fill("Read the invoice");
  await chat.getByRole("button", { name: "Send" }).click();
  await expect(chat.getByTestId("chat-turn")).toContainText("Files: invoice.pdf");
  const [sent] = await starts(page);
  expect(sent).toMatchObject({ input: { message: "Read the invoice", files: [{ name: "invoice.pdf", content_type: "application/pdf", size: 4 }] } });
});
