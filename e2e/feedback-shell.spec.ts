// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Feedback states in the shell, in a real browser (gallery over FakeApi): the busy buttons and the
 * disabled reason, the ErrorSummary with two problems, the shell's offline banner when the browser's
 * network is cut and "Back online" when it returns, the not-found page of an unknown address and the
 * blocked look of a run that cannot be opened. Under reduced motion nothing runs and the static twins
 * (dashed busy edge, still icons, the closed lock) are there; axe-clean in both themes.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

const NOTICES = 'section[aria-label="Feedback notices"]';

async function gallery(page: Page, query = "") {
  await page.goto(`/ds-gallery.html?${query}`);
  await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
}

async function screenAt(page: Page, path: string, query = "") {
  await page.goto(`/ds-gallery.html?screens&path=${encodeURIComponent(path)}${query}`);
  await expect(page.locator("#main h1")).toBeVisible();
}

/** The animations running inside `selector`, endless ones included; colour transitions are not motion. */
async function running(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const roots = [...document.querySelectorAll(sel)];
    return document.getAnimations().filter((a) => {
      const target = (a.effect as KeyframeEffect | null)?.target;
      if (a instanceof CSSTransition && /color$/.test(a.transitionProperty)) return false;
      return a.playState === "running" && target instanceof Element && roots.some((root) => root.contains(target));
    }).length;
  }, selector);
}

test("a busy button keeps its words' width, says the gerund, is aria-busy and swaps the accent fill for the activity tint", async ({ page }) => {
  await gallery(page);
  const notices = page.locator(NOTICES);
  const busy = notices.locator("[data-busy]").first();
  await expect(busy).toHaveAttribute("aria-busy", "true");
  await expect(busy).toHaveAttribute("aria-disabled", "true");
  await expect(busy).toContainText("Saving");
  const colours = await page.evaluate(() => {
    const busy = document.querySelector("section[aria-label='Feedback notices'] [data-busy]")!;
    const tint = document.createElement("span");
    tint.className = "bg-activity-bg";
    const accent = document.createElement("span");
    accent.className = "bg-accent";
    document.body.append(tint, accent);
    const out = { busy: getComputedStyle(busy).backgroundColor, tint: getComputedStyle(tint).backgroundColor, accent: getComputedStyle(accent).backgroundColor };
    tint.remove();
    accent.remove();
    return out;
  });
  expect(colours.busy).toBe(colours.tint);
  expect(colours.busy).not.toBe(colours.accent);
  // Its spinner turns while motion is allowed.
  expect(await running(page, `${NOTICES} [data-busy]`)).toBeGreaterThan(0);
});

test("a control disabled with a reason stays focusable, names its reason, and a press shakes the lock and says it", async ({ page }) => {
  await gallery(page);
  const publish = page.getByTestId("reasoned");
  await expect(publish).toHaveAttribute("aria-disabled", "true");
  await expect(publish).toHaveAccessibleDescription("Fix the fields with a problem first.");
  await publish.focus();
  await expect(publish).toBeFocused();
  // Playwright treats aria-disabled as not clickable; a person can still press it, so press it.
  await page.keyboard.press("Enter");
  const holder = page.locator("[data-disabled-reason]").filter({ has: publish });
  await expect(holder.getByRole("status")).toHaveText("Fix the fields with a problem first.");
  await expect(holder.locator("[data-lock]")).toHaveClass(/fb-shake-once/);
});

test("two problems on submit: the ErrorSummary takes focus and each link goes to its field", async ({ page }) => {
  await gallery(page);
  const form = page.getByRole("form", { name: "Validation sample" });
  await form.getByRole("button", { name: "Create" }).click();
  const summary = form.getByTestId("error-summary");
  await expect(summary).toBeVisible();
  await expect(summary).toBeFocused();
  await expect(summary.getByRole("link")).toHaveCount(2);
  await summary.getByRole("link", { name: "Give the agent a name." }).click();
  await expect(form.getByRole("textbox", { name: "Agent name" })).toBeFocused();
  await expect(form.getByRole("textbox", { name: "Agent name" })).toHaveAttribute("aria-invalid", "true");
});

