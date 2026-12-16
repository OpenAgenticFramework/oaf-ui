// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **New agent** (redesign slice C4a): the one modal that creates an agent, in a real browser against
 * `FakeApi` through the development harness. Every way to start (with the assistant, blank, from a
 * template, a copy), each entry point (the list's button, Home's Build this, the retired
 * `/agents/new`), the keyboard, and axe in both themes.
 *
 * `at=` and not `path=`: these tests follow the modal to where it lands.
 */
import { expect, test, type Page } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&at=${encodeURIComponent(at)}${query}`);
  // The page's own heading: the navigation is hidden on a phone, and from assistive tech while a modal is open.
  await expect(page.locator("#main h1")).toBeVisible();
}

const modal = (page: Page) => page.getByRole("dialog", { name: "New agent" });
const nameBox = (page: Page) => modal(page).getByRole("textbox", { name: /^Name/ });
const descriptionBox = (page: Page) => modal(page).getByRole("textbox", { name: /^Short description/ });

/**
 * The Agents list's primary button, the way in from every screen (the drawer has no New agent entry). From
 * another page the drawer's Agents link goes to the list first; on the agent page's canvas the drawer opens
 * from its Menu ribbon.
 */
async function openFromList(page: Page) {
  const button = page.locator("#main").getByRole("button", { name: "New agent" });
  if (!(await button.isVisible())) {
    const ribbon = page.getByRole("button", { name: "Menu", exact: true });
    if (await ribbon.isVisible()) await ribbon.click();
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Agents" }).click();
  }
  await button.click();
  await expect(modal(page)).toBeVisible();
}

test("with the assistant, the description is the builder's first message and the builder opens on it", async ({ page }) => {
  await visit(page, "/runs", "&assistant=ready&onboarded&agent_builder&theme=light");
  await openFromList(page);
  // The assistant is the default, and the model is one line.
  await expect(modal(page).getByRole("radio", { name: "With the assistant" })).toBeChecked();
  await expect(modal(page).getByText(/Uses the workspace's default model \(model-1\)/)).toBeVisible();
  await nameBox(page).fill("Refund answers");
  await descriptionBox(page).fill("Answer questions about our refund policy.");
  await modal(page).getByRole("button", { name: "Start with the assistant" }).click();
  await expect(page).toHaveURL(/\/agents\/build\/asc_/);
  await expect(modal(page)).toHaveCount(0);
  // Not the empty builder of OpenAgenticFramework#52: the conversation starts from what was written.
  const main = page.locator("#main");
  await expect(main).toContainText("Build an agent called “Refund answers”.");
  await expect(main).toContainText("Answer questions about our refund policy.");
  await expect(page.getByTestId("builder-canvas").getByTestId("approval-card")).toBeVisible({ timeout: 30_000 });
});

test("blank creates the draft on the workspace's default model and opens it on Edit", async ({ page }) => {
  await visit(page, "/agents", "&assistant=ready&model_defaults&theme=light");
  await page.locator("#main").getByRole("button", { name: "New agent" }).click();
  await modal(page).getByRole("radio", { name: "Blank" }).check();
  // A missing name is said by the field, and focus goes there.
  await modal(page).getByRole("button", { name: "Create draft" }).click();
  await expect(nameBox(page)).toBeFocused();
  await expect(nameBox(page)).toHaveAttribute("aria-invalid", "true");
  await expect(modal(page).getByText("Write a name. You will see it in the list and in every conversation.")).toBeVisible();
  await nameBox(page).fill("Invoice reader");
  await descriptionBox(page).fill("Reads invoices and lists what is owed.");
  await modal(page).getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/agents\/agt_\d+\?tab=edit$/);
  await expect(page.getByRole("heading", { level: 1, name: "Invoice reader" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __oafAgentModel(name: string): unknown }).__oafAgentModel("Invoice reader"))).toMatchObject({ model_name: "model-1" });
});

test("from a template: only agent templates are listed, and one that needs a name is made here", async ({ page }) => {
  await visit(page, "/agents", "&theme=light");
  await page.locator("#main").getByRole("button", { name: "New agent" }).click();
  await modal(page).getByRole("radio", { name: "From a template" }).check();
  await nameBox(page).fill("Policy answers");
  const templates = modal(page).getByRole("group", { name: "Template" });
  await templates.getByRole("radio", { name: "Answers from my documents" }).check();
  await modal(page).getByRole("button", { name: "Create from template" }).click();
  await expect(page).toHaveURL(/\/agents\/agt_\d+\?tab=edit$/);
  await expect(page.getByRole("heading", { level: 1, name: "Policy answers" })).toBeVisible();

  // A workflow template belongs to New workflow (mockup new-agent.html).
  await openFromList(page);
  await modal(page).getByRole("radio", { name: "From a template" }).check();
  const listed = modal(page).getByRole("group", { name: "Template" });
  await expect(listed.getByRole("radio", { name: "Answers from my documents" })).toBeVisible();
  await expect(listed.getByRole("radio")).toHaveCount(1);
});

test("copy an agent copies a draft too, under the name given", async ({ page }) => {
  await visit(page, "/agents", "&chat_agent&theme=light");
  await page.locator("#main").getByRole("button", { name: "New agent" }).click();
  await modal(page).getByRole("radio", { name: "Copy an agent" }).check();
  const from = modal(page).getByRole("group", { name: "Agent to copy" });
  await from.getByRole("searchbox", { name: "Search agents" }).fill("Support");
  await from.getByRole("radio", { name: "Support bot" }).check();
  await expect(nameBox(page)).toHaveValue("Support bot (copy)");
  await modal(page).getByRole("button", { name: "Copy as a draft" }).click();
  await expect(page).toHaveURL(/\/agents\/agt_\d+\?tab=edit$/);
  await expect(page.getByRole("heading", { level: 1, name: "Support bot (copy)" })).toBeVisible();

  // The copy is a draft, and a draft can be copied in turn.
  await openFromList(page);
  await modal(page).getByRole("radio", { name: "Copy an agent" }).check();
  const draft = modal(page).getByRole("group", { name: "Agent to copy" }).getByRole("radio", { name: "Support bot (copy)" });
  await expect(draft).toHaveAccessibleDescription("Draft");
  await draft.check();
  await nameBox(page).fill("Support bot, second copy");
  await modal(page).getByRole("button", { name: "Copy as a draft" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Support bot, second copy" })).toBeVisible();
});

test("Home's Build this opens New agent with a short name from the suggestion and its description", async ({ page }) => {
  await visit(page, "/", "&assistant=ready&onboarded&suggestion=agent&agent_builder&theme=light");
  await page.locator("#main").getByRole("button", { name: "Build this" }).click();
  // A short name from the suggestion's sentence (oaf-ui#141, A14), not the sentence itself.
  await expect(nameBox(page)).toHaveValue("Agent: refund questions");
  await expect(descriptionBox(page)).toHaveValue("Build an agent that answers questions about our refund policy.");
  await expect(modal(page).getByRole("radio", { name: "With the assistant" })).toBeChecked();
  // Cancel sends nothing and leaves the suggestion offered.
  await modal(page).getByRole("button", { name: "Cancel" }).click();
  await expect(modal(page)).toHaveCount(0);
  await expect(page.locator("#main").getByRole("button", { name: "Build this" })).toBeFocused();
  await page.locator("#main").getByRole("button", { name: "Build this" }).click();
  await modal(page).getByRole("button", { name: "Start with the assistant" }).click();
  await expect(page).toHaveURL(/\/agents\/build\/asc_/);
  await expect(page.locator("#main")).toContainText("Build an agent that answers questions about our refund policy.");
});

test("the retired /agents/new opens the agents list with New agent open, at /agents", async ({ page }) => {
  await visit(page, "/agents/new", "&theme=light");
  await expect(modal(page)).toBeVisible();
  await expect(page).toHaveURL(/\/agents$/);
  // The list is behind it (hidden from assistive tech while the modal is open).
  await expect(page.locator("#main h1")).toHaveText("Agents");
  await page.keyboard.press("Escape");
  await expect(modal(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/agents$/);
});

test("without a model, the assistant waits for one and the rest still creates a draft", async ({ page }) => {
  await visit(page, "/agents", "&theme=light");
  await page.locator("#main").getByRole("button", { name: "New agent" }).click();
  await expect(modal(page).getByText("No model is available in this workspace")).toBeVisible();
  await expect(modal(page).getByRole("radio", { name: "With the assistant" })).toBeDisabled();
  await expect(modal(page).getByRole("radio", { name: "With the assistant" })).toHaveAccessibleDescription("Needs a model.");
  await expect(modal(page).getByRole("radio", { name: "Blank" })).toBeChecked();
  await modal(page).getByRole("link", { name: "Connect a provider" }).click();
  await expect(page).toHaveURL(/\/connections$/);
});

test("the modal works from the keyboard alone, and focus goes back to the opener", async ({ page }) => {
  await visit(page, "/agents", "&assistant=ready&theme=light");
  const opener = page.locator("#main").getByRole("button", { name: "New agent" });
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(nameBox(page)).toBeFocused();
  await page.keyboard.type("Keyboard agent");
  await page.keyboard.press("Tab");
  await expect(descriptionBox(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(modal(page).getByRole("radio", { name: "With the assistant" })).toBeFocused();
  // Arrows move the choice within the group, and the primary follows it.
  await page.keyboard.press("ArrowDown");
  await expect(modal(page).getByRole("radio", { name: "Blank" })).toBeChecked();
  await expect(modal(page).getByRole("button", { name: "Create draft" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(modal(page)).toHaveCount(0);
  await expect(opener).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(nameBox(page)).toBeFocused();
  await page.keyboard.type("Keyboard agent");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/agents\/agt_\d+\?tab=edit$/);
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (New agent, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    const scan = async (label: string) => {
      await inTheme(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} ${label}`).toEqual([]);
    };
    await visit(page, "/agents", `&assistant=ready&chat_agent&theme=${theme}`);
    await page.locator("#main").getByRole("button", { name: "New agent" }).click();
    await expect(modal(page).getByText(/Uses the workspace's default model/)).toBeVisible();
    await scan("with the assistant");

    await modal(page).getByRole("button", { name: "Start with the assistant" }).click();
    await expect(nameBox(page)).toHaveAttribute("aria-invalid", "true");
    await scan("name missing");

    await nameBox(page).fill("x".repeat(110));
    await modal(page).getByRole("radio", { name: "From a template" }).check();
    await expect(modal(page).getByRole("group", { name: "Template" }).getByRole("radio").first()).toBeVisible();
    await scan("from a template, near the name limit");

    await modal(page).getByRole("radio", { name: "Copy an agent" }).check();
    await expect(modal(page).getByRole("radio", { name: "Support bot" })).toBeVisible();
    await scan("copy an agent");

    // No model: the banner and the disabled assistant.
    await visit(page, "/agents", `&theme=${theme}`);
    await page.locator("#main").getByRole("button", { name: "New agent" }).click();
    await expect(modal(page).getByText("No model is available in this workspace")).toBeVisible();
    await scan("no model");
  });
}

