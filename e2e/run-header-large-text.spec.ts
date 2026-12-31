// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run page header at an enlarged text size on a phone (oaf-ui#412, WCAG 1.4.10 Reflow): at 200 % text on a
 * 390 px wide screen the header scrolled sideways: the Input / Result rows' links to a step were drawn on one line
 * at a fixed height, so a step's long name pushed them (and the page) past the screen. The links now wrap their name
 * inside the row. A workflow run that is moving or waiting also draws "Step n of m" under the actions, whose slot kept
 * a 16 rem minimum (512 px at 200 %) and widened the header to 580 px: it now never asks for more than its row. The
 * header must fit the screen and nothing in it may be cut, in both languages, for an ended, a moving and a waiting
 * workflow run and for an agent run. The names the gallery's runs carry are short, so the check gives the header the long ones a real run has.
 */
import { expect, test, type Page } from "./fixtures";

const HARNESS = "/ds-gallery.html";

/** The runs the gallery plants, by the key of the list that names them. */
async function open(page: Page, lang: string, kind: "workflow" | "agent", which: string) {
  const [flags, key] = kind === "workflow" ? (["workflow_run", "__oafWorkflowRuns"] as const) : (["providers&agent_trace", "__oafTraceRuns"] as const);
  await page.goto(`${HARNESS}?screens&${flags}&at=${encodeURIComponent("/runs")}`);
  await page.waitForFunction((k) => k in window, key);
  const ids = await page.evaluate((k) => (window as unknown as Record<string, Record<string, string>>)[k], key);
  await page.goto(`${HARNESS}?screens&${flags}&lang=${lang}&theme=light&at=${encodeURIComponent(`/runs/${ids[which]}`)}`);
}

// A workflow run that is moving or waiting also draws "Step n of m" under the actions (its progress bar).
const runs = [
  { kind: "workflow", which: "past", progress: false },
  { kind: "workflow", which: "live", progress: true },
  { kind: "workflow", which: "waiting", progress: true },
  { kind: "agent", which: "parent", progress: false },
] as const;

for (const { kind, which, progress } of runs) {
  for (const lang of ["en", "es"] as const) {
    for (const width of [390]) {
      test(`run page header at 200% text, ${kind} run (${which}), ${lang}, ${width} px: no sideways scroll and nothing in the header is cut`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await open(page, lang, kind, which);
        await expect(page.getByTestId("run-heading")).toBeVisible({ timeout: 15_000 });
        await expect(page.getByTestId("run-back-definition")).toBeVisible();
        // The rows are drawn by the run's own view, once its data is read.
        await expect(page.getByTestId("run-io-rows")).toBeVisible({ timeout: 15_000 });
        if (progress) await expect(page.getByTestId("run-progress-slot").getByRole("progressbar")).toBeVisible({ timeout: 15_000 });
        // A real run's long names: what ran, the steps the rows point at, and the value of each row.
        const injected = await page.evaluate(() => {
          let count = 0;
          const text = (selector: string, value: string) =>
            document.querySelectorAll(selector).forEach((e) => {
              e.textContent = value;
              count++;
            });
          text("[data-testid=run-back-definition] .wrap-anywhere", "Customer onboarding and refund triage for production");
          text("[data-testid=run-io-slot] a > span:first-child", "Classify_the_incoming_message_step");
          text("[data-testid$=-value]", "Refund_request_for_order_123456789_customer_jane.doe and some more words after it");
          return count;
        });
        expect(injected, "the long names went into the header (a selector that stops matching must not pass silently)").toBeGreaterThanOrEqual(3);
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
          // Text cut by the box that holds it: a header element with words in it, clipped at its own edge (the progress fill, with none, is a drawing).
          const cut = [...header.querySelectorAll<HTMLElement>("*")]
            .filter((e) => e.getClientRects().length > 0 && !e.classList.contains("sr-only") && (e.textContent ?? "").trim() !== "" && e.scrollWidth > e.clientWidth + 1 && ["hidden", "clip"].includes(getComputedStyle(e).overflowX) && getComputedStyle(e).textOverflow !== "ellipsis")
            .map((e) => `${e.dataset.testid ?? e.tagName.toLowerCase()}.${e.className} ${e.scrollWidth}>${e.clientWidth} "${(e.textContent ?? "").slice(0, 30)}"`);
          return { scroll: [root.scrollWidth, root.clientWidth], past, cut };
        });
        expect(report.scroll[0], "the page does not scroll sideways").toBeLessThanOrEqual(report.scroll[1]);
        expect(report.past, "nothing in the header reaches past the screen").toEqual([]);
        expect(report.cut, `nothing in the header is cut (${JSON.stringify(report.cut)})`).toEqual([]);
      });
    }
  }
}
