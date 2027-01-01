// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The provider connections screen in a real browser (oaf-ui#6), against `FakeApi` through the
 * development harness.
 *
 * **Why the fake and not the stack.** The plan's step 4 asks for these paths against `docker compose
 * up`. `createProvider` tests the key against the provider's own address (it answers 201 and stores
 * the provider as `failing` when the key is refused) — so a run against the stack needs a live credential for
 * Anthropic or OpenAI and outbound reach to it. A suite whose result depends on somebody's paid key
 * is a suite that reports the key, not the screen. What is proven here is the screen, the browser's
 * own form behaviour, and axe.
 *
 * **Where the wire-level claim actually lives.** The plan's key assertion is that no network
 * *response* carries the pasted key. In this harness `FakeApi` answers inside the page, so those
 * bodies never become responses Playwright can observe; what `page.on("response")` sees here is the
 * development server's own modules. That half is covered — a key written into a source file would
 * fail it — and the service half is measured in `src/screens/connections/Providers.test.tsx`, which
 * wraps the fake's transport and reads the body of every response the client received. A mutation
 * that echoes the key from `createProvider` fails that test and passes everything in this file.
 *
 * Secrets, model defaults and spend limits are not here: they were trimmed out of oaf-ui#6 by the
 * factory-first classification, and their specs land with them.
 */
import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
/** Deliberately a value no source file contains, so finding it anywhere means the screen leaked it. */
const KEY = "sk-e2e-pasted-7f3c9a21-never-echo";

async function visit(page: Page, query = "") {
  await page.goto(`${HARNESS}?screens&path=%2Fconnections${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

test("the providers are listed with what is known about each key", async ({ page }) => {
  await visit(page, "&providers&theme=light");
  // The section's name is in the outline for a screen reader, not drawn (the link above says it).
  await expect(page.getByRole("heading", { level: 2, name: "AI providers" })).toHaveClass(/\bsr-only\b/);
  await expect(page.getByRole("listitem").filter({ hasText: /Anthropic prod/ })).toContainText("Key works");
  await expect(page.getByRole("listitem").filter({ hasText: /OpenAI spare/ })).toContainText("Key refused");
  const ollama = page.getByRole("listitem").filter({ hasText: /Local Ollama/ });
  await expect(ollama).toContainText("No key needed");
  // What it is, then the address as people say it (mockup V4).
  await expect(ollama).toContainText("Ollama · localhost:11434");
  // Colour is never the only carrier: every state has its own icon beside its own words.
  await expect(page.getByRole("listitem").filter({ hasText: /Anthropic prod/ }).locator("[data-icon]")).toHaveCount(1);
});

test("add_provider_key_tested_and_never_shown_again", async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", (response) => {
    void response
      .text()
      .then((text) => bodies.push(text))
      .catch(() => {
        // A redirect or a body already consumed carries nothing to check.
      });
  });
  await visit(page, "&theme=light");

  await page.getByRole("button", { name: "Add a provider" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Anthropic prod");
  await dialog.getByLabel("API key").fill(KEY);
  await dialog.getByRole("button", { name: "Add and test" }).click();

  // It was stored and tested, and the screen says what the test found.
  await expect(page.getByRole("status")).toContainText("Anthropic prod is added. Its key works and 3 models were found.");
  await expect(page.getByRole("listitem").filter({ hasText: /Anthropic prod/ })).toContainText("Key works");

  // And the key is gone: not on the page, not in the address, not in either storage, and in none of
  // the responses this browser received.
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("API key")).toHaveCount(0);
  expect(await page.content()).not.toContain(KEY);
  expect(new URL(page.url()).href).not.toContain(KEY);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain(KEY);
  expect(bodies.filter((b) => b.includes(KEY))).toEqual([]);
});

test("a key the provider refuses is added as failing, and the notice says so", async ({ page }) => {
  await visit(page, `&reject=${encodeURIComponent(KEY)}`);
  await page.getByRole("button", { name: "Add a provider" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Wrong key");
  await dialog.getByLabel("API key").fill(KEY);
  await dialog.getByRole("button", { name: "Add and test" }).click();

  await expect(page.getByText(/Wrong key is added, but the provider refused the key\./)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: /Wrong key/ })).toContainText("Key refused");
});

