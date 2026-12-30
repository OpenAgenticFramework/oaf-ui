// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Model text reads as formatted text, never as raw markdown**, in a real browser over `FakeApi` through
 * the development harness, with `?markdown_answers` (model text in markdown: `src/dev/sampleExplain.ts`).
 *
 * - The assistant's explanation on the agent page (Chat > Explain), in Spanish, as the reported answer:
 *   bold labels, inline code and `- ` items render, no `**` or backtick is left; axe in both themes.
 * - A request's reason on its page and a memory note render the same way.
 * - With `SHOTS_DIR` set, a screenshot of each.
 */
import { mkdirSync } from "node:fs";
import { expect, test, type Locator, type Page } from "./fixtures";
import { axe, inTheme, openSection, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function shot(page: Page, name: string, target?: Locator) {
  const dir = process.env.SHOTS_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  await settled(page);
  if (target) await target.screenshot({ path: `${dir}/${name}.png` });
  else await page.screenshot({ path: `${dir}/${name}.png` });
}

/** No markdown marker is left in `box`'s text: no `**`, no backtick, no line starting with `- `. */
async function expectNoMarkers(box: Locator) {
  const text = await box.innerText();
  expect(text).not.toMatch(/\*\*|`/);
  expect(text).not.toMatch(/^\s*- /m);
}

async function explainInSpanish(page: Page, theme: "light" | "dark") {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto(`${HARNESS}?screens&assistant=ready&chat_agent&markdown_answers&lang=es&theme=${theme}&at=${encodeURIComponent("/agents/agt_1")}`);
  await expect(page.getByRole("heading", { level: 1, name: "Support bot" })).toBeVisible();
  const panel = page.getByRole("region", { name: "Panel del agente" });
  await panel.getByRole("button", { name: "Explicar", exact: true }).click();
  const view = panel.getByTestId("explain-view");
  await expect(view.getByRole("heading", { level: 2, name: "Explicar este agente" })).toBeVisible();
  const answer = view.getByTestId("assistant-answer").last();
  await expect(answer).toHaveAttribute("data-markdown", "ready");
  return { view, answer };
}

test("the_explanation_renders_markdown_not_raw_markers", async ({ page }) => {
  const { view, answer } = await explainInSpanish(page, "light");
  // Bold labels, inline code and the list, as the reported answer has them.
  await expect(answer.locator("strong").filter({ hasText: "Qué hace" })).toBeVisible();
  await expect(answer.locator("strong").filter({ hasText: "Cómo está configurado" })).toBeVisible();
  await expect(answer.getByRole("listitem")).toHaveCount(4);
  await expect(answer.locator("code").filter({ hasText: "rss.read" })).toBeVisible();
  await expect(answer.locator("code").filter({ hasText: "gemma4:cloud" })).toBeVisible();
  await expectNoMarkers(answer);
  // The person's own words stay as typed.
  await expect(view.getByText("Explícame este agente: qué hace y cómo está configurado.")).toBeVisible();
  // Nothing spills sideways.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(page, "explain-agent-1440-light", view);
});

for (const theme of ["light", "dark"] as const) {
  test(`the_explanation_has_no_axe_violations_${theme}`, async ({ page }) => {
    await explainInSpanish(page, theme);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} explain markdown`).toEqual([]);
  });
}

test("the_explanation_fits_at_390", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${HARNESS}?screens&assistant=ready&chat_agent&markdown_answers&lang=es&theme=light&at=${encodeURIComponent("/agents/agt_1")}`);
  const panel = page.getByRole("region", { name: "Panel del agente" });
  await panel.getByRole("button", { name: "Abrir Chat" }).click();
  await panel.getByRole("button", { name: "Explicar", exact: true }).click();
  const answer = panel.getByTestId("assistant-answer").last();
  await expect(answer).toHaveAttribute("data-markdown", "ready");
  await expectNoMarkers(answer);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await shot(page, "explain-agent-390-light");
});

test("a_request_reason_renders_markdown", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&pending&markdown_answers&theme=light&at=${encodeURIComponent("/runs/pending/pact_tool")}`);
  const reason = page.getByTestId("pending-description");
  await expect(reason).toHaveAttribute("data-markdown", "ready");
  await expect(reason.locator("code")).toHaveText("email.send");
  await expect(reason.getByRole("listitem")).toHaveCount(2);
  const link = reason.getByRole("link", { name: "the report" });
  await expect(link).toHaveAttribute("href", "https://example.test/report");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  await expectNoMarkers(reason);
  await settled(page);
  expect(await axe(page), "pending reason markdown").toEqual([]);
  await shot(page, "pending-reason-1440-light", page.locator("#main"));
});

test("a_memory_note_renders_markdown", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${HARNESS}?screens&providers&knowledge&markdown_answers&theme=light&at=${encodeURIComponent("/agents")}`);
  await page.locator("#main").getByRole("link", { name: "Memory bot", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Memory bot" })).toBeVisible();
  await openSection(page, "Memory");
  const note = page.getByRole("list", { name: "Notes" }).getByTestId("note").filter({ hasText: "prefers" });
  await expect(note.locator("strong")).toHaveText("email");
  await expect(note.locator("code")).toHaveText("finance");
  await expectNoMarkers(note.locator("[data-markdown]"));
  await shot(page, "memory-note-1440-light", page.getByRole("list", { name: "Notes" }));
});
