// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Slice 3 in a real browser (S37, oaf-ui#63): the agents list, an agent's page with a chat that
 * remembers the turn before, and the runs list — against `FakeApi` through the development harness,
 * at the screens' real one-second poll.
 *
 * `?chat_agent` plants a published agent with conversation memory whose thread runs answer with the
 * question and how many earlier turns they were given, so "the follow-up remembered" is something on
 * the screen rather than something inferred. A reload is not measured here: the harness rebuilds its
 * fake on every load, so a reload would measure the harness. `AgentProfile.test.tsx` measures it.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&chat_agent&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

const turns = (page: Page) => page.getByRole("list", { name: "Conversation history" }).locator("li[data-role]");

async function openSupportBot(page: Page) {
  await visit(page, "/agents", "&theme=light");
  await page.locator("#main").getByRole("link", { name: "Support bot", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Support bot" })).toBeVisible();
}

test("chat_follow_up_shows_both_turns", async ({ page }) => {
  test.setTimeout(90_000);
  await openSupportBot(page);

  await page.getByLabel("Your message").fill("Where is Lima?");
  await page.getByRole("button", { name: "Send" }).click();
  // While the run is in flight the person cannot send again.
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  await expect(turns(page)).toHaveCount(2, { timeout: 30_000 });

  await page.getByLabel("Your message").fill("And its population?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(turns(page)).toHaveCount(4, { timeout: 30_000 });
  await expect(turns(page)).toHaveText([
    /Where is Lima\?/,
    /Re: Where is Lima\? \(0 earlier turns\)/,
    /And its population\?/,
    /Re: And its population\? \(2 earlier turns\)/,
  ]);
});

test("runs_list_names_the_agent_and_filters", async ({ page }) => {
  await visit(page, "/runs", "&theme=light");
  const table = page.getByRole("table", { name: "Runs" });
  await expect(table.getByTestId("run-agent")).toHaveText(["Support bot"]);
  await page.getByRole("button", { name: "Status: Any status" }).click();
  await page.getByRole("menuitemradio", { name: "Failed", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No runs match" })).toBeVisible();
});

test("test_every_screen_passes_axe (agents list, agent page, runs list)", async ({ page }) => {
  test.setTimeout(120_000);
  for (const theme of ["light", "dark"] as const) {
    await visit(page, "/agents", `&theme=${theme}`);
    await expect(page.getByRole("list", { name: "Agents" })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /agents`).toEqual([]);

    await page.locator("#main").getByRole("link", { name: "Support bot", exact: true }).click();
    await page.getByLabel("Your message").fill("Hello");
    await page.getByRole("button", { name: "Send" }).click();
    await expect(turns(page)).toHaveCount(2, { timeout: 30_000 });
    await settled(page);
    expect(await axe(page), `${theme} agent page with a conversation`).toEqual([]);

    await page.getByRole("tab", { name: "Runs" }).click();
    await expect(page.getByRole("table", { name: "Runs" })).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} agent page runs tab`).toEqual([]);

    await visit(page, "/runs", `&theme=${theme}`);
    await expect(page.getByRole("table", { name: "Runs" })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /runs`).toEqual([]);
  }
});

// ---- OpenAgenticFramework#608: steps are one line, JSON answers read as structured --------------

test("a tool-using answer reads as the question, one 'Read 4 web pages' line, and a table with a JSON toggle", async ({ page }) => {
  test.setTimeout(90_000);
  await visit(page, "/agents", "&chat_tools&theme=light");
  await page.locator("#main").getByRole("link", { name: "Support bot", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Support bot" })).toBeVisible();
  await page.getByLabel("Your message").fill("test the org acme");
  await page.getByRole("button", { name: "Send" }).click();

  const list = page.getByRole("list", { name: "Conversation history" });
  await expect(list.getByTestId("structured-value")).toBeVisible({ timeout: 30_000 });
  const entries = list.locator(":scope > li");
  await expect(entries).toHaveCount(3);
  await expect(entries.nth(0)).toContainText("test the org acme");
  await expect(entries.nth(1)).toHaveAttribute("data-testid", "chat-steps");
  await expect(entries.nth(1)).toContainText("Read 4 web pages");
  // No empty "Agent" bubble: the one agent message is the answer.
  await expect(list.locator('li[data-role="assistant"]')).toHaveCount(1);
  const table = entries.nth(2).getByRole("table", { name: "repos" });
  await expect(table.getByRole("columnheader")).toHaveText(["name", "stars", "status"]);
  await entries.nth(2).getByText("Show the JSON").click();
  await expect(entries.nth(2).locator("pre")).toContainText('"total_stars": 24');

  await entries.nth(1).getByRole("button", { name: "Show" }).click();
  await expect(entries.nth(1).getByRole("listitem")).toHaveCount(4);
  await expect(entries.nth(1).getByRole("listitem").first()).toContainText("https://github.com/orgs/acme/repositories");
  await settled(page);
  expect(await axe(page, "#main")).toEqual([]);
});

test("chat_answer_reads_as_markdown_oaf_ui_128", async ({ page }) => {
  test.setTimeout(90_000);
  // `?run_markdown`: the thread runs answer with the sample markdown (every piece the renderer knows).
  await visit(page, "/agents", "&run_markdown&theme=light");
  await page.locator("#main").getByRole("link", { name: "Support bot", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Support bot" })).toBeVisible();
  await page.getByLabel("Your message").fill("What happened in tech today?");
  await page.getByRole("button", { name: "Send" }).click();
  const answer = page.getByRole("list", { name: "Conversation history" }).locator('li[data-role="assistant"]').getByTestId("chat-answer-markdown");
  await expect(answer).toHaveAttribute("data-markdown", "ready", { timeout: 30_000 });
  await expect(answer.getByRole("heading", { level: 3, name: "Tech · Saturday, December 12" })).toBeVisible();
  await expect(answer.getByRole("table")).toBeVisible();
  await expect(answer.getByRole("link", { name: "Source" })).toHaveAttribute("rel", "noopener noreferrer");
  // Raw HTML stays its characters, and a javascript: link is only its words.
  await expect(answer.getByText(/<b>not bold<\/b>/)).toBeVisible();
  await expect(answer.getByRole("link", { name: "javascript: link" })).toHaveCount(0);
  await settled(page);
  expect(await axe(page)).toEqual([]);
});