test("on a phone the modal is a bottom sheet that fits the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page, "/agents", "&assistant=ready&theme=light");
  await page.locator("#main").getByRole("button", { name: "New agent" }).click();
  await settled(page);
  const box = await modal(page).boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.width).toBeLessThanOrEqual(390);
  expect(Math.round(box!.y + box!.height)).toBe(844);
  const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: window.innerWidth }));
  expect(widths.page).toBeLessThanOrEqual(widths.screen);
});

// The ds's one phone breakpoint (oaf-ui#133): a bottom sheet below 600 px, hung from the top from 600 up.
test("from 600 px the modal hangs from the top; at 599 it is a bottom sheet", async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 900 });
  await visit(page, "/agents", "&assistant=ready&theme=light");
  await page.locator("#main").getByRole("button", { name: "New agent" }).click();
  await settled(page);
  const hung = await modal(page).boundingBox();
  expect(Math.round(hung!.y)).toBe(48);
  expect(Math.round(hung!.y + hung!.height)).toBeLessThan(900);
  await page.setViewportSize({ width: 599, height: 900 });
  await settled(page);
  const sheet = await modal(page).boundingBox();
  expect(Math.round(sheet!.y + sheet!.height)).toBe(900);
  expect(Math.round(sheet!.width)).toBe(599);
});

