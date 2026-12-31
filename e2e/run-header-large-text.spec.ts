// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page header at an enlarged text size on a phone (oaf-ui#412, WCAG 1.4.10 Reflow): at 200 % text on a
 * 390 px wide screen the header scrolled sideways: the Input / Result rows' links to a step were drawn on one line
 * at a fixed height, so a step's long name pushed them (and the page) past the screen. The links now wrap their name
 * inside the row. The header must fit the screen and nothing in it may be cut, in both languages and for both kinds
 * of run. The names the gallery's runs carry are short, so the check gives the header the long ones a real run has.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

async function workflowRun(page: Page, lang: string) {
  await page.goto(`${HARNESS}?screens&workflow_run&at=${encodeURIComponent("/runs")}`);
  await page.waitForFunction(() => "__oafWorkflowRuns" in window);
  const { past } = await page.evaluate(() => (window as unknown as { __oafWorkflowRuns: Record<string, string> }).__oafWorkflowRuns);
  await page.goto(`${HARNESS}?screens&workflow_run&lang=${lang}&theme=light&at=${encodeURIComponent(`/runs/${past}`)}`);
}

async function agentRun(page: Page, lang: string) {
  await page.goto(`${HARNESS}?screens&providers&agent_trace&at=${encodeURIComponent("/runs")}`);
  await page.waitForFunction(() => "__oafTraceRuns" in window);
  const { parent } = await page.evaluate(() => (window as unknown as { __oafTraceRuns: Record<string, string> }).__oafTraceRuns);
  await page.goto(`${HARNESS}?screens&providers&agent_trace&lang=${lang}&theme=light&at=${encodeURIComponent(`/runs/${parent}`)}`);
}

const kinds = { workflow: workflowRun, agent: agentRun } as const;

for (const kind of ["workflow", "agent"] as const) {
  for (const lang of ["en", "es"] as const) {
    for (const width of [390]) {
      test(`run page header at 200% text, ${kind} run, ${lang}, ${width} px: no sideways scroll and nothing in the header is cut`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await kinds[kind](page, lang);
        await expect(page.getByTestId("run-heading")).toBeVisible({ timeout: 15_000 });
        await expect(page.getByTestId("run-back-definition")).toBeVisible();
        // A real run's long names: what ran, the steps the rows point at, and the value of each row.
        await page.evaluate(() => {
          const text = (selector: string, value: string) => document.querySelectorAll(selector).forEach((e) => (e.textContent = value));
          text("[data-testid=run-back-definition] .wrap-anywhere", "Customer onboarding and refund triage for production");
          text("[data-testid=run-io-slot] a > span:first-child", "Classify_the_incoming_message_step");
          text("[data-testid$=-value]", "Refund_request_for_order_123456789_customer_jane.doe and some more words after it");
        });
        await page.evaluate((value) => (document.documentElement.style.fontSize = value), "200%");
        await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
        const report = await page.evaluate(() => {
          const root = document.documentElement;
          const header = document.querySelector("#main header")!;
          // Boxes of the header that reach past the screen's right edge (a box inside a scroller is allowed to).
          const past = [...header.querySelectorAll<HTMLElement>("*")]
            .filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).position !== "fixed")
            .map((e) => ({ id: e.dataset.testid ?? e.tagName.toLowerCase(), right: e.getBoundingClientRect().right }))
            .filter((e) => e.right > root.clientWidth + 0.5);
          // Text cut by the box that holds it: a header element clipped at its own edge.
          const cut = [...header.querySelectorAll<HTMLElement>("*")]
            .filter((e) => e.getClientRects().length > 0 && !e.classList.contains("sr-only") && e.scrollWidth > e.clientWidth + 1 && ["hidden", "clip"].includes(getComputedStyle(e).overflowX) && getComputedStyle(e).textOverflow !== "ellipsis")
            .map((e) => e.dataset.testid ?? e.tagName.toLowerCase());
          return { scroll: [root.scrollWidth, root.clientWidth], past, cut };
        });
        expect(report.scroll[0], "the page does not scroll sideways").toBeLessThanOrEqual(report.scroll[1]);
        expect(report.past, "nothing in the header reaches past the screen").toEqual([]);
        expect(report.cut, "nothing in the header is cut").toEqual([]);
      });
    }
  }
}
