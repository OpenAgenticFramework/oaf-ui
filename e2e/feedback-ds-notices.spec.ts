// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Feedback states, the notices of the design system in a real browser (gallery over FakeApi): the
 * banner's tone tint and icon (no stripe), the invalid field's 2 px edge and its message, the edit lock in the
 * blocked tone, the network failure's offline variant, the empty state's tile, and the disabled look.
 * Under reduced motion nothing runs and the static picture is complete; axe-clean in both themes.
 */
import { expect, test, type Page } from "./fixtures";
import { axe, inTheme, settled } from "./helpers";

async function gallery(page: Page, query = "") {
  await page.goto(`/ds-gallery.html?${query}`);
  await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
}

const section = (page: Page, name: string) => page.locator(`section[aria-label="${name}"]`);

/**
 * The animations still running inside `selector`, endless ones included. A colour transition is not
 * motion (the theme class lands after the first paint and fades the surfaces into it), so it is left out.
 */
async function running(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
    return document.getAnimations().filter((a) => {
      const target = (a.effect as KeyframeEffect | null)?.target;
      if (a instanceof CSSTransition && /color$/.test(a.transitionProperty)) return false;
      return a.playState === "running" && target instanceof Element && root?.contains(target);
    }).length;
  }, selector);
}

test("banner: no stripe and no coloured edge; the tone's icon on its tint, the title", async ({ page }) => {
  await gallery(page);
  await settled(page);
  const banner = section(page, "Banner").locator('[data-tone="danger"]').first();
  await expect(banner).toHaveClass(/oaf-notice/);
  const look = await banner.evaluate((el) => {
    const icon = el.querySelector("svg");
    const s = getComputedStyle(el);
    return { stripe: getComputedStyle(el, "::before").content, edge: s.borderTopColor, icon: icon ? getComputedStyle(icon).color : "" };
  });
  // TOKENS.md "No coloured borders": the edge is clear (forced colours still draws it), the icon carries the tone.
  expect(look.stripe).toBe("none");
  expect(look.edge).toBe("rgba(0, 0, 0, 0)");
  expect(look.icon).not.toBe("");
});

test("field error: a 2 px edge in the ink (never red) and a red icon beside the message", async ({ page }) => {
  await gallery(page);
  const email = section(page, "Form").getByRole("textbox", { name: "Email" });
  await expect(email).toHaveAttribute("aria-invalid", "true");
  const edge = await email.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.color = "var(--oaf-color-fg)";
    el.parentElement!.append(probe);
    const ink = getComputedStyle(probe).color;
    probe.remove();
    return { width: getComputedStyle(el).borderTopWidth, colour: getComputedStyle(el).borderTopColor, ink };
  });
  expect(edge.width).toBe("2px");
  expect(edge.colour).toBe(edge.ink);
  const message = section(page, "Form").locator("[data-field-error]");
  await expect(message).toContainText("Enter a valid email address.");
  await expect(message.locator("svg")).toBeVisible();
});

test("edit lock in the blocked tone; a network failure reads as offline; the empty state's drawing", async ({ page }) => {
  await gallery(page);
  const patterns = section(page, "Patterns");
  // The gallery has two edit locks (a short name and a long unbroken one, oaf-ui#140): this check is the short one.
  await expect(patterns.locator('[data-tone="blocked"]').filter({ hasText: "Ana is editing" })).toContainText("Ana is editing");
  await expect(patterns.locator('[role="alert"][data-tone="offline"]')).toContainText("The service cannot be reached.");
  await expect(patterns.locator('[role="alert"][data-tone="offline"]')).toContainText("What you entered is still here.");
  const drawing = patterns.locator("[data-illustration]");
  await expect(drawing).toBeVisible();
  // The empty state's drawing panel (TOKENS.md "Illustrations"): 176 by 104 at the default text size.
  expect(await drawing.evaluate((el) => [getComputedStyle(el).width, getComputedStyle(el).height])).toEqual(["176px", "104px"]);
});

