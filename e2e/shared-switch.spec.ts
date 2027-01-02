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
