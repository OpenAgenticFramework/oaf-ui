// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The builder panel reflows at 200 % text on a phone, at 320 and 390 px (oaf-ui#467, WCAG 1.4.10): in the agent
 * and the workflow builder, in English and Spanish, the lines under the message box (the "build and publish without asking"
 * switch row, and the Enter hint) wrap inside the panel, so the panel never scrolls sideways and
 * the chat stays whole. At 390 px with Spanish at 200 % both lines ran about 80 px past a 326 px panel.
 *
 * jsdom draws no layout, so this is measured here, against `FakeApi` through the development harness.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";
/** The shared switch row the switch sits in (SwitchRow, oaf-ui#466): its words and the switch. */
const ROW = "xpath=ancestor::*[contains(concat(' ', normalize-space(@class), ' '), ' oaf-switch-row ')][1]";
/** A phone, and the narrowest width reflow is measured at (WCAG 1.4.10: 320 CSS px). */
const WIDTHS = [320, 390] as const;

const WORDS = {
  en: {
    newAgent: "New agent",
    name: /^Name/,
    description: /^Short description/,
    newWorkflow: "New workflow",
    withAssistant: "With the assistant",
    describe: /^Describe the workflow in one sentence/,
    start: "Start with the assistant",
    panel: "Builder panel",
    open: "Open Assistant",
    agent: "Answer questions about our refund policy.",
    workflow: "Answer open support tickets that arrive on a webhook.",
  },
  es: {
    newAgent: "Nuevo agente",
    name: /^Nombre/,
    description: /^Descripción corta/,
    newWorkflow: "Nuevo flujo de trabajo",
    withAssistant: "Con el asistente",
    describe: /^Describe el flujo de trabajo en una frase/,
    start: "Empezar con el asistente",
    panel: "Panel del constructor",
    open: "Abrir Asistente",
    agent: "Responde preguntas sobre nuestra política de reembolsos.",
    workflow: "Responde los tickets de soporte que llegan por un webhook.",
  },
} as const;

type Lang = keyof typeof WORDS;

async function startBuild(page: Page, kind: "agent" | "workflow", lang: Lang) {
  const w = WORDS[lang];
  const at = kind === "agent" ? "/agents/build" : "/workflows/build";
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&${kind}_builder&theme=light&lang=${lang}&at=${encodeURIComponent(at)}`);
  if (kind === "agent") {
    const modal = page.getByRole("dialog", { name: w.newAgent });
    await expect(modal).toBeVisible({ timeout: 15_000 });
    await modal.getByRole("textbox", { name: w.name }).fill("Refund answers");
    await modal.getByRole("textbox", { name: w.description }).fill(w.agent);
    await modal.getByRole("button", { name: w.start }).click();
  } else {
    const modal = page.getByRole("dialog", { name: w.newWorkflow });
    await expect(modal.getByRole("radio", { name: w.withAssistant })).toBeChecked({ timeout: 15_000 });
    await modal.getByLabel(w.describe).fill(w.workflow);
    await modal.getByRole("button", { name: w.start }).click();
  }
  await expect(page.getByTestId("builder-canvas")).toBeVisible({ timeout: 15_000 });
}

for (const kind of ["agent", "workflow"] as const) {
  for (const lang of ["en", "es"] as const) {
    for (const width of WIDTHS) {
      test(`${kind} builder at ${width} px and 200 % text (${lang}): the panel never scrolls sideways`, async ({ page }, info) => {
        test.setTimeout(60_000);
        await page.setViewportSize({ width, height: 844 });
        await startBuild(page, kind, lang);
        const panel = page.getByRole("region", { name: WORDS[lang].panel });
        await expect(panel.getByTestId("approval-card")).toHaveCount(1, { timeout: 15_000 });
        await panel.getByRole("button", { name: WORDS[lang].open }).click();
        await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
        const view = panel.locator(".oaf-panel-view:not([hidden])");
        const lines = [panel.getByTestId("build-switch").locator(ROW), panel.locator("[data-composer] .text-caption")];
        for (const line of lines) await expect(line).toBeVisible();

        // The switch row and the hint end inside the panel's view.
        const room = (await view.boundingBox())!;
        for (const [name, line] of [["the switch row", lines[0]], ["the Enter hint", lines[1]]] as const) {
          const box = (await line.boundingBox())!;
          expect(box.x + box.width, `${name} ends inside the panel`).toBeLessThanOrEqual(room.x + room.width + 0.5);
        }
        // Nothing in the view is wider than it, and the page itself does not scroll sideways either.
        const sideways = await view.evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(sideways, "the panel scrolls sideways").toBeLessThanOrEqual(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "the page scrolls sideways").toBeLessThanOrEqual(0);

        // The switch row and the hint, where the person reads them.
        await lines[1].evaluate((el) => el.scrollIntoView({ block: "end" }));
        const path = info.outputPath(`builder-reflow-${kind}-${lang}-${width}.png`);
        await page.screenshot({ path });
        await info.attach(`builder-reflow-${kind}-${lang}-${width}`, { path, contentType: "image/png" });
        // For review only: the same width on a taller screen, so the sheet shows the whole box and the lines under it.
        await page.setViewportSize({ width, height: 1800 });
        await lines[0].evaluate((el) => el.scrollIntoView({ block: "end" }));
        const composer = info.outputPath(`builder-reflow-${kind}-${lang}-${width}-composer.png`);
        await page.screenshot({ path: composer });
        await info.attach(`builder-reflow-${kind}-${lang}-${width}-composer`, { path: composer, contentType: "image/png" });
      });
    }
  }
}

// The workspace "Act without asking" switch in settings had the same row: at 200 % in Spanish it made the whole
// settings page scroll sideways (54 px at 390, 124 px at 320).
for (const lang of ["en", "es"] as const) {
  for (const width of WIDTHS) {
    test(`workspace settings at ${width} px and 200 % text (${lang}): the act-without-asking row wraps`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&theme=light&role=admin&lang=${lang}&at=${encodeURIComponent("/settings/security")}`);
      const toggle = page.getByTestId("yolo-toggle");
      await expect(toggle).toBeVisible({ timeout: 15_000 });
      await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
      const [row, section] = [toggle.locator(ROW), toggle.locator("xpath=ancestor::section[1]")];
      const [box, room] = [(await row.boundingBox())!, (await section.boundingBox())!];
      expect(box.x + box.width, "the switch row ends inside its section").toBeLessThanOrEqual(room.x + room.width + 0.5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), "the page scrolls sideways").toBeLessThanOrEqual(0);

      await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const path = info.outputPath(`settings-reflow-${lang}-${width}.png`);
      await page.screenshot({ path });
      await info.attach(`settings-reflow-${lang}-${width}`, { path, contentType: "image/png" });
    });
  }
}
