// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The builder panel reflows at 200 % text on a phone (oaf-ui#467, WCAG 1.4.10): in the agent and the workflow
 * builder, in English and Spanish, the lines under the message box (the "build and publish without asking"
 * switch with its state, and the Enter hint) wrap inside the panel, so the panel never scrolls sideways and
 * the chat stays whole. At 390 px with Spanish at 200 % both lines ran about 80 px past a 326 px panel.
 *
 * jsdom draws no layout, so this is measured here, against `FakeApi` through the development harness.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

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
    test(`${kind} builder at 390 px and 200 % text (${lang}): the panel never scrolls sideways`, async ({ page }, info) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: 390, height: 844 });
      await startBuild(page, kind, lang);
      const panel = page.getByRole("region", { name: WORDS[lang].panel });
      await expect(panel.getByTestId("approval-card")).toHaveCount(1, { timeout: 15_000 });
      await panel.getByRole("button", { name: WORDS[lang].open }).click();
      await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
      const view = panel.locator(".oaf-panel-view:not([hidden])");
      const lines = [panel.getByTestId("build-switch").locator("xpath=ancestor::label[1]"), panel.locator("[data-composer] .text-caption")];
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
      const path = info.outputPath(`builder-reflow-${kind}-${lang}.png`);
      await page.screenshot({ path });
      await info.attach(`builder-reflow-${kind}-${lang}`, { path, contentType: "image/png" });
      // For review only: the same width on a taller screen, so the sheet shows the whole box and the lines under it.
      await page.setViewportSize({ width: 390, height: 1800 });
      await lines[0].evaluate((el) => el.scrollIntoView({ block: "end" }));
      const composer = info.outputPath(`builder-reflow-${kind}-${lang}-composer.png`);
      await page.screenshot({ path: composer });
      await info.attach(`builder-reflow-${kind}-${lang}-composer`, { path: composer, contentType: "image/png" });
    });
  }
}