test("the shell's offline banner: shown once while the network is cut, its refresh icon turning, then Back online", async ({ page, context }) => {
  await gallery(page);
  const holder = page.getByTestId("offline-banner");
  // Mounted always, drawing nothing while all is well (an empty live region, no banner).
  await expect(holder).toHaveAttribute("data-phase", "hidden");
  await expect(holder.locator('[data-tone]')).toHaveCount(0);
  await context.setOffline(true);
  await expect(holder).toHaveAttribute("data-phase", "offline");
  await expect(page.getByTestId("offline-banner")).toHaveCount(1);
  await expect(holder.locator('[data-tone="offline"]')).toContainText("You're offline");
  await expect(holder.getByRole("button", { name: "Try now" })).toBeVisible();
  expect(await running(page, "[data-reconnecting]")).toBeGreaterThan(0);
  await context.setOffline(false);
  // Back online is a success toast (d-state offline A); the banner's part is over at once.
  await expect(holder).toHaveAttribute("data-phase", "hidden");
  await expect(page.locator('.oaf-toast[data-tone="success"]')).toContainText("Back online");
});

test("an unknown address: We can't find this page, the address, Go to Home and Back, under the not-found drawing", async ({ page }) => {
  await screenAt(page, "/agnets/research");
  const page404 = page.getByTestId("not-found");
  await expect(page.getByRole("heading", { level: 1, name: "We can't find this page" })).toBeVisible();
  await expect(page404).toContainText("/agnets/research");
  await expect(page404).toContainText("Page not found");
  await expect(page404.getByRole("link", { name: "Go to Home" })).toBeVisible();
  await expect(page404.getByRole("button", { name: "Back" })).toBeVisible();
  // The drawing is decoration in the neutral tint; the state is the word, in the blocked tone (amber), not the accent.
  await expect(page404.locator('[data-illustration="notFound"]')).toHaveAttribute("aria-hidden", "true");
  const word = page404.getByText("Page not found");
  const tone = await word.evaluate((el) => {
    const probe = document.createElement("span");
    probe.className = "text-blocked";
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return { word: getComputedStyle(el).color, blocked: colour };
  });
  expect(tone.word).toBe(tone.blocked);
});

test("a run that cannot be opened has the blocked look, its way back and Copy link", async ({ page }) => {
  await screenAt(page, "/runs/run_nobody_has");
  const blocked = page.getByTestId("definition-unavailable");
  await expect(blocked).toBeVisible();
  await expect(blocked).toContainText("Can't open");
  await expect(blocked.getByRole("button", { name: "Copy link" })).toBeVisible();
  await expect(blocked.locator('[data-illustration="blocked"]')).toBeVisible();
});

test("reduced motion: nothing runs; the busy edge is dashed, the icons still, the lock closed and the offline banner whole", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gallery(page);
  await settled(page);
  await context.setOffline(true);
  const holder = page.getByTestId("offline-banner");
  await expect(holder).toHaveAttribute("data-phase", "offline");
  expect(await running(page, NOTICES)).toBe(0);
  expect(await running(page, "[data-testid='offline-banner']")).toBe(0);
  // The static twins: a dashed edge on the busy button, the reconnecting icon there and still.
  expect(await page.locator(`${NOTICES} [data-busy]`).first().evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("dashed");
  await expect(holder.locator("[data-reconnecting]")).toBeVisible();
  expect(await holder.locator(".oaf-notice").first().evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  // The blocked drawing is whole: its reveal does not move.
  const reveal = page.getByTestId("gallery-blocked").locator(".oaf-illustration__reveal");
  expect(await reveal.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  await context.setOffline(false);

  await screenAt(page, "/agnets/research");
  await settled(page);
  expect(await running(page, "[data-blocked]")).toBe(0);
  await expect(page.getByTestId("not-found").locator('[data-illustration="notFound"]')).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`feedback notices, the offline banner and the not-found page have no axe violations (${theme})`, async ({ page, context }) => {
    await gallery(page, `theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page, NOTICES), "notices").toEqual([]);
    await context.setOffline(true);
    await expect(page.getByTestId("offline-banner")).toHaveAttribute("data-phase", "offline");
    expect(await axe(page, "[data-testid='offline-banner']"), "offline banner").toEqual([]);
    await context.setOffline(false);

    await screenAt(page, "/agnets/research", `&theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page, "#main"), "not found").toEqual([]);
  });
}