// Round 2: header and footer stay put and only the body scrolls, so the primary action is always
// fully on screen, in the two longest states, on a laptop, a small laptop and a phone.
for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [390, 844],
] as const) {
  test(`the primary action stays fully on screen with templates and copies listed (${width}x${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await visit(page, "/agents", "&assistant=ready&chat_agent&theme=light");
    await page.locator("#main").getByRole("button", { name: "New agent" }).click();
    await nameBox(page).fill("x".repeat(110));
    const body = modal(page).getByTestId("new-agent-body");

    await modal(page).getByRole("radio", { name: "From a template" }).check();
    await expect(modal(page).getByRole("group", { name: "Template" }).getByRole("radio").first()).toBeVisible();
    await settled(page);
    const primary = modal(page).getByRole("button", { name: "Create from template" });
    await expect(primary).toBeInViewport({ ratio: 1 });
    await expect(modal(page).getByRole("button", { name: "Close" })).toBeInViewport({ ratio: 1 });
    // A choice that is missing is said under the list, scrolled into view inside the body.
    await primary.click();
    await expect(modal(page).getByText("Choose a template.")).toBeInViewport({ ratio: 1 });

    await modal(page).getByRole("radio", { name: "Copy an agent" }).check();
    await expect(modal(page).getByRole("radio", { name: "Support bot" })).toBeVisible();
    await settled(page);
    const copy = modal(page).getByRole("button", { name: "Copy as a draft" });
    await expect(copy).toBeInViewport({ ratio: 1 });
    await copy.click();
    await expect(modal(page).getByText("Choose the agent to copy.")).toBeInViewport({ ratio: 1 });
    await expect(copy).toBeInViewport({ ratio: 1 });

    // The body is the one scroll container, and it is reachable from the keyboard.
    await expect(body).toHaveAttribute("tabindex", "0");
    const scrolls = await body.evaluate((el) => el.scrollHeight > el.clientHeight);
    if (scrolls) {
      await body.evaluate((el) => el.scrollTo(0, 0));
      await expect(copy).toBeInViewport({ ratio: 1 });
    }
  });
}
