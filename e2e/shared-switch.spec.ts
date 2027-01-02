// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Every screen's switch is the shared one (oaf-ui#466): the words first, the drawn Switch at the row's end. jsdom
 * draws no layout or system colours, so two things are measured here, against `FakeApi` through the development
 * harness: in forced colours the state still shows on a screen's switch (the old native checkbox had no knob), and in
 * the builder the switch has its own row under Send (P4), where it sat beside Send before.
 */
import { expect, test } from "./fixtures";

const HARNESS = "/ds-gallery.html";

test("in forced colours a screen's switch still shows whether it is on (workspace settings)", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&theme=light&role=admin&lang=en&at=${encodeURIComponent("/settings/security")}`);
  const toggle = page.getByRole("switch", { name: "Let the assistant act without asking" });
  await expect(toggle).toBeEnabled({ timeout: 15_000 });
  const look = () =>
    toggle.evaluate((input) => {
      const track = input.parentElement!.querySelector(".oaf-switch__track")!;
      const knob = track.querySelector(".oaf-switch__knob")!;
      return { track: getComputedStyle(track).backgroundColor, knob: getComputedStyle(knob).backgroundColor, at: knob.getBoundingClientRect().left - track.getBoundingClientRect().left };
    });
  const off = await look();
  // The words toggle it too; turning it on asks first.
  await page.getByText("Let the assistant act without asking", { exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Turn on" }).click();
  await expect(toggle).toBeChecked();
  const on = await look();
  expect(on.track).not.toEqual(off.track);
  expect(on.knob).not.toEqual(off.knob);
  expect(on.knob).not.toEqual(on.track);
  expect(off.knob).not.toEqual(off.track);
  expect(on.at).toBeGreaterThan(off.at);
});

test("in the builder the switch has its own row under Send, with no on or off words", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&workflow_builder&theme=light&lang=en&at=${encodeURIComponent("/workflows/build")}`);
  const modal = page.getByRole("dialog", { name: "New workflow" });
  await expect(modal.getByRole("radio", { name: "With the assistant" })).toBeChecked({ timeout: 15_000 });
  await modal.getByLabel(/^Describe the workflow in one sentence/).fill("Answer open support tickets that arrive on a webhook.");
  await modal.getByRole("button", { name: "Start with the assistant" }).click();
  const panel = page.getByRole("region", { name: "Builder panel" });
  await expect(panel.getByTestId("approval-card")).toHaveCount(1, { timeout: 15_000 });
  const toggle = panel.getByRole("switch", { name: "Build and publish without asking" });
  await expect(toggle).toBeVisible();
  const row = toggle.locator("xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' oaf-switch-row ')][1]");
  const send = panel.locator("[data-composer]").getByRole("button", { name: "Send" });
  const [rowBox, sendBox] = [(await row.boundingBox())!, (await send.boundingBox())!];
  expect(rowBox.y, "the switch row starts below Send").toBeGreaterThanOrEqual(sendBox.y + sendBox.height - 0.5);
  // Words first, the switch at the row's end.
  const words = (await row.locator(".oaf-switch-row__text").boundingBox())!;
  expect((await toggle.boundingBox())!.x).toBeGreaterThan(words.x);
  await expect(row).not.toContainText("(off)");
});

// Review 472 P2-1: a switch disabled for good (closed conversation, a setting that did not load) looks unavailable:
// disabled fills and muted words, no progress cursor; only a switch whose change is saving keeps its colour and shows
// the progress cursor. In every theme and contrast mode, the muted words stay readable.
for (const [theme, contrast] of [["light", "no-preference"], ["dark", "no-preference"], ["light", "more"], ["dark", "more"]] as const) {
  test(`an unavailable switch is dimmed, a saving one is busy (${theme}, contrast ${contrast})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, contrast });
    await page.goto(`/ds-gallery.html?theme=${theme}`);
    const rows = page.getByTestId("switch-rows");
    await expect(rows).toBeVisible({ timeout: 15_000 });
    const look = (name: string) =>
      rows.getByRole("switch", { name }).evaluate((input) => {
        const track = input.parentElement!.querySelector(".oaf-switch__track")!;
        const words = input.closest(".oaf-switch-row")!.querySelector(".oaf-switch-row__text")!;
        const rgb = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        const lum = ([r, g, b]: number[]) => [r, g, b].map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
        const bg = getComputedStyle(input.closest("section")!).backgroundColor;
        const [a, b] = [lum(rgb(getComputedStyle(words).color)), lum(rgb(bg))];
        return {
          track: getComputedStyle(track).backgroundColor,
          words: getComputedStyle(words).color,
          cursor: getComputedStyle(input).cursor,
          contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
        };
      });
    const [available, saving, off, on] = [await look("Only send email"), await look("Saving a change"), await look("Unavailable, off"), await look("Unavailable, on")];
    // Saving keeps the available look (an on switch, the accent) and shows progress.
    expect(saving.track).toEqual(available.track);
    expect(saving.words).toEqual(available.words);
    expect(saving.cursor).toBe("progress");
    // Unavailable: not the accent, muted words, no progress cursor; on and off still differ.
    expect(on.track).not.toEqual(available.track);
    expect(on.track).not.toEqual(off.track);
    expect(off.words).not.toEqual(available.words);
    expect(off.cursor).toBe("not-allowed");
    expect(on.cursor).toBe("not-allowed");
    expect(off.contrast, "the dimmed words stay readable").toBeGreaterThanOrEqual(4.5);
  });
}
