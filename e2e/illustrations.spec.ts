// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Illustrations (src/ds/illustration, TOKENS.md "Illustrations") in a real browser, on the gallery: dark draws the
 * dots with a glow, light the dots with no glow; increased contrast and forced colours drop the dots and the glow
 * for a solid line; reduced transparency drops the glow and the wash; reduced motion leaves nothing moving, and
 * otherwise the one draw-in runs once. Every drawing is aria-hidden and the section is axe-clean in both themes.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const SECTION = 'section[aria-label^="Illustrations"]';

async function gallery(page: Page, query = "") {
  await page.goto(`/ds-gallery.html?${query}`);
  await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
  await page.locator(SECTION).scrollIntoViewIfNeeded();
}

/** What the browser draws for one drawing: the glow, the dots, the trace and the panel's wash. */
async function look(page: Page, name = "needsYou") {
  return page.locator(`${SECTION} [data-illustration="${name}"]`).evaluate((panel) => {
    const svg = panel.querySelector("svg")!;
    const dots = panel.querySelector(".oaf-illustration__dots")!;
    const trace = panel.querySelector(".oaf-illustration__trace")!;
    return {
      filter: getComputedStyle(svg).filter,
      dots: getComputedStyle(dots).display,
      traceOpacity: getComputedStyle(trace).opacity,
      traceWidth: getComputedStyle(trace).strokeWidth,
      background: getComputedStyle(panel).backgroundImage,
      colour: getComputedStyle(panel).color,
      hidden: panel.getAttribute("aria-hidden"),
    };
  });
}

test("dark: the dots glow in the tint; light: the same dots, no glow, a tint wash", async ({ page }) => {
  // The theme follows the device here (no ?theme=), so it can change under the open page.
  await page.emulateMedia({ colorScheme: "dark" });
  await gallery(page);
  await inTheme(page, "dark");
  const dark = await look(page);
  expect(dark.filter).toContain("drop-shadow");
  expect(dark.dots).not.toBe("none");
  expect(dark.hidden).toBe("true");
  await inTheme(page, "light");
  const light = await look(page);
  expect(light.filter).toBe("none");
  expect(light.dots).not.toBe("none");
  expect(light.background).toContain("radial-gradient");
});

for (const theme of ["light", "dark"] as const) {
  test(`increased contrast (${theme}): a solid 2 px line in full ink, no dots, no glow`, async ({ page }) => {
    await page.emulateMedia({ contrast: "more" });
    await gallery(page, `theme=${theme}`);
    await inTheme(page, theme);
    const fg = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.className = "text-fg";
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    });
    for (const name of ["needsYou", "agents", "runs"]) {
      const l = await look(page, name);
      expect(l.filter, name).toBe("none");
      expect(l.dots, name).toBe("none");
      expect(l.traceOpacity, name).toBe("1");
      expect(l.traceWidth, name).toBe("2px");
      expect(l.colour, name).toBe(fg);
    }
  });
}

test("forced colours: system ink, no dots, no glow, no wash", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await gallery(page, "theme=dark");
  await inTheme(page, "dark");
  const l = await look(page, "agents");
  expect(l.filter).toBe("none");
  expect(l.dots).toBe("none");
  expect(l.traceWidth).toBe("2px");
  expect(l.background).toBe("none");
});

test("reduced transparency: no glow, no wash", async ({ page, browserName }) => {
  // Playwright has no option for this media feature; Chromium's DevTools protocol emulates it.
  test.skip(browserName !== "chromium", "emulated through the Chromium DevTools protocol");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  await gallery(page, "theme=dark");
  await inTheme(page, "dark");
  expect(await page.evaluate(() => matchMedia("(prefers-reduced-transparency: reduce)").matches)).toBe(true);
  const l = await look(page, "onboarding");
  expect(l.filter).toBe("none");
  // The wash is mixed at 0%: transparent.
  expect(l.background).toMatch(/rgba\(\d+, \d+, \d+, 0\)/);
  expect(l.dots).not.toBe("none");
});

test("motion: one draw-in, left to right, that ends; under reduced motion nothing moves", async ({ page }) => {
  await gallery(page);
  const reveal = page.locator(`${SECTION} [data-illustration="workflows"] .oaf-illustration__reveal`);
  const timing = await reveal.evaluate((el) => {
    const a = el.getAnimations()[0] ?? null;
    return a && { name: (a as CSSAnimation).animationName, iterations: a.effect?.getTiming().iterations, duration: a.effect?.getTiming().duration };
  });
  // It may have finished already on a fast machine: then the animation is gone, which is what "never loops" means.
  if (timing) {
    expect(timing.name).toBe("oaf-illustration-draw");
    expect(timing.iterations).toBe(1);
    expect(timing.duration).toBe(640);
  }
  expect(await reveal.evaluate((el) => getComputedStyle(el).animationIterationCount)).toBe("1");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await gallery(page);
  await settled(page);
  expect(await page.locator(`${SECTION} .oaf-illustration__reveal`).evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName))).toEqual(
    expect.arrayContaining(["none"]),
  );
  expect(
    await page.evaluate((sel) => document.getAnimations().filter((a) => document.querySelector(sel)?.contains((a.effect as KeyframeEffect).target as Node)).length, SECTION),
  ).toBe(0);
});

for (const theme of ["light", "dark"] as const) {
  test(`illustrations have no axe violations (${theme})`, async ({ page }) => {
    await gallery(page, `theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page, SECTION)).toEqual([]);
    // Every drawing is hidden from assistive tech.
    expect(await page.locator(`${SECTION} .oaf-illustration:not([aria-hidden="true"])`).count()).toBe(0);
  });
}
