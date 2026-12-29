// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The page ground (TOKENS.md "Page ground"): the diagram canvas's dot grid on the root's background of every page,
 * in both themes, scrolling with the document; loose text on a plate of the page colour; no dots under increased
 * contrast, in forced colours and on paper. The page dot carries as much ink as the agent canvas's dot, measured in
 * pixels at 1x and 2x.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const screen = (path: string, theme: "light" | "dark") => `${HARNESS}?screens&path=${encodeURIComponent(path)}&theme=${theme}`;
const TRANSPARENT = "rgba(0, 0, 0, 0)";

async function open(page: Page, path: string, theme: "light" | "dark") {
  await page.goto(screen(path, theme));
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.locator("h1").first()).toBeVisible();
}

/** What draws the ground: the root's background, the fills that could cover it, and the colours it should match. */
async function ground(page: Page) {
  return page.evaluate(() => {
    const colour = (value: string) => {
      const probe = document.createElement("div");
      probe.style.color = value;
      document.body.append(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    };
    const root = getComputedStyle(document.documentElement);
    return {
      image: root.backgroundImage,
      size: root.backgroundSize,
      attachment: root.backgroundAttachment,
      rootFill: root.backgroundColor,
      body: getComputedStyle(document.body).backgroundColor,
      shell: getComputedStyle(document.querySelector(".oaf-shell")!).backgroundColor,
      main: getComputedStyle(document.querySelector("#main")!).backgroundColor,
      page: colour("var(--oaf-color-bg-page)"),
      border: colour("var(--oaf-color-border)"),
    };
  });
}

/** The plate behind the page title: its fill, its spread and whether it holds the title's box. */
async function titlePlate(page: Page) {
  return page.evaluate(() => {
    const h1 = document.querySelector<HTMLElement>("#main h1")!;
    const plate = h1.closest<HTMLElement>(".oaf-plate");
    if (!plate) return null;
    const s = getComputedStyle(plate);
    const p = plate.getBoundingClientRect();
    const t = h1.getBoundingClientRect();
    return { fill: s.backgroundColor, shadow: s.boxShadow, holdsTitle: t.left >= p.left && t.right <= p.right + 0.5 && t.top >= p.top && t.bottom <= p.bottom + 0.5 };
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`every page draws the dot grid on the root, in the border colour, 2 px every 24 px (${theme})`, async ({ page }) => {
    for (const path of ["/", "/runs", "/agents"]) {
      await open(page, path, theme);
      const g = await ground(page);
      expect(g.image, path).toContain("radial-gradient");
      expect(g.image, path).toContain(g.border);
      expect(g.image, path).toMatch(/1px, rgba\(0, 0, 0, 0\) 1\.5px/);
      expect(g.size, path).toBe("24px 24px");
      // On the document, not a fixed layer: it scrolls with the page.
      expect(g.attachment, path).toBe("scroll");
      expect(g.rootFill, path).toBe(g.page);
      // Nothing between the root and the page paints over it.
      for (const fill of [g.body, g.shell, g.main]) expect(fill, path).toBe(TRANSPARENT);
    }
  });

  test(`the page title sits on a plate of the page colour, and the page passes axe (${theme})`, async ({ page }) => {
    for (const path of ["/", "/runs", "/agents", "/workflows", "/connections"]) {
      await open(page, path, theme);
      const plate = await titlePlate(page);
      expect(plate, path).not.toBeNull();
      const g = await ground(page);
      expect(plate!.fill, path).toBe(g.page);
      expect(plate!.shadow, path).toBe(`${g.page} 0px 0px 0px 8px`);
      expect(plate!.holdsTitle, path).toBe(true);
      await settled(page);
      expect(await axe(page), `${path} ${theme}`).toEqual([]);
    }
  });
}

test("no dots under increased contrast, in forced colours and on paper", async ({ page }) => {
  for (const media of [{ contrast: "more" }, { forcedColors: "active" }, { media: "print" }] as const) {
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ contrast: null, forcedColors: null, media: null, ...media });
      await open(page, "/", theme);
      expect((await ground(page)).image, `${JSON.stringify(media)} ${theme}`).toBe("none");
    }
  }
  // On paper the plates keep no spread and nothing casts a shadow.
  await page.emulateMedia({ contrast: null, forcedColors: null, media: "print" });
  await open(page, "/", "light");
  expect((await titlePlate(page))!.shadow).toBe("none");
  // Back on screen the grid returns.
  await page.emulateMedia({ media: "screen" });
  expect((await ground(page)).image).toContain("radial-gradient");
});

test("the grid does not change the layout: the title starts where it did without a plate", async ({ page }) => {
  await open(page, "/runs", "light");
  const at = () => page.locator("[data-page-header] h1").evaluate((h) => JSON.stringify(h.getBoundingClientRect()));
  const withPlate = await at();
  await page.addStyleTag({ content: ".oaf-plate { box-shadow: none !important; background: none !important; } html { background-image: none !important; }" });
  expect(await at()).toBe(withPlate);
});

/**
 * The ink of one dot: the summed luminance difference from the ground over a 240 px square (ten by ten cells), per
 * cell, in CSS pixels. Read from a screenshot after `hide` leaves only the ground painted.
 */
async function dotInk(page: Page, hide: string, dpr: number): Promise<number> {
  await page.addStyleTag({ content: hide });
  const shot = await page.screenshot({ clip: { x: 600, y: 300, width: 240, height: 240 } });
  return page.evaluate(
    async ({ b64, dpr }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, img.width, img.height).data;
      const lin = (byte: number) => {
        const v = byte / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      const lum = (i: number) => 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
      // The ground is the commonest colour.
      const seen = new Map<string, number>();
      let ground = 0;
      let best = 0;
      for (let i = 0; i < d.length; i += 4) {
        const key = `${d[i]},${d[i + 1]},${d[i + 2]}`;
        const n = (seen.get(key) ?? 0) + 1;
        seen.set(key, n);
        if (n > best) {
          best = n;
          ground = i;
        }
      }
      const base = lum(ground);
      let ink = 0;
      for (let i = 0; i < d.length; i += 4) ink += Math.abs(lum(i) - base);
      return ink / (dpr * dpr) / 100;
    },
    { b64: shot.toString("base64"), dpr },
  );
}

for (const dpr of [1, 2]) {
  for (const theme of ["light", "dark"] as const) {
    test(`the page dot is as strong as the agent canvas's dot (${dpr}x, ${theme})`, async ({ newContext }) => {
      const context = await newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: dpr });
      const page = await context.newPage();
      await open(page, "/", theme);
      const home = await dotInk(page, "body { visibility: hidden !important; }", dpr);
      await page.goto(`${HARNESS}?screens&path=${encodeURIComponent("/agents/agt_1")}&theme=${theme}&chat_agent`);
      await expect(page.locator(".oaf-agent-page")).toBeVisible();
      const canvas = await dotInk(page, "body { visibility: hidden !important; } .oaf-agent-page { visibility: visible !important; } .oaf-agent-page * { visibility: hidden !important; }", dpr);
      expect(canvas, "the canvas draws dots").toBeGreaterThan(0);
      // Measured equal (ratio 1.00) in Chromium and WebKit; a 1 px dot gave 0.19 to 0.25 (measurements/page-ground.md).
      expect(home / canvas, `page ${home.toFixed(4)} vs canvas ${canvas.toFixed(4)}`).toBeGreaterThan(0.8);
      await context.close();
    });
  }
}
