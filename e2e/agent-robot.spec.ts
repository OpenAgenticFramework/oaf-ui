// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Choosing an agent's robot (robot seeds, glue M06 amendment OpenAgenticFramework#240): New agent shows the robot the
 * agent will have, with Another robot and Back to the previous one, and makes the agent with it; the agent's Picture
 * field changes it, and its head follows; a robot another agent took just before is replaced, and the page says so.
 * Against `FakeApi` through the gallery, with axe in both themes.
 */
import { expect, test, type Locator, type Page } from "./fixtures";
import { axe, openSection, settled } from "./helpers";

const FIRST_PAINT_MS = 15_000;

const gallery = (page: Page, path: string, theme: "light" | "dark" = "light") =>
  page.goto(`/ds-gallery.html?screens&chat_agent&theme=${theme}&at=${encodeURIComponent(path)}`);

/** Whether the points 20 px above and below the control's centre still reach it (its 44 px hit region). */
const reaches = (control: Locator) =>
  control.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const at = (dy: number) => el.contains(document.elementFromPoint(x, y + dy));
    return { up: at(-20), down: at(20) };
  });

const shownSeed = (page: Page) => page.getByTestId("robot-row-robot").getAttribute("data-seed");

/** What a robot is drawn from: its colour and every path (the same at 32 and 48 px, both full drawings). */
const drawing = (avatar: Locator) =>
  avatar.evaluate((el) => [el.getAttribute("data-hue"), ...Array.from(el.querySelectorAll("path"), (p) => p.getAttribute("d"))].join("|"));

for (const theme of ["light", "dark"] as const) {
  test(`New agent: the robot row changes the robot, walks back, and the agent is made with it (${theme})`, async ({ page }) => {
    await gallery(page, "/agents?new=1", theme);
    const dialog = page.getByRole("dialog", { name: "New agent" });
    await expect(dialog).toBeVisible({ timeout: FIRST_PAINT_MS });
    await dialog.getByRole("radio", { name: "Blank" }).check();
    const row = dialog.getByRole("group", { name: "Robot" });
    await expect(page.getByTestId("robot-row-robot").getByTestId("agent-avatar")).toBeVisible();
    await expect(page.getByTestId("robot-row-robot")).not.toHaveAttribute("data-seed", "");
    const first = await shownSeed(page);
    const another = row.getByRole("button", { name: "Another robot" });
    // A 44 px hit region, whatever its drawn size: 20 px above and below its centre still reach it.
    expect(await reaches(another)).toEqual({ up: true, down: true });
    await another.click();
    await expect(another).toBeFocused();
    const second = await shownSeed(page);
    expect(second).not.toBe(first);
    await expect(row.getByText("Before:")).toBeVisible();
    expect(await reaches(row.getByRole("button", { name: "Back to the previous one" }))).toEqual({ up: true, down: true });
    await settled(page);
    expect(await axe(page), `new agent ${theme}`).toEqual([]);
    await row.getByRole("button", { name: "Back to the previous one" }).click();
    expect(await shownSeed(page)).toBe(first);
    // Back went away with the first robot: focus is on Another robot.
    await expect(another).toBeFocused();
    await another.click();
    const chosen = await shownSeed(page);
    const drawn = await drawing(page.getByTestId("robot-row-robot").getByTestId("agent-avatar"));

    await dialog.getByRole("textbox", { name: /^Name/ }).fill("Invoice reader");
    await dialog.getByRole("button", { name: "Create draft" }).click();
    const head = page.locator(".oaf-panel-head").getByTestId("agent-avatar");
    await expect(head).toBeVisible({ timeout: FIRST_PAINT_MS });
    // The same robot as the one chosen.
    expect(await drawing(head)).toBe(drawn);
    expect(chosen).toMatch(/^rbt_/);
  });

  test(`the Picture field changes the robot, the head follows, and Use a picture… is offered (${theme})`, async ({ page }) => {
    await gallery(page, "/agents", theme);
    await page.locator("#main").getByRole("link", { name: "Draft helper", exact: true }).click();
    await openSection(page, "Configuration");
    const field = page.getByTestId("agent-picture-field");
    await expect(field.getByRole("button", { name: "Use a picture…" })).toBeVisible({ timeout: FIRST_PAINT_MS });
    const head = page.locator(".oaf-panel-head").getByTestId("agent-avatar");
    const before = await drawing(head);
    await field.getByRole("button", { name: "Another robot" }).click();
    await expect(field.getByText("Before:")).toBeVisible();
    // Autosave writes it; the head draws the saved robot.
    await expect.poll(() => drawing(head), { timeout: FIRST_PAINT_MS }).not.toBe(before);
    expect(await drawing(head)).toBe(await drawing(field.getByTestId("robot-row-robot").getByTestId("agent-avatar")));
    await settled(page);
    expect(await axe(page), `picture field ${theme}`).toEqual([]);
  });
}

test("a robot another agent took just before: the free one saved shows, with the note, no border", async ({ page }) => {
  await gallery(page, "/agents");
  await page.locator("#main").getByRole("link", { name: "Draft helper", exact: true }).click();
  await openSection(page, "Configuration");
  const field = page.getByTestId("agent-picture-field");
  const another = field.getByRole("button", { name: "Another robot" });
  await expect(another).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.evaluate(() => (window as unknown as { __oafTakeNextRobot(): void }).__oafTakeNextRobot());
  await another.click();
  const sent = await shownSeed(page);
  const note = field.getByTestId("robot-taken");
  await expect(note).toHaveText("Another agent took that robot just before. This free one was saved instead.", { timeout: FIRST_PAINT_MS });
  expect(await shownSeed(page)).not.toBe(sent);
  // Icon and words in the normal text colour: no border, no stripe.
  const style = await note.evaluate((el) => {
    const s = getComputedStyle(el);
    return { border: s.borderTopWidth + s.borderLeftWidth, inline: s.borderInlineStartWidth };
  });
  expect(style).toEqual({ border: "0px0px", inline: "0px" });
  await settled(page);
  expect(await axe(page)).toEqual([]);
});