test("disabled is a look of its own, not a fade", async ({ page }) => {
  await gallery(page);
  const disabled = section(page, "Buttons").getByRole("button", { name: "Disabled" });
  expect(await disabled.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
});

test("reduced motion: nothing runs in the notices and the static picture is complete", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gallery(page);
  await settled(page);
  for (const name of ["Banner", "Form", "Patterns", "Lock line (panel head, row 2)"]) {
    expect(await running(page, `section[aria-label="${name}"]`), name).toBe(0);
  }
  // The drawing is whole (its reveal never moves), the banners in place.
  const reveal = section(page, "Patterns").locator("[data-illustration] .oaf-illustration__reveal").first();
  expect(await reveal.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
  expect(await section(page, "Banner").locator(".oaf-notice").first().evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
});

for (const theme of ["light", "dark"] as const) {
  test(`notices have no axe violations (${theme})`, async ({ page }) => {
    await gallery(page, `theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    for (const name of ["Banner", "Form", "Patterns", "Buttons", "Lock line (panel head, row 2)"]) {
      expect(await axe(page, `section[aria-label="${name}"]`), name).toEqual([]);
    }
  });
}

test("a page whose list cannot reach the service shows the offline variant of the page banner", async ({ page }) => {
  // A 503 is the service answering; only a fetch that never arrives is a network failure. So the
  // fake's network is cut (`?profile` exposes the switch) and the list is opened from inside the app.
  await page.goto(`/ds-gallery.html?screens&profile&at=${encodeURIComponent("/connections")}`);
  // The cut waits for the first page, not just the shell: `#main` is up before the page's own reads,
  // and the list reads the role's actions (`useMyActions`) as a suspense read. Cut before the first
  // page has read them and the list's first read of them fails with no data, so the page area shows its
  // read error (with Try again) and the list's banner is never drawn. The Connections
  // heading is drawn by the frame that reads them, once they are in.
  await expect(page.locator("#main").getByRole("heading", { level: 1, name: "Connections" })).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { __oafNetworkDown(down: boolean): void }).__oafNetworkDown(true);
    window.history.pushState(null, "", "/agents");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  const banner = page.locator("#main").getByRole("alert");
  await expect(banner).toHaveAttribute("data-tone", "offline", { timeout: 15_000 });
  await expect(banner).toContainText("The service cannot be reached.");
  await expect(banner.locator("svg").first()).toHaveClass(/lucide-wifi-off/);
});

test("a page whose first read fails offline keeps the shell: the error in the page area, the drawer and the offline notice", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // The account page reads nothing of the role's actions: the network is cut before any page has read them,
  // so the Agents list's first read (`useMyActions`, a suspense read of `/v1/roles`) fails with no data.
  await page.goto(`/ds-gallery.html?screens&profile&at=${encodeURIComponent("/account")}`);
  await expect(page.locator("#main h1")).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { __oafNetworkDown(down: boolean): void }).__oafNetworkDown(true);
    window.history.pushState(null, "", "/agents");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  // The error is the page's, inside the page area, with Try again.
  const error = page.locator("#main").getByTestId("page-read-error");
  await expect(error.getByRole("alert")).toHaveAttribute("data-tone", "offline", { timeout: 15_000 });
  await expect(error.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.getByRole("main")).toHaveCount(1);
  // The shell stays: the drawer with its navigation, and the offline notice above the page.
  const drawer = page.getByRole("complementary", { name: "Main navigation" });
  await expect(drawer.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Runs" })).toBeEnabled();
  await expect(page.getByTestId("offline-banner").locator('[data-tone="offline"]')).toBeVisible();
  await settled(page);
  expect(await axe(page)).toEqual([]);
  // The network is back: Try again reads again and the list is drawn in place.
  await page.evaluate(() => (window as unknown as { __oafNetworkDown(down: boolean): void }).__oafNetworkDown(false));
  await error.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#main").getByRole("heading", { level: 1, name: "Agents" })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator("#main").getByTestId("page-read-error")).toHaveCount(0);
});

test("on a phone, the drawer opens offline over a page whose first read failed, and takes the person elsewhere", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  // Below the dock width the drawer is drawn only when opened: its workspace switcher's memberships are
  // read with the shell, so opening it offline does not swap the whole frame for a read error.
  await page.goto(`/ds-gallery.html?screens&profile&at=${encodeURIComponent("/account")}`);
  await expect(page.locator("#main h1")).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { __oafNetworkDown(down: boolean): void }).__oafNetworkDown(true);
    window.history.pushState(null, "", "/agents");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  const error = page.locator("#main").getByTestId("page-read-error");
  await expect(error.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Open menu" }).click();
  const dialog = page.getByRole("dialog", { name: "Main navigation" });
  await expect(dialog.getByRole("combobox", { name: "Workspace" })).toBeVisible();
  await expect(error).toHaveCount(1);
  await dialog.getByRole("link", { name: "Runs" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(error).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open menu" })).toBeVisible();
});

// ---- back online, a page whose first read failed reads again by itself (follow-up of #255) ----------

/**
 * Cuts or restores both the fake service and the browser's own network (`offline` and `online` events).
 * On the way back the service comes first: the browser's `online` event is what a real return looks like,
 * and the page reads again on it.
 */
async function network(page: Page, down: boolean) {
  const fake = (d: boolean) => page.evaluate((v) => (window as unknown as { __oafNetworkDown(down: boolean): void }).__oafNetworkDown(v), d);
  if (down) {
    await page.context().setOffline(true);
    await fake(true);
  } else {
    await fake(false);
    await page.context().setOffline(false);
  }
}

/** Opens the account page, cuts the fake service, and goes to Agents: its first read fails in the page area. */
async function agentsReadFailed(page: Page) {
  await page.goto(`/ds-gallery.html?screens&profile&at=${encodeURIComponent("/account")}`);
  await expect(page.locator("#main h1")).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { __oafNetworkDown(down: boolean): void }).__oafNetworkDown(true);
    window.history.pushState(null, "", "/agents");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  const error = page.locator("#main").getByTestId("page-read-error");
  await expect(error.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 15_000 });
  return error;
}

for (const width of [1280, 360]) {
  test(`back online, a page whose first read failed reads again by itself, without Try again (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    const error = await agentsReadFailed(page);
    await page.context().setOffline(true);
    await expect(page.getByTestId("offline-banner").locator('[data-tone="offline"]')).toBeVisible();
    // Still offline: the error stays, nothing is read again by itself.
    await page.waitForTimeout(1_000);
    await expect(error).toBeVisible();
    // The network is back: the page reads again and the list is drawn, with no click.
    await network(page, false);
    await expect(page.locator("#main").getByRole("heading", { level: 1, name: "Agents" })).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("#main").getByTestId("page-read-error")).toHaveCount(0);
  });

  test(`a page chunk that failed to load offline is loaded when the network is back (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    await page.goto(`/ds-gallery.html?screens&profile&at=${encodeURIComponent("/account")}`);
    await expect(page.locator("#main h1")).toBeVisible();
    // "Your role" has its own chunk, not loaded yet: offline, its import fails.
    await network(page, true);
    await page.evaluate(() => {
      window.history.pushState(null, "", "/account/role");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    const error = page.locator("#main").getByTestId("page-read-error");
    await expect(error.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 15_000 });
    await network(page, false);
    await expect(page.locator("#main").getByRole("heading", { level: 1, name: "Your role" })).toBeVisible({ timeout: 15_000 });
    await expect(error).toHaveCount(0);
  });
}

test("after Try again on a page error the focus is on the page area, failed again or drawn (1280 px)", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const error = await agentsReadFailed(page);
  const focused = () => page.evaluate(() => document.activeElement?.id ?? document.activeElement?.tagName);
  await error.getByRole("button", { name: "Try again" }).click();
  await expect(error.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 15_000 });
  expect(await focused()).toBe("main");
  await page.evaluate(() => (window as unknown as { __oafNetworkDown(down: boolean): void }).__oafNetworkDown(false));
  await error.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator("#main").getByRole("heading", { level: 1, name: "Agents" })).toBeVisible({ timeout: 15_000 });
  expect(await focused()).toBe("main");
});
