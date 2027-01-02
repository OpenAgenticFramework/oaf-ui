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
    diagram: "Diagram",
    openStep: "Open step summarize",
    problem: 'This agent step has no message yet. It comes from the connection that leads to it: map a field named "task" there.',
    open: "Open the connection from daily",
    needs: 'summarize needs its message: add a field named "task" with what the agent should read.',
    add: "Add the task field",
    value: "Value of task",
    back: "Back to summarize",
    connectionTitle: /^Connection daily/,
    mark: "Problem on the connection from daily to summarize: open it",
  },
  es: {
    list: "Flujos de trabajo",
    viewAsList: "Ver como lista",
    diagram: "Diagrama",
    openStep: "Abrir paso summarize",
    problem: 'Este paso de agente aún no tiene mensaje. Llega por la conexión que entra a él: asigna ahí un campo llamado "task".',
    open: "Abrir la conexión desde daily",
    needs: 'summarize necesita su mensaje: añade un campo llamado "task" con lo que el agente debe leer.',
    add: "Añadir el campo task",
    value: "Valor de task",
    back: "Volver a summarize",
    connectionTitle: /^Conexión daily/,
    mark: "Problema en la conexión de daily a summarize: abrirla",
  },
} as const;

for (const lang of ["en", "es"] as const) {
  const w = WORDS[lang];

  test(`${lang}: the step points to its connection, which adds the task field; back returns to the step`, async ({ page }) => {
    await openDigest(page, lang, w.list);
    await page.getByRole("radio", { name: w.viewAsList }).check({ force: true });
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
    // Opened from the step, the connection is drawn selected on the canvas too (review of #435, F3).
    await page.getByRole("radio", { name: w.diagram }).check({ force: true });
    await expect(page.locator(".react-flow__edge.selected")).toHaveCount(1);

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
  // The keyboard opens it too (review of #435, F11).
  await page.getByTestId("edit-connection").getByRole("button", { name: "Back to Edit" }).click();
  await mark.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("edit-connection").getByTestId("mapping-needs")).toContainText(WORDS.en.needs);
});

// At 320 px with 200 % text the problem's buttons wrap inside the panel, in both languages (review of #435, F2).
for (const lang of ["en", "es"] as const) {
  const w = WORDS[lang];
  test(`${lang}: at 320 px and 200 % text the step's and the connection's buttons stay inside the panel`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await openDigest(page, lang, w.list);
    // The step is opened at the default size: at 200 % the sheet's head covers the list on this screen (a known,
    // separate limit of the phone sheet), and what is checked here is the panel's own buttons.
    await page.getByRole("radio", { name: w.viewAsList }).check({ force: true });
    await page.getByRole("button", { name: w.openStep }).first().click();
    await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
    // Measured from the layout, not the screen: at this size the sheet's own head leaves the panel no visible
    // room (a separate, older limit), but the panel's width is the one its content must fit.
    const inside = async (button: ReturnType<Page["getByRole"]>, panel: string) => {
      const fit = await button.evaluate((b, sel) => {
        const p = b.closest(sel)!.getBoundingClientRect();
        const r = b.getBoundingClientRect();
        return { left: r.left >= p.left - 1, right: r.right <= p.right + 1, screen: r.right <= 320 + 1, wraps: b.scrollWidth <= b.clientWidth + 1 };
      }, panel);
      expect(fit).toEqual({ left: true, right: true, screen: true, wraps: true });
      // Lines break between words, never inside one (review of #435, N3): each word sits on one line.
      const split = await button.evaluate((b) => {
        const broken: string[] = [];
        const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          for (const m of (n.textContent ?? "").matchAll(/\S+/g)) {
            const r = document.createRange();
            r.setStart(n, m.index);
            r.setEnd(n, m.index + m[0].length);
            if (new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size > 1) broken.push(m[0]);
          }
        }
        return broken;
      });
      expect(split).toEqual([]);
    };
    const step = page.getByTestId("edit-step");
    await inside(step.getByRole("button", { name: w.open }), '[data-testid="edit-step"]');
    await step.getByRole("button", { name: w.open }).dispatchEvent("click");
    const connection = page.getByTestId("edit-connection");
    await inside(connection.getByRole("button", { name: w.add }), '[data-testid="edit-connection"]');
  });
}
