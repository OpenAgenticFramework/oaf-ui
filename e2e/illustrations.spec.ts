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

/**
 * The colour the browser paints at the centre of a drawing's largest node dot, and the drawing's tint. The dot that is
 * drawn is the copy inside the dotted `<use>`, which no DOM query reaches, so this reads the screen: a ring of dots
 * (the defect of a fill set only in the stylesheet) leaves the centre on the panel, a solid dot paints it in the tint.
 * The drawings probed have a node dot with no line through it.
 */
async function nodeDotCentre(page: Page, name: string) {
  const panel = page.locator(`${SECTION} [data-illustration="${name}"]`);
  await panel.scrollIntoViewIfNeeded();
  const at = await panel.evaluate((el) => {
    const svg = el.querySelector("svg")!;
    const dots = [...el.querySelectorAll<SVGCircleElement>("defs .nd")].sort((p, q) => q.r.baseVal.value - p.r.baseVal.value);
    const box = svg.getBoundingClientRect();
    const scale = box.width / svg.viewBox.baseVal.width;
    return { x: box.x + dots[0].cx.baseVal.value * scale, y: box.y + dots[0].cy.baseVal.value * scale, tint: getComputedStyle(el).color };
  });
  const shot = await page.screenshot({ clip: { x: Math.floor(at.x) - 1, y: Math.floor(at.y) - 1, width: 3, height: 3 } });
  const painted = await page.evaluate(async (b64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0);
    return [...ctx.getImageData(1, 1, 1, 1).data.slice(0, 3)];
  }, shot.toString("base64"));
  const tint = at.tint.match(/\d+/g)!.slice(0, 3).map(Number);
  return { painted, tint, distance: Math.max(...painted.map((v, i) => Math.abs(v - tint[i]))) };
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

for (const theme of ["light", "dark"] as const) {
  test(`forced colours (${theme}): system ink, no dots, no glow, no wash`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await gallery(page, `theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    const l = await look(page, "agents");
    expect(l.filter).toBe("none");
    expect(l.dots).toBe("none");
    expect(l.traceWidth).toBe("2px");
    expect(l.background).toBe("none");
    // The node dots are the same system ink as the lines, filled.
    const dot = await nodeDotCentre(page, "agents");
    expect(dot.distance, JSON.stringify(dot)).toBeLessThanOrEqual(24);
  });

  test(`reduced transparency (${theme}): no glow, no wash`, async ({ page, browserName }) => {
    // Playwright has no option for this media feature; Chromium's DevTools protocol emulates it.
    test.skip(browserName !== "chromium", "emulated through the Chromium DevTools protocol");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
    await gallery(page, `theme=${theme}`);
    await inTheme(page, theme);
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-transparency: reduce)").matches)).toBe(true);
    const l = await look(page, "onboarding");
    expect(l.filter).toBe("none");
    // The wash is mixed at 0%: transparent.
    expect(l.background).toMatch(/rgba\(\d+, \d+, \d+, 0\)/);
    expect(l.dots).not.toBe("none");
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`node dots are solid, painted in the tint at their centre (${theme})`, async ({ page }) => {
    await gallery(page, `theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    for (const name of ["needsYou", "agents", "runs", "exampleNews"]) {
      const dot = await nodeDotCentre(page, name);
      expect(dot.distance, `${name} ${JSON.stringify(dot)}`).toBeLessThanOrEqual(24);
    }
  });
}

test("increased contrast: node dots solid in full ink", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" });
  await gallery(page, "theme=dark");
  await inTheme(page, "dark");
  await settled(page);
  const dot = await nodeDotCentre(page, "needsYou");
  expect(dot.distance, JSON.stringify(dot)).toBeLessThanOrEqual(24);
});

test("sizes: a panel drawing at 1x in its 176 by 104 panel, the same in pixels at 200 % text", async ({ page }) => {
  await gallery(page, "theme=light");
  const size = () =>
    page.locator(`${SECTION} [data-illustration="runs"]`).evaluate((panel) => {
      const p = panel.getBoundingClientRect();
      const s = panel.querySelector("svg")!.getBoundingClientRect();
      return [p.width, p.height, s.width, s.height];
    });
  expect(await size()).toEqual([176, 104, 152, 80]);
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  expect(await size()).toEqual([176, 104, 152, 80]);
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
  const names = await page.locator(`${SECTION} .oaf-illustration__reveal`).evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName));
  expect(names.length).toBeGreaterThan(0);
  // Every reveal, not just one: none of them animates.
  expect(new Set(names)).toEqual(new Set(["none"]));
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

/** Home's example cards on a phone (the approved mockup): one line each, a 76 by 44 thumbnail beside the title. */
for (const width of [390, 360] as const) {
  for (const text of ["100", "200"] as const) {
    test(`Home on a ${width} px phone at ${text} % text: each example card keeps its thumbnail, a 44 px target and a readable title`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`/ds-gallery.html?screens&assistant=ready&onboarded&theme=light&at=${encodeURIComponent("/")}`);
      await expect(page.locator("#main")).toBeVisible();
      if (text === "200") await page.addStyleTag({ content: "html { font-size: 200% }" });
      const cards = page.locator("#main .home-example");
      await expect(cards).toHaveCount(4);
      const measured = await cards.evaluateAll((els) =>
        els.map((card) => {
          const panel = card.querySelector(".oaf-illustration")!.getBoundingClientRect();
          const svg = card.querySelector(".oaf-illustration svg")!.getBoundingClientRect();
          const title = card.querySelector<HTMLElement>(".home-example__title")!;
          const lineHeight = parseFloat(getComputedStyle(title).lineHeight);
          return {
            card: card.getBoundingClientRect().height,
            panel: [panel.width, panel.height],
            svg: [svg.width, svg.height],
            titleWidth: title.getBoundingClientRect().width,
            titleLines: Math.round(title.getBoundingClientRect().height / lineHeight),
            clipped: title.scrollWidth > title.clientWidth,
            thumbAbove: panel.bottom <= title.getBoundingClientRect().top,
          };
        }),
      );
      test.info().annotations.push({ type: "measured", description: JSON.stringify(measured) });
      for (const m of measured) {
        expect(m.panel).toEqual([76, 44]);
        expect(m.svg).toEqual([72, 34]);
        expect(m.card).toBeGreaterThanOrEqual(44);
        expect(m.clipped).toBe(false);
        // The title keeps room for its longest word: at 100 % it is one line (two at 360, where the kind goes under
        // it), at 200 % the kind goes under the title and it takes at most three.
        expect(m.titleLines).toBeLessThanOrEqual(text === "100" ? (width === 390 ? 1 : 2) : 3);
        expect(m.titleWidth).toBeGreaterThanOrEqual(text === "100" ? 150 : 180);
        // The thumbnail sits beside the title at 100 % and above the words at 200 % text.
        expect(m.thumbAbove).toBe(text === "200");
      }
      // No card reaches past the window (the page's h1 is checked by its own specs).
      expect(await cards.evaluateAll((els) => els.every((card) => card.getBoundingClientRect().right <= window.innerWidth))).toBe(true);
      if (text === "100") {
        await settled(page);
        expect(await axe(page, "#main .home-examples")).toEqual([]);
      }
    });
  }
}
