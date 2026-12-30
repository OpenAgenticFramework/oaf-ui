// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Choosing an agent's robot (robot seeds, glue M06 amendment OpenAgenticFramework#240): New agent shows the robot the
 * agent will have, with Another robot and Back to the previous one, and makes the agent with it; the agent's Picture
 * field changes it, and its head follows; a robot another agent took just before is replaced, and the page says so.
 * Against `FakeApi` through the gallery, with axe in both themes.
 */
import { expect, test, type Locator, type Page } from "./fixtures";
import { axe, openSection, settled, withoutHitRegions } from "./helpers";

const FIRST_PAINT_MS = 15_000;

const gallery = (page: Page, path: string, theme: "light" | "dark" = "light") =>
  page.goto(`/ds-gallery.html?screens&chat_agent&theme=${theme}&at=${encodeURIComponent(path)}`);

/** Whether the points 20 px above and below the control's centre still reach it (its 44 px hit region). */
const reaches = (control: Locator) =>
  control.evaluate((el) => {
    // In view first: off screen, no point reaches anything.
    el.scrollIntoView({ block: "center" });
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
  const before = await shownSeed(page);
  await page.evaluate(() => (window as unknown as { __oafTakeNextRobot(): void }).__oafTakeNextRobot());
  await another.click();
  const note = field.getByTestId("robot-taken");
  await expect(note).toHaveText("Another agent took that robot just before. This free one was saved instead.", { timeout: FIRST_PAINT_MS });
  // The free robot saved shows (not the one before). Said in one place: the field the person is in, not the head
  // again (the head says it on arrival, after a create or a copy).
  expect(await shownSeed(page)).not.toBe(before);
  await expect(page.locator(".oaf-panel-head").getByTestId("robot-taken")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Another agent took that robot just before." })).toHaveCount(1);
  // Icon and words in the normal text colour: no border, no stripe.
  const style = await note.evaluate((el) => {
    const s = getComputedStyle(el);
    return { border: s.borderTopWidth + s.borderLeftWidth, inline: s.borderInlineStartWidth };
  });
  expect(style).toEqual({ border: "0px0px", inline: "0px" });
  await settled(page);
  expect(await axe(page)).toEqual([]);
});

/**
 * The 44 px regions of the buttons in one actions row: each centred on its button. Two regions overlap when they
 * cross on both axes; wrapped rows sit 8 px apart (36 px buttons, TOKENS.md "Sizes"), so theirs touch at most.
 */
const actionsLayout = (actions: Locator) =>
  actions.evaluate((row) => {
    const boxes = Array.from(row.querySelectorAll(":scope > button"), (b) => b.getBoundingClientRect());
    const region = (r: DOMRect) => {
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const w = Math.max(44, r.width) / 2;
      const h = Math.max(44, r.height) / 2;
      return { left: cx - w, right: cx + w, top: cy - h, bottom: cy + h };
    };
    let overlap = 0;
    let rowGap = Infinity;
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = region(boxes[i]);
        const b = region(boxes[j]);
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 0.5 && y > 0.5) overlap += 1;
        if (boxes[j].top >= boxes[i].bottom) rowGap = Math.min(rowGap, boxes[j].top - boxes[i].bottom);
      }
    return { buttons: boxes.length, overlap, wrapped: rowGap !== Infinity, rowGap: rowGap === Infinity ? null : Math.round(rowGap) };
  });

test("the Picture field's actions keep 44 px regions apart, wrapped at 390 px, in both states", async ({ page }) => {
  await gallery(page, "/agents");
  await page.locator("#main").getByRole("link", { name: "Draft helper", exact: true }).click();
  await openSection(page, "Configuration");
  const field = page.getByTestId("agent-picture-field");
  const another = field.getByRole("button", { name: "Another robot" });
  await expect(another).toBeVisible({ timeout: FIRST_PAINT_MS });
  // Opened wide (the Edit list), then narrowed to a phone: the panel becomes the sheet with the field in it.
  await page.setViewportSize({ width: 390, height: 1700 });
  await expect(another).toBeVisible();
  // 200 % text: the actions wrap.
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  const robotActions = another.locator("..");
  const robotLayout = await actionsLayout(robotActions);
  expect(robotLayout.overlap).toBe(0);
  if (robotLayout.wrapped) expect(robotLayout.rowGap).toBeGreaterThanOrEqual(8);
  expect(await reaches(field.getByRole("button", { name: "Use a picture…" }))).toEqual({ up: true, down: true });
  // The picture state: Change picture… and Remove the picture.
  await field.getByTestId("agent-picture-input").setInputFiles({ name: "face.png", mimeType: "image/png", buffer: Buffer.from("png") });
  const change = field.getByRole("button", { name: "Change picture…" });
  await expect(change).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(change).toBeFocused();
  const pictureLayout = await actionsLayout(change.locator(".."));
  expect(pictureLayout.buttons).toBe(2);
  expect(pictureLayout.overlap).toBe(0);
  if (pictureLayout.wrapped) expect(pictureLayout.rowGap).toBeGreaterThanOrEqual(8);
  expect(await reaches(field.getByRole("button", { name: "Remove the picture" }))).toEqual({ up: true, down: true });
});

for (const theme of ["light", "dark"] as const) {
  test(`at 390 px and 200 % text the robot row stacks and Back grows with its words (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gallery(page, "/agents?new=1", theme);
    const dialog = page.getByRole("dialog", { name: "New agent" });
    await expect(dialog).toBeVisible({ timeout: FIRST_PAINT_MS });
    await dialog.getByRole("radio", { name: "Blank" }).check();
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    const row = dialog.getByRole("group", { name: "Robot" });
    await expect(page.getByTestId("robot-row-robot")).not.toHaveAttribute("data-seed", "");
    await row.getByRole("button", { name: "Another robot" }).click();
    const back = row.getByRole("button", { name: "Back to the previous one" });
    await expect(back).toBeVisible();
    const fit = await withoutHitRegions(page, () =>
      row.evaluate((el) => {
        const button = el.querySelector<HTMLElement>('[data-robot-action="previous"]')!;
        return {
          // Nothing of the row is cut or pushed sideways.
          rowOverflow: el.scrollWidth - el.clientWidth,
          buttonClipped: button.scrollHeight - button.clientHeight,
          buttonOverflow: button.scrollWidth - button.clientWidth,
          inside: button.getBoundingClientRect().right <= el.getBoundingClientRect().right + 0.5,
        };
      }),
    );
    expect(fit).toEqual({ rowOverflow: 0, buttonClipped: 0, buttonOverflow: 0, inside: true });
    await settled(page);
    expect(await axe(page), `robot row 200% ${theme}`).toEqual([]);
  });
}
