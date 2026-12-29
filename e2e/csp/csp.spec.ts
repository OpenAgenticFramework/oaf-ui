// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The CSP run's own checks (oaf-ui#188; playwright.csp.config.ts). The rest of the suite proves the
 * screens work under the policy; this proves the policy is there to work under, and that the
 * instrument the teardown reads -- the report file -- does receive a violation in this browser. A
 * suite that passed because nothing was enforced, or because no report could arrive, would look the
 * same as one that passed on its merits.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { CONTROL_MARK } from "./control";

const REPORTS = process.env.OAF_CSP_REPORT_FILE!;

function reportsFor(mark: string): string[] {
  return readFileSync(REPORTS, "utf8").split("\n").filter((l) => l.includes(mark));
}

async function violations(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = seen;
    document.addEventListener("securitypolicyviolation", (e) => seen.push(`${e.effectiveDirective} ${e.blockedURI}`));
  });
}

test("the app and the gallery are served with the policy and the other headers", async ({ request }) => {
  for (const path of ["/", "/ds-gallery.html", "/agents"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    const csp = res.headers()["content-security-policy"] ?? "";
    expect(csp, path).toContain("script-src 'self';");
    expect(csp, path).toContain("frame-ancestors 'none'");
    expect(res.headers()["x-frame-options"], path).toBe("DENY");
    expect(res.headers()["x-content-type-options"], path).toBe("nosniff");
    expect(res.headers()["referrer-policy"], path).toBe("no-referrer");
  }
});

test("the gallery renders under the policy with no violation", async ({ page }) => {
  await page.goto("/ds-gallery.html");
  await violations(page);
  await expect(page.locator("#root")).not.toBeEmpty();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
});

test("an inline script is blocked, and its violation reaches the report file", async ({ page }) => {
  await page.goto(`/ds-gallery.html?${CONTROL_MARK}=script`);
  await violations(page);
  const ran = await page.evaluate(() => {
    const s = document.createElement("script");
    s.textContent = "window.__inlineRan = true";
    document.head.appendChild(s);
    return (window as unknown as { __inlineRan?: boolean }).__inlineRan === true;
  });
  expect(ran, "an inline script ran: script-src is not being enforced").toBe(false);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __csp: string[] }).__csp.length)).toBeGreaterThan(0);
  await expect.poll(() => reportsFor(`${CONTROL_MARK}=script`).length, { timeout: 10_000 }).toBeGreaterThan(0);
});

test("a connection to an origin the policy does not name is refused", async ({ page }) => {
  await page.goto(`/ds-gallery.html?${CONTROL_MARK}=connect`);
  const refused = await page.evaluate(async () => {
    try {
      await fetch("https://not-the-api.invalid/v1/me");
      return false;
    } catch {
      return true;
    }
  });
  expect(refused).toBe(true);
  await expect.poll(() => reportsFor(`${CONTROL_MARK}=connect`).join("\n"), { timeout: 10_000 }).toContain("not-the-api.invalid");
});

test("the page refuses to be framed, and says so in a report", async ({ page, baseURL }) => {
  // Another document puts the app in a frame; frame-ancestors 'none' keeps the app's document out.
  // Not waiting for the load event: a refused frame never fires it in every browser.
  await page.setContent(`<iframe id="f" src="${baseURL}/${CONTROL_MARK}/frame"></iframe>`, { waitUntil: "commit" });
  await expect.poll(() => reportsFor('"violated-directive":"frame-ancestors"').length, { timeout: 10_000 }).toBeGreaterThan(0);
  for (const frame of page.frames().filter((f) => f !== page.mainFrame())) {
    // `count` does not wait: a refused frame holds an error page or nothing, never the app's root.
    expect(await frame.locator("#root").count().catch(() => 0)).toBe(0);
  }
});

for (const scheme of ["light", "dark"] as const) {
  test(`the built app paints the system's theme (${scheme}) before its module runs, under the policy`, async ({ browser }) => {
    // TOKENS.md › Themes: theme-boot.js, a script of this origin, sets the class before the stylesheet
    // and the app. With the app's scripts refused, what shows is that script and the stylesheet alone.
    const context = await browser.newContext({ colorScheme: scheme });
    const page = await context.newPage();
    await page.route(/\/assets\/.*\.js$/, (route) => route.abort());
    await page.goto("/");
    await expect(page.locator("html")).toHaveClass(scheme === "dark" ? /\bdark\b/ : /^(?!.*\bdark\b).*$/);
    const dark = await page.evaluate(() => {
      const [r, g, b] = getComputedStyle(document.documentElement).backgroundColor.match(/[\d.]+/g)!.map(Number);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
    });
    expect(dark, "the page's background as first painted").toBe(scheme === "dark");
    await context.close();
  });
}
