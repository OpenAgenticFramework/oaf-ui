// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent page as a canvas** (slice C3a) in a real browser, over `FakeApi` through the development
 * harness: the diagram fills the view beside ONE right panel whose head is the page header; a node opens
 * its field; Esc, the ribbon and the shortcuts; a viewer's two tabs; the phone's bottom sheet; and axe in
 * both themes with the panel open and closed.
 *
 * `?profile` plants "Invoice reader" (a draft Bruno Díaz is editing), "Open draft" (nobody holds it) and
 * "Triage bot" (published, one tool).
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";

async function openAgent(page: Page, name: string, query = "") {
  await page.goto(`${HARNESS}?screens&providers&profile&at=${encodeURIComponent("/agents")}${query}`);
  await page.locator("#main").getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

const panel = (page: Page) => page.getByRole("region", { name: "Agent panel" });

/**
 * The panel has closed: its state says so and, once it has slid out, it is hidden. Closed, the panel is
 * `visibility: hidden` after its exit motion (140 ms), which takes the region out of the accessibility
 * tree, so `panel()` finds nothing once the motion ends: an assertion that polls later than that (a
 * loaded runner) can never pass. This finds the region hidden or not.
 */
async function expectClosed(page: Page) {
  const region = page.getByRole("region", { name: "Agent panel", includeHidden: true });
  await expect(region).toHaveAttribute("data-state", "closed");
  await expect(region).toBeHidden();
}

for (const theme of ["light", "dark"] as const) {
  test(`agent_canvas_has_no_axe_violations_open_and_closed_${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openAgent(page, "Triage bot", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(page.getByRole("region", { name: "Agent diagram" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await panel(page).getByRole("button", { name: "Close panel" }).click();
    await expectClosed(page);
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

test("agent_canvas_fills_the_view_without_a_horizontal_scroll", async ({ page }) => {
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1100, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await openAgent(page, "Triage bot");
    const host = page.locator("[data-canvas-page]");
    await expect(host).toBeVisible();
    const box = (await host.boundingBox())!;
    // Full bleed: the host is the viewport, and nothing makes the document scroll sideways.
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.height)).toBe(height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // The diagram is beside the open panel, not under it.
    const panelBox = (await panel(page).boundingBox())!;
    const agentNode = (await page.getByRole("button", { name: "Triage bot", exact: true }).boundingBox())!;
    expect(agentNode.x + agentNode.width).toBeLessThanOrEqual(panelBox.x);
  }
});

/**
 * What the diagram occupies, in the page's own pixels: each node's box at the stage's start (scrolled fully left)
 * and at its end (scrolled fully right), the stage's box, the panel's, and the two ribbons' rooms read from tokens.
 */
async function layout(page: Page) {
  return page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".oaf-agent-page__stage")!;
    // The diagram scrolls below the tools row (agent-detail-2), inside the stage.
    const scroller = stage.querySelector<HTMLElement>(".oaf-ad__scroll")!;
    const panelEl = document.querySelector(".oaf-rpanel")!;
    const css = getComputedStyle(document.documentElement);
    const px = (name: string) => parseFloat(css.getPropertyValue(name));
    const boxes = () => [...stage.querySelectorAll(".oaf-ad__node")].map((n) => n.getBoundingClientRect());
    scroller.scrollLeft = 0;
    const atStart = boxes();
    scroller.scrollLeft = scroller.scrollWidth;
    const atEnd = boxes();
    scroller.scrollLeft = 0;
    return {
      open: panelEl.getAttribute("data-state") === "open",
      panelLeft: panelEl.getBoundingClientRect().left,
      stageRight: stage.getBoundingClientRect().right,
      scrolls: scroller.scrollWidth > scroller.clientWidth,
      menuRoom: px("--oaf-shell-ribbon-room"),
      panelRibbonRoom: px("--oaf-canvas-ribbon-room"),
      width: window.innerWidth,
      nodes: atStart.length,
      minLeft: Math.min(...atStart.map((r) => r.left)),
      maxRight: Math.max(...atEnd.map((r) => r.right)),
    };
  });
}

/*
 * Never under the panel (review of C3a): at every width the panel takes, open narrow, open wide and closed, each
 * node starts right of the Menu ribbon's room and, scrolled to the stage's end, ends left of the open panel (or of
 * the closed panel's ribbon room). The stage itself ends at the panel, so what does not fit scrolls inside it.
 */
for (const agent of ["Triage bot", "Open draft"]) {
  test(`agent_canvas_never_puts_a_node_under_the_panel_or_a_ribbon (${agent})`, async ({ page }) => {
    test.setTimeout(120_000);
    for (const width of [960, 1100, 1279, 1280, 1440, 1920]) {
      for (const mode of ["narrow", "wide", "closed"] as const) {
        const where = `${width} ${mode}`;
        await page.setViewportSize({ width, height: 800 });
        await openAgent(page, agent);
        await expect(panel(page)).toHaveAttribute("data-state", "open");
        if (mode === "wide") {
          // 960–1279 px has one panel width and no wide toggle.
          const toggle = panel(page).getByRole("button", { name: "Wide panel" });
          if (width >= 1280) {
            await toggle.click();
            await expect(panel(page)).toHaveAttribute("data-wide");
          } else await expect(toggle).toHaveCount(0);
        }
        if (mode === "closed") {
          await panel(page).getByRole("button", { name: "Close panel" }).click();
          await expectClosed(page);
        }
        await settled(page);
        const g = await layout(page);
        expect(g.nodes, where).toBeGreaterThanOrEqual(5);
        expect(g.minLeft, where).toBeGreaterThanOrEqual(g.menuRoom);
        if (g.open) {
          expect(g.stageRight, where).toBeLessThanOrEqual(g.panelLeft);
          expect(g.maxRight, where).toBeLessThanOrEqual(g.panelLeft);
        } else {
          expect(g.maxRight, where).toBeLessThanOrEqual(g.width - g.panelRibbonRoom);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), where).toBe(true);
      }
    }
  });
}

test("agent_canvas_scrolls_inside_the_stage_when_the_diagram_does_not_fit, and the keyboard reaches it", async ({ page }) => {
  // 960 px with the panel open leaves the stage less than the four columns need, even compressed.
  await page.setViewportSize({ width: 960, height: 800 });
  await openAgent(page, "Triage bot");
  const before = await layout(page);
  expect(before.scrolls).toBe(true);
  // The last output is clipped by the stage at the panel's edge, never drawn under the panel; Tab brings it in.
  const reply = page.getByRole("button", { name: "Answers whoever asked" });
  await reply.focus();
  await expect(reply).toBeFocused();
  const box = (await reply.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(before.panelLeft);
  expect(await page.locator(".oaf-ad__scroll").evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  // And the words stay whole: no column narrower than its longest word, so nothing overflows its node.
  const spills = await page.evaluate(() =>
    [...document.querySelectorAll(".oaf-ad__node")].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent),
  );
  expect(spills).toEqual([]);
});

test("agent_canvas_node_opens_its_field_and_esc_goes_back_to_the_node", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Open draft");
  await page.getByRole("tab", { name: "Chat" }).click();
  const node = page.getByRole("button", { name: /^Instructions/ });
  await node.click();
  await expect(page.getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Instructions")).toBeFocused();
  await expect(node).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Escape");
  await expectClosed(page);
  await expect(node).toBeFocused();
  // The ribbon keeps the essentials and brings the panel back; Alt+Shift+R opens it on Runs.
  const ribbon = page.getByRole("button", { name: /^Edit \(Not published yet\)/ });
  await expect(ribbon).toBeVisible();
  await page.keyboard.press("Alt+Shift+KeyR");
  await expect(panel(page)).toHaveAttribute("data-state", "open");
  await expect(page.getByRole("tab", { name: "Runs" })).toBeFocused();
  await expect(page).toHaveURL(/[?&]tab=runs/);
});

test("agent_canvas_viewer_gets_chat_and_runs_and_read_only_details", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openAgent(page, "Triage bot", "&role=viewer");
  const tabs = panel(page).getByRole("tablist", { name: "Agent views" }).getByRole("tab");
  await expect(tabs).toHaveText(["Chat", "Runs"]);
  await page.getByRole("button", { name: "email.send" }).click();
  const details = page.getByTestId("node-details");
  await expect(details).toContainText("Tool · acts outside OAF");
  await expect(details.getByRole("heading", { name: "About this part" })).toBeFocused();
});

test("agent_canvas_on_a_phone_opens_on_the_diagram_with_the_sheet_folded_to_its_peek", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAgent(page, "Triage bot");
  // The diagram first (agent-detail-1), its stages joined by connectors; Diagram | List beside the Menu ribbon.
  await expect(page.getByRole("radio", { name: "Diagram" })).toBeChecked();
  await expect(page.locator("[data-stacked] .oaf-ad__line")).toHaveCount(3);
  // The radio sits under its label (the label is what is seen and pressed, segmented.css).
  await page.getByRole("radio", { name: "View as list" }).check({ force: true });
  await expect(page.getByText(/The flow goes in this order/)).toBeVisible();
  // The sheet's peek holds the page header; expanding it shows the tabs.
  const expand = page.getByRole("button", { name: "Open Chat" });
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expand.click();
  await expect(page.getByRole("tab", { name: "Chat" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
