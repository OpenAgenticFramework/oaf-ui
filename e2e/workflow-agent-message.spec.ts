// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A new agent step's message is mapped on the connection that leads to it (oaf-ui#380), in a browser over the
 * gallery's FakeApi (`?agent_message`: "Daily digest", a schedule `daily` into the agent step `summarize`, whose
 * connection maps nothing):
 * - the step's panel says what is missing in its own words and opens that connection;
 * - the connection says what the step needs and adds the `task` field, its value focused; back returns to the step;
 * - the canvas marks that connection, and the mark opens it.
 * In English and Spanish, with axe on the step and the connection.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, settled } from "./helpers";

const FIRST_PAINT_MS = 15_000;

async function openDigest(page: Page, lang: "en" | "es", list: string, theme: "light" | "dark" = "light") {
  await page.goto(`/ds-gallery.html?screens&agent_message&lang=${lang}&theme=${theme}&at=${encodeURIComponent("/workflows")}`);
  await expect(page.getByRole("heading", { level: 1, name: list })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await page.locator("#main").getByRole("link", { name: "Daily digest", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Daily digest" })).toBeVisible({ timeout: FIRST_PAINT_MS });
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved", { timeout: FIRST_PAINT_MS });
}

const WORDS = {
  en: {
    list: "Workflows",
    viewAsList: "View as list",
    openStep: "Open step summarize",
    problem: 'This agent step has no message yet. It comes from the connection that leads to it: map a field named "task" there.',
    open: "Open the connection from daily",
    needs: 'summarize needs its message: add a field named "task" with what the agent should read.',
    add: "Add the task field",
    value: "Value of task",
    back: "Back to summarize",
    connectionTitle: /^Connection daily/,
    mark: "Problem on the connection daily → summarize: open it",
  },
  es: {
    list: "Flujos de trabajo",
    viewAsList: "Ver como lista",
    openStep: "Abrir paso summarize",
    problem: 'Este paso de agente aún no tiene mensaje. Llega por la conexión que entra a él: asigna ahí un campo llamado "task".',
    open: "Abrir la conexión desde daily",
    needs: 'summarize necesita su mensaje: añade un campo llamado "task" con lo que el agente debe leer.',
    add: "Añadir el campo task",
    value: "Valor de task",
    back: "Volver a summarize",
    connectionTitle: /^Conexión daily/,
    mark: "Problema en la conexión daily → summarize: abrirla",
  },
} as const;

for (const lang of ["en", "es"] as const) {
  const w = WORDS[lang];

  test(`${lang}: the step points to its connection, which adds the task field; back returns to the step`, async ({ page }) => {
    await openDigest(page, lang, w.list);
    await page.getByRole("switch", { name: w.viewAsList }).check();
    await page.getByRole("button", { name: w.openStep }).first().click();
    const step = page.getByTestId("edit-step");
    await expect(step.getByText(w.problem)).toBeVisible();
    await settled(page);
    expect(await axe(page, '[data-testid="edit-step"]')).toEqual([]);

    await step.getByRole("button", { name: w.open }).click();
    const connection = page.getByTestId("edit-connection");
    await expect(connection.getByTestId("mapping-needs")).toContainText(w.needs);
    await expect(connection.getByRole("heading", { level: 2, name: w.connectionTitle })).toBeFocused();
    await settled(page);
    expect(await axe(page, '[data-testid="edit-connection"]')).toEqual([]);

    await connection.getByRole("button", { name: w.add }).click();
    await expect(connection.getByLabel(w.value)).toBeFocused();
    await connection.getByLabel(w.value).fill("{{ item.slot }}");
    await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "saved");
    // The save no longer reports the missing message: the words go from the connection.
    await expect(connection.getByTestId("mapping-needs")).toHaveCount(0);

    await connection.getByRole("button", { name: w.back }).click();
    await expect(page.getByTestId("edit-step").getByRole("heading", { level: 2, name: /^summarize/ })).toBeFocused();
    await expect(page.getByTestId("edit-step").getByText(w.problem)).toHaveCount(0);
    await expect(page.getByTestId("step-message-sources")).toBeVisible();
  });
}

test("the canvas marks the connection with the problem, and the mark opens it", async ({ page }) => {
  await openDigest(page, "en", WORDS.en.list, "dark");
  const mark = page.getByRole("button", { name: WORDS.en.mark });
  await expect(mark).toBeVisible();
  // At least 28 px drawn; its hit region is 44 px (canvas.css).
  const box = (await mark.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(28);
  await mark.click();
  await expect(page.getByTestId("edit-connection").getByTestId("mapping-needs")).toContainText(WORDS.en.needs);
  // Opened from the canvas, back is "Back to Edit", not to a step.
  await expect(page.getByTestId("edit-connection").getByRole("button", { name: "Back to Edit" })).toBeVisible();
});
