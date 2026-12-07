// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The builders and the agent page at the widths people use (OpenAgenticFramework#654): 1920, 1366
 * and 1024. At 1366 the chat cut its bubbles off and the workflow diagram was a thin strip; at 1024
 * three squeezed columns overlapped their text. Below 1280px the side menu is a column of icons and
 * the builder's panes are tabs, the third badged while a card waits.
 *
 * jsdom draws no layout, so this is measured here, against `FakeApi` through the development
 * harness. Each width leaves a screenshot in the test's output folder and in the report.
 */
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";

const HARNESS = "/ds-gallery.html";
const WIDTHS = [1920, 1366, 1024] as const;
const AGENT = "Answer questions about our refund policy.";
const WORKFLOW = "Answer open support tickets that arrive on a webhook.";

const main = (page: Page) => page.locator("#main");
const pane = (page: Page, name: "chat" | "log" | "main") => main(page).locator(`[data-pane="${name}"]`);

async function shot(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path });
  await info.attach(name, { path, contentType: "image/png" });
}

/** Nothing on the page is wider than the screen, and no visible button's text spills out of it. */
async function nothingSpills(page: Page, where: string) {
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sideways, `${where}: page scrolls sideways`).toBeLessThanOrEqual(0);
  const spilled = await main(page).evaluate((root) =>
    [...root.querySelectorAll("button")]
      .filter((b) => b.offsetParent !== null && (b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1))
      .map((b) => b.textContent?.trim()),
  );
  expect(spilled, `${where}: button text outside its button`).toEqual([]);
}

/** Every chat bubble ends inside the chat pane. */
async function bubblesInside(page: Page, where: string) {
  const chat = pane(page, "chat");
  const edge = (await chat.boundingBox())!;
  const rights = await chat.locator("ol > li p").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
  expect(rights.length, `${where}: no bubbles drawn`).toBeGreaterThan(0);
  for (const right of rights) expect(right, `${where}: a bubble is cut off`).toBeLessThanOrEqual(edge.x + edge.width);
}

/** Wide: three panes side by side and no tab row. Narrow: one pane, the tab row, an icon rail. */
async function panesFor(page: Page, width: number) {
  const nav = page.getByRole("navigation", { name: "Main" });
  const tabs = main(page).getByTestId("split-tabs");
  if (width >= 1280) {
    await expect(tabs).toBeHidden();
    for (const name of ["chat", "log", "main"] as const) await expect(pane(page, name)).toBeVisible();
    expect((await nav.boundingBox())!.width).toBeGreaterThan(200);
  } else {
    await expect(tabs).toBeVisible();
    await expect(pane(page, "chat")).toBeVisible();
    await expect(pane(page, "log")).toBeHidden();
    await expect(pane(page, "main")).toBeHidden();
    expect((await nav.boundingBox())!.width).toBeLessThanOrEqual(64);
    // The rail still names every entry.
    await expect(nav.getByRole("link", { name: "Workflows" })).toBeVisible();
  }
}

async function startBuild(page: Page, kind: "agent" | "workflow") {
  const at = kind === "agent" ? "/agents/build" : "/workflows/build";
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&${kind}_builder&theme=light&at=${encodeURIComponent(at)}`);
  await main(page).getByLabel(kind === "agent" ? "What should the agent do?" : "Describe the workflow in one sentence").fill(kind === "agent" ? AGENT : WORKFLOW);
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(main(page).getByTestId("split-panes")).toBeVisible();
  // The build's first request is on screen: the moment a card is easiest to miss.
  await expect(pane(page, "main").getByTestId("approval-card")).toHaveCount(1, { timeout: 15_000 });
}

async function showMain(page: Page, width: number): Promise<Locator> {
  if (width < 1280) {
    const tab = main(page).getByRole("tab", { name: /The (agent|workflow)/ });
    await expect(tab.getByTestId("split-tab-badge").locator("[aria-hidden]")).toHaveText("1");
    await expect(tab).toHaveAccessibleName(/1 request waiting for you/);
    await tab.click();
    await expect(pane(page, "main")).toBeVisible();
  }
  return pane(page, "main");
}

test("agent builder: panes, chat and actions fit at 1920, 1366 and 1024", async ({ page }, info) => {
  test.setTimeout(90_000);
  await startBuild(page, "agent");
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    if (width < 1280) await main(page).getByRole("tab", { name: "Conversation" }).click();
    await panesFor(page, width);
    await bubblesInside(page, `agent ${width}`);
    await nothingSpills(page, `agent chat ${width}`);
    await shot(page, info, `agent-builder-${width}`);
    const card = (await showMain(page, width)).getByTestId("approval-card");
    await expect(card.getByRole("button", { name: "Approve" })).toBeInViewport();
    await nothingSpills(page, `agent main ${width}`);
    if (width < 1280) await shot(page, info, `agent-builder-${width}-agent-tab`);
  }
});

test("workflow builder: the diagram is readable at 1920, 1366 and 1024", async ({ page }, info) => {
  test.setTimeout(90_000);
  await startBuild(page, "workflow");
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    if (width < 1280) await main(page).getByRole("tab", { name: "Conversation" }).click();
    await panesFor(page, width);
    await bubblesInside(page, `workflow ${width}`);
    const panel = await showMain(page, width);
    // Fitted again at the new size, as the person would with the canvas's own button.
    // (Dispatched: the panel is held under its busy cover while the card waits, #624.)
    await panel.getByRole("button", { name: "Fit the workflow on screen" }).dispatchEvent("click");
    const viewport = panel.locator(".react-flow__viewport");
    await expect(viewport).toBeVisible();
    await expect(panel.locator(".react-flow__node").first()).toBeVisible();
    const zoom = await viewport.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
    expect(zoom, `zoom at ${width}`).toBeGreaterThanOrEqual(0.6);
    // The diagram has most of the panel: no empty column beside it (a palette, where there is room).
    const [canvas, box] = [(await panel.locator(".oaf-canvas").boundingBox())!, (await panel.boundingBox())!];
    expect(canvas.width, `canvas width at ${width}`).toBeGreaterThan(box.width * 0.65);
    await nothingSpills(page, `workflow ${width}`);
    await shot(page, info, `workflow-builder-${width}`);
  }
});

test("agent page in Spanish: the action row wraps as groups, Delete never alone on its line", async ({ page }, info) => {
  for (const width of [1854, 1366, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/agents/agt_1")}&theme=light&chat_agent&lang=es`);
    const row = main(page).getByRole("group", { name: "Acciones del agente" });
    const remove = row.getByRole("button", { name: "Eliminar" });
    await expect(remove).toBeVisible();
    const rows = await row.evaluate((el) => {
      const buttons = [...el.querySelectorAll("button")].filter((b) => b.offsetParent !== null);
      const top = (b: Element) => Math.round(b.getBoundingClientRect().top);
      const remove = buttons.find((b) => b.textContent?.trim() === "Eliminar")!;
      return { tops: buttons.map(top), sharing: buttons.filter((b) => Math.abs(top(b) - top(remove)) < 8).length };
    });
    expect(rows.sharing, `Delete alone at ${width}: ${rows.tops}`).toBeGreaterThan(1);
    await nothingSpills(page, `agent page ${width}`);
    await shot(page, info, `agent-page-es-${width}`);
  }
});