test("the form asks for an address only for the kinds addressed by one", async ({ page }) => {
  await visit(page);
  await page.getByRole("button", { name: "Add a provider" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Address")).toHaveCount(0);

  // The kinds are cards in the sheet (mockup V4), one radio each.
  await dialog.getByRole("radio", { name: "Ollama" }).check();
  await expect(dialog.getByLabel("Address")).toBeVisible();
  await expect(dialog.getByLabel("API key")).toHaveCount(0);
  await expect(dialog.getByText("This provider needs no key.")).toBeVisible();
  // Bedrock cannot have a key stored for it until M10 signs SigV4, so it is not offered at all.
  await expect(dialog.getByRole("radio", { name: "AWS Bedrock" })).toHaveCount(0);
});

test("the replace-key form opens empty, and a replaced key is not shown either", async ({ page }) => {
  await visit(page, "&providers");
  await page.getByRole("button", { name: "Actions for Anthropic prod" }).click();
  await page.getByRole("menuitem", { name: "Replace the key" }).click();
  const dialog = page.getByRole("dialog");
  // A value field is never filled from the server.
  await expect(dialog.getByLabel("API key")).toHaveValue("");

  await dialog.getByLabel("API key").fill(KEY);
  await dialog.getByRole("button", { name: "Replace the key" }).click();
  await expect(page.getByRole("status")).toContainText("The key for Anthropic prod is replaced");
  expect(await page.content()).not.toContain(KEY);
});

test("a provider is tested, renamed and removed from its own actions", async ({ page }) => {
  await visit(page, "&providers");

  await page.getByRole("button", { name: "Actions for OpenAI spare" }).click();
  await page.getByRole("menuitem", { name: "Test the key" }).click();
  await expect(page.getByRole("status")).toContainText("OpenAI spare answered, and 3 models were found.");
  await expect(page.getByRole("listitem").filter({ hasText: /OpenAI spare/ })).toContainText("Key works");

  // Its model list is asked for again, from the same actions (oaf-ui#62).
  await page.getByRole("button", { name: "Actions for OpenAI spare" }).click();
  await page.getByRole("menuitem", { name: "Refresh the models" }).click();
  await expect(page.getByRole("status")).toContainText("The model list of OpenAI spare was refreshed.");

  await page.getByRole("button", { name: "Actions for OpenAI spare" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  const edit = page.getByRole("dialog");
  // Editing is not a door to the key.
  await expect(edit.getByLabel("API key")).toHaveCount(0);
  await edit.getByLabel("Name").fill("OpenAI billing");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: /OpenAI billing/ })).toBeVisible();

  await page.getByRole("button", { name: "Actions for OpenAI billing" }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  const remove = page.getByRole("dialog");
  await expect(remove).toContainText("Remove OpenAI billing?");
  await remove.getByRole("button", { name: "Remove this provider" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: /OpenAI billing/ })).toHaveCount(0);
});

test("a provider with no key is offered a test, and no key replacement", async ({ page }) => {
  await visit(page, "&providers");
  await page.getByRole("button", { name: "Actions for Local Ollama" }).click();
  await expect(page.getByRole("menuitem", { name: "Edit" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Test the connection" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Replace the key" })).toHaveCount(0);
});

test("a role whose grant does not manage providers sees the list and no way to change it", async ({ page }) => {
  await visit(page, "&providers&role=viewer");
  await expect(page.getByRole("listitem").filter({ hasText: /Anthropic prod/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a provider" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Actions for Anthropic prod" })).toHaveCount(0);
});

test("the add form is usable from the keyboard alone", async ({ page }) => {
  await visit(page);
  await page.getByRole("button", { name: "Add a provider" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await page.keyboard.type("From the keyboard");
  await dialog.getByLabel("API key").focus();
  await page.keyboard.type(KEY);
  // Enter in a text field submits the form.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listitem").filter({ hasText: /From the keyboard/ })).toBeVisible();
  expect(await page.content()).not.toContain(KEY);
});

/**
 * On a phone the section links are one row that scrolls sideways, like Settings' (oaf-ui#165): five links wrapped to
 * a second row left "Extensions" alone. One row means every link on the first one's line, the open one in view, and
 * the page itself not wider than the screen.
 */
test("on a phone the Connections sections are one row that scrolls sideways, and the page does not", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sections = [
    { path: "/connections", name: "AI providers" },
    { path: "/connections/services", name: "Services" },
    { path: "/connections/mcp", name: "MCP servers" },
    { path: "/connections/oauth-apps", name: "OAuth apps" },
    { path: "/connections/extensions", name: "Extensions" },
  ];
  // APIs is not here: the harness's fake serves no OpenAPI lists, so that section only draws its read error. Its link
  // is in the same row (six in all), and `pageTitle.test.tsx` opens the section with those lists answered.
  const LINKS = sections.length + 1;
  for (const section of sections) {
    await page.goto(`${HARNESS}?screens&at=${encodeURIComponent(section.path)}&theme=light`);
    const nav = page.getByRole("navigation", { name: "Connections sections" });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link", { name: section.name, exact: true })).toHaveAttribute("aria-current", "page");
    const widths = await page.evaluate(() => ({ page: document.documentElement.scrollWidth, screen: window.innerWidth }));
    expect(widths.page, section.name).toBeLessThanOrEqual(widths.screen);
    const tops = await nav.getByRole("link").evaluateAll((links) => links.map((l) => Math.round(l.getBoundingClientRect().top)));
    expect(tops.length, section.name).toBe(LINKS);
    expect(new Set(tops).size, section.name).toBe(1);
    const open = (await nav.getByRole("link", { name: section.name, exact: true }).boundingBox())!;
    expect(open.x, section.name).toBeGreaterThanOrEqual(0);
    expect(open.x + open.width, section.name).toBeLessThanOrEqual(390);
  }
});

/**
 * At 390 px "APIs" ends 5 px short of the edge on the first three sections, so the row read as complete with
 * "OAuth apps" and "Extensions" off screen (rev-396 P1-1). The edge that has more links must show it: the row fades there
 * (a mask on the row, never a border), and the fade follows the scroll.
 */
test("on a phone the row fades at the edge that hides links, whatever the open section", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const mask = (nav: ReturnType<Page["getByRole"]>) =>
    nav.locator("ul").evaluate((ul) => {
      const style = getComputedStyle(ul);
      return style.maskImage || style.webkitMaskImage || "none";
    });
  for (const path of ["/connections", "/connections/services", "/connections/mcp", "/connections/extensions"]) {
    await page.goto(`${HARNESS}?screens&at=${encodeURIComponent(path)}&theme=light`);
    const nav = page.getByRole("navigation", { name: "Connections sections" });
    await expect(nav).toBeVisible();
    const list = nav.locator("ul");
    // The default sections start at the left: links are hidden at the end. The last one is open, so it is centred and both ends hide links.
    await expect(list, path).toHaveAttribute("data-fade", path === "/connections/extensions" ? /^(both|start)$/ : /^(end|both)$/);
    expect(await mask(nav), path).not.toBe("none");
  }
  // Scrolled to the end: the end no longer fades, the start does; scrolled back, the other way round.
  await page.goto(`${HARNESS}?screens&at=${encodeURIComponent("/connections")}&theme=light`);
  const nav = page.getByRole("navigation", { name: "Connections sections" });
  const list = nav.locator("ul");
  await list.evaluate((ul) => (ul.scrollLeft = ul.scrollWidth));
  await expect(list).toHaveAttribute("data-fade", "start");
  await expect(nav.getByRole("link", { name: "Extensions", exact: true })).toBeInViewport();
  await list.evaluate((ul) => (ul.scrollLeft = 0));
  await expect(list).toHaveAttribute("data-fade", "end");
});

/**
 * The fade is a state, not a motion: it appears and moves with the scroll without a transition or an animation on
 * the row, and the row never smooth-scrolls itself, so `prefers-reduced-motion` has nothing to turn off here
 * (HIG `motion.md`, "Make motion optional"). The static fade stays in either preference.
 */
test("the fade of the row has no motion, with or without reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto(`${HARNESS}?screens&at=${encodeURIComponent("/connections")}&theme=light`);
    const list = page.getByRole("navigation", { name: "Connections sections" }).locator("ul");
    await expect(list, reducedMotion).toHaveAttribute("data-fade", "end");
    await list.evaluate((ul) => (ul.scrollLeft = ul.scrollWidth));
    await expect(list, reducedMotion).toHaveAttribute("data-fade", "start");
    const motion = await list.evaluate((ul) => {
      const style = getComputedStyle(ul);
      return {
        transitions: style.transitionDuration.split(",").map((d) => d.trim()),
        animation: style.animationName,
        scrollBehavior: style.scrollBehavior,
        running: ul.getAnimations().length,
        mask: style.maskImage || style.webkitMaskImage,
      };
    });
    // `0s`, or the 1e-05 s the global reduced-motion rule leaves: no transition anyone could see.
    for (const duration of motion.transitions) expect(Number.parseFloat(duration), reducedMotion).toBeLessThanOrEqual(0.001);
    expect(motion.animation, reducedMotion).toBe("none");
    expect(motion.scrollBehavior, reducedMotion).toBe("auto");
    expect(motion.running, reducedMotion).toBe(0);
    // Still there: reduced motion keeps the fade, it only has no movement to remove.
    expect(motion.mask, reducedMotion).not.toBe("none");
  }
});

// One test per theme, not one test over both: the two halves share nothing, and as a single test
// they shared a budget they outgrew — see `AXE_SWEEP_BUDGET_MS`, and oaf-ui#75 for the measurement.
for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (connections, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await visit(page, `&providers&theme=${theme}`);
    await expect(page.getByRole("heading", { level: 2, name: "AI providers" })).toBeAttached();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /connections`).toEqual([]);

    for (const open of ["Add a provider", "Replace the key", "Remove"] as const) {
      if (open === "Add a provider") await page.getByRole("button", { name: open }).click();
      else {
        await page.getByRole("button", { name: "Actions for Anthropic prod" }).click();
        await page.getByRole("menuitem", { name: open }).click();
      }
      await expect(page.getByRole("dialog")).toBeVisible();
      await settled(page);
      expect(await axe(page, '[role="dialog"]'), `${theme} /connections ${open}`).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }

    // The empty state is a screen of its own.
    await visit(page, `&theme=${theme}`);
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /connections empty`).toEqual([]);
  });
}
