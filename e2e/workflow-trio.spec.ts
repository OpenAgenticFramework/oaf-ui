// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The workflow list's flow drawing** (morph plan S4; LED, user 2026-12-29) in a real browser against `FakeApi`
 * through the development harness (`?workflow_trios`): each card whose summary carries a `trio` (oaf-api#164) starts
 * with its LED drawing, laid out from the trio (input, one step of its process kind, output), decorative and still at
 * rest; a light runs through it only while its card is hovered or holds the focus, never under reduced motion; a card
 * with no trio or a null one has none; a published workflow draws its live version's trio; a full page of 25 cards
 * costs next to nothing at rest; no coloured border; one size for every strip; axe in both themes.
 */
import { expect, test, type CDPSession, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

async function visit(page: Page, query = "", ready = "Order sync", theme: "light" | "dark" = "light") {
  await page.goto(`/ds-gallery.html?screens&at=${encodeURIComponent("/workflows")}&theme=${theme}&workflow_trios${query}`);
  await expect(list(page).getByRole("link", { name: ready, exact: true })).toBeVisible({ timeout: 15_000 });
}

const list = (page: Page) => page.locator("#main").getByRole("list", { name: "Workflows" });
const card = (page: Page, name: string) => list(page).getByRole("listitem").filter({ has: page.getByRole("link", { name, exact: true }) });
const drawing = (page: Page, name: string) => card(page, name).locator('[data-illustration="flow"]');

/** The CSS animations running in a card's drawing right now (its light). */
const moving = (page: Page, name: string) =>
  card(page, name).evaluate((el) => [...el.querySelectorAll(".oaf-illustration")].flatMap((part) => part.getAnimations({ subtree: true })).filter((a) => a.playState === "running").length);

/**
 * Where the light's band is at a quarter, half and three quarters of its cycle, read with its animation paused there
 * (Web Animations): sampling a running loop could straddle its restart and read backwards.
 */
const sweepXs = (page: Page, name: string) =>
  drawing(page, name)
    .locator(".oaf-illustration__sweep-band")
    .evaluate((band) => {
      const [sweep] = band.getAnimations();
      sweep.pause();
      const cycle = Number(sweep.effect!.getComputedTiming().duration);
      const xs = [0.25, 0.5, 0.75].map((part) => {
        sweep.currentTime = cycle * part;
        return new DOMMatrix(getComputedStyle(band).transform).m41;
      });
      sweep.play();
      return xs;
    });

/** Input to output: each later point of the cycle further right. */
function expectLeftToRight(xs: number[]) {
  expect(xs[0]).toBeLessThan(xs[1]);
  expect(xs[1]).toBeLessThan(xs[2]);
}

test("a card with a trio starts with a still LED drawing of it, decorative; one with none or a null one has none", async ({ page }) => {
  await visit(page);
  const lead = drawing(page, "Lead finder");
  await expect(lead).toBeVisible();
  await expect(lead).toHaveAttribute("aria-hidden", "true");
  await expect(lead).toHaveAttribute("data-size", "strip");
  // Laid out from the trio: one step, of the process kind; the edges keep their chevrons (the direction).
  await expect(lead.locator("[data-flow-step]")).toHaveCount(1);
  await expect(lead.locator('[data-flow-step="agent"]')).toHaveCount(1);
  expect(await card(page, "Lead finder").evaluate((el) => el.firstElementChild?.getAttribute("data-illustration"))).toBe("flow");
  // Words for a screen reader, once, after the title; none in sight inside the drawing.
  await expect(card(page, "Lead finder").getByText("Manual start, then Agent, then Document.")).toHaveClass(/sr-only/);
  expect(await lead.innerText()).toBe("");
  await expect(card(page, "Lead finder").getByRole("img")).toHaveCount(0);
  for (const name of ["Old service", "Blank hooks"]) {
    await expect(card(page, name)).toBeVisible();
    await expect(drawing(page, name)).toHaveCount(0);
  }
  // Still one link per card, no other stop, and nothing moves at rest.
  await expect(card(page, "Lead finder").getByRole("link")).toHaveCount(1);
  await expect(card(page, "Lead finder").locator("[tabindex]")).toHaveCount(0);
  await page.mouse.move(0, 0);
  expect(await moving(page, "Lead finder")).toBe(0);
});

test("a published workflow draws the trio of its live version, not of its changed draft", async ({ page }) => {
  await visit(page);
  const live = card(page, "Order sync");
  await expect(live.getByText("Published")).toBeVisible();
  await expect(live.getByText("API call, then Tool, then Record.")).toHaveCount(1);
  await expect(drawing(page, "Order sync").locator('[data-flow-step="tool"]')).toHaveCount(1);
});

test("the drawing comes with the card and never moves the card: no jump when it loads or when the light runs", async ({ page }) => {
  await visit(page);
  await card(page, "Lead finder").scrollIntoViewIfNeeded();
  await settled(page);
  const before = await card(page, "Lead finder").boundingBox();
  const title = await card(page, "Lead finder").getByRole("heading").boundingBox();
  await card(page, "Lead finder").hover();
  await expect.poll(() => moving(page, "Lead finder")).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  // Transform only: the card and its title stay where they were.
  expect(await card(page, "Lead finder").boundingBox()).toEqual(before);
  expect(await card(page, "Lead finder").getByRole("heading").boundingBox()).toEqual(title);
});

test("the light runs while its card is hovered, from input to output, and stops when the pointer leaves", async ({ page }) => {
  await visit(page);
  await card(page, "Lead finder").hover();
  await expect.poll(() => moving(page, "Lead finder")).toBeGreaterThan(0);
  expect(await moving(page, "Form intake")).toBe(0);
  // Left to right: the band's x grows through the cycle.
  expectLeftToRight(await sweepXs(page, "Lead finder"));
  await page.mouse.move(0, 0);
  await expect.poll(() => moving(page, "Lead finder")).toBe(0);
});

test("the light runs while its card holds the keyboard focus, and the card is one stop with no tooltip", async ({ page }) => {
  await visit(page);
  await page.mouse.move(0, 0);
  const link = card(page, "Form intake").getByRole("link", { name: "Form intake", exact: true });
  await link.focus();
  await expect(link).toBeFocused();
  await expect.poll(() => moving(page, "Form intake")).toBeGreaterThan(0);
  expect(await moving(page, "Lead finder")).toBe(0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

test("under reduced motion nothing moves on hover or focus, and the chevrons stay", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await visit(page);
  const lead = card(page, "Lead finder");
  await lead.hover();
  await lead.getByRole("link", { name: "Lead finder", exact: true }).focus();
  await page.waitForTimeout(300);
  expect(await moving(page, "Lead finder")).toBe(0);
  // Two edges, each with its chevron (an `l3 3-3 3` path), drawn at rest.
  expect(await drawing(page, "Lead finder").evaluate((el) => [...el.querySelectorAll("defs path")].filter((p) => /l3 3-3 3$/.test(p.getAttribute("d") ?? "")).length)).toBe(2);
});

for (const mode of ["increased contrast", "forced colours"] as const) {
  test(`in ${mode} the light is a distinct solid mark over the solid trace, wider and visible mid-sweep`, async ({ page }) => {
    await page.emulateMedia(mode === "increased contrast" ? { contrast: "more" } : { forcedColors: "active" });
    await visit(page);
    await card(page, "Lead finder").scrollIntoViewIfNeeded();
    await card(page, "Lead finder").hover();
    await expect.poll(() => moving(page, "Lead finder")).toBeGreaterThan(0);
    const look = await drawing(page, "Lead finder").evaluate((el) => {
      const trace = getComputedStyle(el.querySelector(".oaf-illustration__trace")!);
      const sweep = getComputedStyle(el.querySelector(".oaf-illustration__sweep")!);
      return { trace: [trace.strokeWidth, trace.stroke, trace.strokeDasharray], sweep: [sweep.strokeWidth, sweep.stroke, sweep.strokeDasharray, sweep.opacity] };
    });
    // Solid (no dots) and twice the trace's width, so the lit part shows over the line, not only at its edges.
    expect(look.trace[0]).toBe("2px");
    expect(look.sweep[0]).toBe("4px");
    expect(look.sweep[2]).toBe("none");
    expect(look.sweep[3]).toBe("1");
    // In forced colours, the system highlight against the CanvasText trace.
    if (mode === "forced colours") expect(look.sweep[1]).not.toBe(look.trace[1]);
  });
}

test("a draft with an unclassified slot is drawn dim, under construction; a published one with old data is not", async ({ page }) => {
  await visit(page);
  await expect(card(page, "Half built").getByText("Incomplete draft. Manual start, then Under construction, then Under construction.")).toHaveCount(1);
  await expect(drawing(page, "Half built").locator('defs g[opacity="0.4"]')).toHaveCount(2);
  await expect(drawing(page, "Half built").locator('defs circle[stroke-dasharray="3 3"]')).toHaveCount(1);
  await expect(card(page, "Old import").getByText("API call, then Tool, then Not classified.")).toHaveCount(1);
  await expect(drawing(page, "Old import").locator('defs [opacity="0.4"]')).toHaveCount(0);
});

test("the incomplete draft's light runs on hover, input to output, stops when the pointer leaves, and not under reduced motion", async ({ page }) => {
  await visit(page);
  await card(page, "Half built").scrollIntoViewIfNeeded();
  await card(page, "Half built").hover();
  await expect.poll(() => moving(page, "Half built")).toBeGreaterThan(0);
  expectLeftToRight(await sweepXs(page, "Half built"));
  await page.mouse.move(0, 0);
  await expect.poll(() => moving(page, "Half built")).toBe(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await card(page, "Half built").hover();
  await page.waitForTimeout(300);
  expect(await moving(page, "Half built")).toBe(0);
});

test("the incomplete draft is said in Spanish", async ({ page }) => {
  await page.goto(`/ds-gallery.html?screens&at=${encodeURIComponent("/workflows")}&lang=es&workflow_trios`);
  const spanish = page.locator("#main").getByRole("list", { name: "Flujos de trabajo" });
  const half = spanish.getByRole("listitem").filter({ has: page.getByRole("link", { name: "Half built", exact: true }) });
  await expect(half.getByText("Borrador incompleto. Inicio manual, luego En construcción, luego En construcción.")).toHaveCount(1, { timeout: 15_000 });
});

for (const theme of ["light", "dark"] as const) {
  test(`no coloured border: the strip has no line of its own inside the card, only its solid panel (${theme})`, async ({ page }) => {
    await visit(page, "", "Order sync", theme);
    await inTheme(page, theme);
    for (const name of ["Lead finder", "Half built", "Old import"]) {
      const look = await drawing(page, name).evaluate((el) => {
        const style = getComputedStyle(el);
        return { line: style.borderTopColor, fill: style.backgroundColor };
      });
      expect(look.line, name).toBe("rgba(0, 0, 0, 0)");
      expect(look.fill, name).not.toBe("rgba(0, 0, 0, 0)");
    }
  });
}

/** The main thread's busy time so far, in seconds (Chromium's `TaskDuration`). */
async function busy(cdp: CDPSession): Promise<number> {
  const { metrics } = (await cdp.send("Performance.getMetrics")) as { metrics: { name: string; value: number }[] };
  return metrics.find((m) => m.name === "TaskDuration")!.value;
}

test("a full page of 25 cards with drawings costs next to nothing at rest", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "measured through Chromium's DevTools protocol");
  await visit(page, "=25", "Workflow 1");
  await expect(list(page).getByRole("listitem")).toHaveCount(25);
  await expect(list(page).locator('[data-illustration="flow"]')).toHaveCount(25);
  await page.mouse.move(0, 0);
  await settled(page);
  const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);
  expect(running).toBe(0);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  const start = await busy(cdp);
  await page.waitForTimeout(6_000);
  const spent = (await busy(cdp)) - start;
  test.info().annotations.push({ type: "idle main-thread time in 6 s", description: `${Math.round(spent * 1000)} ms` });
  expect(spent).toBeLessThan(0.25);
});

for (const theme of ["light", "dark"] as const) {
  test(`the list with drawings passes axe (${theme})`, async ({ page }) => {
    await visit(page, "", "Order sync", theme);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

test("a click on the drawing opens the card", async ({ page }) => {
  await visit(page);
  await card(page, "Lead finder").scrollIntoViewIfNeeded();
  // The card's stretched link lies over the drawing (one link per card), so the pointer goes to where it is drawn.
  const box = (await drawing(page, "Lead finder").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/\/workflows\/wf_/);
});

for (const viewport of [
  { name: "desktop", width: 1440, height: 900, strip: 76, svg: [250, 60] },
  { name: "phone", width: 390, height: 844, strip: 60, svg: [200, 48] },
]) {
  test(`every strip is one size, ${viewport.strip} px high, and titles line up across a row (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await visit(page);
    const boxes = await list(page)
      .getByRole("listitem")
      .evaluateAll((cards) =>
        cards
          .filter((c) => c.querySelector('[data-illustration="flow"]'))
          .map((c) => {
            const strip = c.querySelector('[data-illustration="flow"]')!;
            const svg = strip.querySelector("svg")!.getBoundingClientRect();
            return {
              top: Math.round(c.getBoundingClientRect().top),
              strip: strip.getBoundingClientRect().height,
              svg: [svg.width, svg.height],
              title: Math.round(c.querySelector("h2, h3")!.getBoundingClientRect().top),
            };
          }),
      );
    expect(boxes.length).toBeGreaterThan(3);
    for (const box of boxes) {
      expect(box.strip, JSON.stringify(box)).toBe(viewport.strip);
      expect(box.svg, JSON.stringify(box)).toEqual(viewport.svg);
    }
    // Cards in one row: their titles start at the same height.
    const rows = new Map<number, number[]>();
    for (const box of boxes) rows.set(box.top, [...(rows.get(box.top) ?? []), box.title]);
    for (const titles of rows.values()) expect(new Set(titles).size, JSON.stringify(boxes)).toBe(1);
  });
}

test("a mixed row on a wide screen: a card without a drawing keeps the space, empty, so its title lines up", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visit(page);
  // "Blank hooks" and "Old service" have no trio; the others do.
  const cards = await list(page)
    .getByRole("listitem")
    .evaluateAll((all) =>
      all.map((c) => ({
        strip: !!c.querySelector('[data-illustration="flow"]'),
        offset: Math.round(c.querySelector("h2, h3")!.getBoundingClientRect().top - c.getBoundingClientRect().top),
      })),
    );
  expect(cards.some((c) => c.strip) && cards.some((c) => !c.strip)).toBe(true);
  expect(new Set(cards.map((c) => c.offset)).size, JSON.stringify(cards)).toBe(1);
  // The space has nothing in sight: no line, no fill.
  const space = list(page).locator("[data-flow-space]").first();
  await expect(space).toHaveAttribute("aria-hidden", "true");
  const look = await space.evaluate((el) => ({ line: getComputedStyle(el).borderTopWidth, fill: getComputedStyle(el).backgroundColor, text: el.textContent }));
  expect(look).toEqual({ line: "0px", fill: "rgba(0, 0, 0, 0)", text: "" });
});

test("on a phone, one column: a card without a drawing keeps no empty space and starts at its title", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page);
  await expect(card(page, "Old service").locator("[data-flow-space]")).toBeHidden();
  const offsets = await list(page)
    .getByRole("listitem")
    .evaluateAll((all) =>
      all
        .filter((c) => !c.querySelector('[data-illustration="flow"]'))
        .map((c) => Math.round(c.querySelector("h2, h3")!.getBoundingClientRect().top - c.getBoundingClientRect().top)),
    );
  // The card's own padding only (16 px or less), no 60 px space above the title.
  for (const offset of offsets) expect(offset).toBeLessThan(24);
});
