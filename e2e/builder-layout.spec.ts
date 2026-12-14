// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The builders and the agent page at the widths people use (OpenAgenticFramework#654): 1920, 1366
 * and 1024. At 1366 the chat cut its bubbles off and the workflow diagram was a thin strip; at 1024
 * three squeezed columns overlapped their text. The builders are immersive (no docked drawer); below 1280px
 * the workflow builder's panes are tabs, the third badged while a card waits. The agent builder is a
 * canvas page with one right panel (redesign C4b), like the agent page.
 *
 * jsdom draws no layout, so this is measured here, against `FakeApi` through the development
 * harness. Each width leaves a screenshot in the test's output folder and in the report.
 */
import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { builderChat, builderPanel, startAgentBuild, visitNewAgent } from "./builder-helpers";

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

/**
 * Nothing on the page is wider than the screen, and no visible button's text spills out of it. The agent
 * panel's tabs are left out: below ~1100 px they are icons only and their words are visually hidden on
 * purpose (the same in every language), which reads as text outside the button.
 */
async function nothingSpills(page: Page, where: string) {
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(sideways, `${where}: page scrolls sideways`).toBeLessThanOrEqual(0);
  const spilled = await main(page).evaluate((root) =>
    [...root.querySelectorAll("button")]
      .filter((b) => b.offsetParent !== null && !b.classList.contains("oaf-panel-tab") && (b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1))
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

/**
 * Wide: three panes side by side and no tab row. Narrow: one pane and the tab row. At every width the
 * builder is immersive (redesign slice C2): no docked drawer, only the left Menu ribbon, so the panes
 * have the whole width.
 */
async function panesFor(page: Page, width: number) {
  const tabs = main(page).getByTestId("split-tabs");
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
  if (width >= 1280) {
    await expect(tabs).toBeHidden();
    for (const name of ["chat", "log", "main"] as const) await expect(pane(page, name)).toBeVisible();
  } else {
    await expect(tabs).toBeVisible();
    await expect(pane(page, "chat")).toBeVisible();
    await expect(pane(page, "log")).toBeHidden();
    await expect(pane(page, "main")).toBeHidden();
  }
}

async function startBuild(page: Page, kind: "workflow") {
  await page.goto(`${HARNESS}?screens&assistant=ready&onboarded&${kind}_builder&theme=light&at=${encodeURIComponent("/workflows/build")}`);
  await main(page).getByLabel("Describe the workflow in one sentence").fill(WORKFLOW);
  await main(page).getByRole("button", { name: "Start building" }).click();
  await expect(main(page).getByTestId("split-panes")).toBeVisible();
  // The build's first request is on screen: the moment a card is easiest to miss.
  await expect(pane(page, "main").getByTestId("approval-card")).toHaveCount(1, { timeout: 15_000 });
}

async function showMain(page: Page, width: number): Promise<Locator> {
  if (width < 1280) {
    const tab = main(page).getByRole("tab", { name: /The workflow/ });
    await expect(tab.getByTestId("split-tab-badge").locator("[aria-hidden]")).toHaveText("1");
    await expect(tab).toHaveAccessibleName(/1 request waiting for you/);
    await tab.click();
    await expect(pane(page, "main")).toBeVisible();
  }
  return pane(page, "main");
}

test("agent builder: the diagram, the panel, the chat and its card fit at 1920, 1366 and 1024", async ({ page }, info) => {
  test.setTimeout(90_000);
  // The agent builder is a canvas page (redesign C4b): the draft's diagram beside one right panel.
  await visitNewAgent(page);
  await startAgentBuild(page, AGENT);
  const panel = builderPanel(page);
  await expect(panel.getByTestId("approval-card")).toHaveCount(1, { timeout: 15_000 });
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
    await expect(panel).toHaveAttribute("data-state", "open");
    // The diagram's stage ends where the panel starts: nothing of it sits under the panel.
    const [stage, side] = [(await page.locator(".oaf-agent-page__stage").boundingBox())!, (await panel.boundingBox())!];
    expect(stage.x + stage.width, `stage under the panel at ${width}`).toBeLessThanOrEqual(side.x + 1);
    await expect(page.getByTestId("builder-canvas").getByRole("region", { name: /diagram/i })).toBeVisible();
    // Every chat bubble ends inside the panel.
    const rights = await builderChat(page).locator("ol > li p").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
    expect(rights.length, `agent ${width}: no bubbles drawn`).toBeGreaterThan(0);
    for (const right of rights) expect(right, `agent ${width}: a bubble is cut off`).toBeLessThanOrEqual(side.x + side.width);
    const approve = panel.getByTestId("approval-card").getByRole("button", { name: "Approve" });
    await approve.scrollIntoViewIfNeeded();
    await expect(approve).toBeInViewport();
    await nothingSpills(page, `agent ${width}`);
    await shot(page, info, `agent-builder-${width}`);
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

test("agent page in Spanish: the panel head and the action row fit the panel, and Delete is in the ⋯ menu", async ({ page }, info) => {
  for (const width of [1854, 1366, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/agents/agt_1")}&theme=light&chat_agent&lang=es`);
    const panel = page.getByRole("region", { name: "Panel del agente" });
    await expect(panel).toBeVisible();
    const box = (await panel.boundingBox())!;
    // Every control of the head (⋯, wide, close) is whole inside the panel, whatever the words' length.
    // "Wide" is left out by the panel itself when the screen is narrow, so it is checked where it is drawn.
    for (const name of ["Más acciones", "Panel ancho", "Cerrar panel"]) {
      const control = panel.getByRole("button", { name });
      if (name === "Panel ancho" && !(await control.isVisible())) continue;
      await expect(control, `${name} at ${width}`).toBeVisible();
      const at = (await control.boundingBox())!;
      expect(at.x, `${name} left at ${width}`).toBeGreaterThanOrEqual(box.x - 1);
      expect(at.x + at.width, `${name} right at ${width}`).toBeLessThanOrEqual(box.x + box.width + 1);
    }
    // Delete is no longer a button of the action row: it is the ⋯ menu's, and the menu fits the viewport.
    await panel.getByRole("button", { name: "Más acciones" }).click();
    const remove = page.getByRole("menuitem", { name: "Eliminar" });
    await expect(remove).toBeVisible();
    const at = (await remove.boundingBox())!;
    expect(at.x + at.width, `menu right at ${width}`).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    // The Edit tab's action row stays inside the panel.
    await panel.getByRole("tab", { name: "Editar", exact: true }).click();
    const row = panel.getByRole("group", { name: "Acciones del agente" });
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: "Eliminar" })).toHaveCount(0);
    const spill = await row.evaluate((el, edge) => [...el.querySelectorAll("button")].filter((b) => b.offsetParent !== null).map((b) => b.getBoundingClientRect().right - edge), box.x + box.width);
    expect(Math.max(...spill), `action row spills at ${width}`).toBeLessThanOrEqual(1);
    await nothingSpills(page, `agent page ${width}`);
    await shot(page, info, `agent-page-es-${width}`);
  }
});
