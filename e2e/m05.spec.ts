// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The connections screen's new sections (oaf-ui#13) in a real browser, against `FakeApi` through the
 * development harness: services with their set-up, the OAuth popup, needs-attention and Reconnect,
 * what a builder sees of a shared connection, enters-the-box, MCP servers, OAuth apps, extensions and
 * the operator's trust policy, and axe on every one of them in both themes.
 *
 * **Why the fake and not the stack** is the same as `connections.spec.ts`: a connection test and an
 * OAuth sign-in reach a real service with a real credential, so a suite against the stack would
 * report somebody's key, not the screen. `FakeApi` answers inside the page, so "the key is in no
 * response" is measured on the service side in `src/screens/m05/Connections.test.tsx`; here it is
 * measured on everything the browser holds.
 */
import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, settled, withoutHitRegions } from "./helpers";

const HARNESS = "/ds-gallery.html";
/** `FAKE_STEP_UP_CODE`: the code the fake accepts for an operator's recent second factor. */
const FAKE_STEP_UP_CODE = "123456";
/** A value no source file contains, so finding it anywhere means the screen leaked it. */
const KEY = "conn-e2e-pasted-91c4e7-never-echo";

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&connections&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

/** The trust policy as the operator, answering the step-up an operator read asks for first. */
async function visitTrust(page: Page, theme: string) {
  await page.goto(`${HARNESS}?screens&operator&at=${encodeURIComponent("/operator/trust")}&theme=${theme}`);
  const stepUp = page.getByRole("dialog", { name: "Confirm it's you" });
  await stepUp.getByLabel("Code").fill(FAKE_STEP_UP_CODE);
  await stepUp.getByRole("button", { name: "Confirm" }).click();
  await expect(stepUp).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Server sections" }).getByRole("link", { name: "Trust" })).toHaveAttribute("aria-current", "page");
}

/**
 * A row of the Services list (oaf-ui#132: a list, not a table). A row that needs attention has Reconnect
 * as its action; its name is the link to its page, as every row's is.
 */
function serviceRow(page: Page, name: RegExp) {
  return page.getByRole("list", { name: "Services" }).getByRole("listitem").filter({ hasText: name });
}

async function addConnection(page: Page, service: string) {
  await page.getByRole("button", { name: "Add a connection" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Service" }).click();
  await page.getByRole("option", { name: service }).click();
  return dialog;
}

test("connection_created_with_key_is_never_shown_again", async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", (response) => {
    void response
      .text()
      .then((text) => bodies.push(text))
      .catch(() => {
        // A redirect or a consumed body carries nothing to check.
      });
  });
  await visit(page, "/connections/services", "&theme=light");
  const dialog = await addConnection(page, "Web API (API key)");
  await dialog.getByLabel("Name", { exact: true }).fill("Weather API");
  await dialog.getByLabel("Address").fill("https://weather.example.test");
  await dialog.getByLabel("API key").fill(KEY);
  await dialog.getByRole("button", { name: "Save and continue" }).click();

  await expect(dialog.getByRole("heading", { name: "Test Weather API" })).toBeFocused();
  await expect(dialog.getByLabel("API key")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Test" }).click();
  await expect(dialog.getByRole("heading", { name: "Weather API is connected" })).toBeVisible();
  // A working key is not one that can be used (OpenAgenticFramework#671): the last step says so.
  await expect(dialog.getByText("No workflow step or agent can use this key yet: add the requests it may make.")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(serviceRow(page, /Weather API/)).toContainText("Working");
  await expect(serviceRow(page, /Weather API/)).toContainText("No requests allowed yet");
  await expect(page.getByText(/Weather API is saved, but no workflow step or agent can use it yet/)).toBeVisible();

  // Stored once, and gone from everything the browser holds.
  expect(await page.evaluate(() => (window as unknown as { __oafConnectionSecrets(): string }).__oafConnectionSecrets())).toContain(KEY);
  expect(await page.content()).not.toContain(KEY);
  expect(new URL(page.url()).href).not.toContain(KEY);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain(KEY);
  expect(bodies.filter((b) => b.includes(KEY))).toEqual([]);
});

test("what a connection may be used for is set on its page, and its row stops warning (OpenAgenticFramework#671)", async ({ page }) => {
  await visit(page, "/connections/services", "&theme=light");
  const row = serviceRow(page, /Billing API/);
  await expect(row).toContainText("No requests allowed yet");
  await page.getByRole("link", { name: "Billing API", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Billing API" })).toBeVisible();
  const dialog = page.locator("[data-page]");
  await expect(dialog.getByRole("heading", { name: "What it may be used for" })).toBeVisible();
  // From the keyboard alone: a method, a path, a query name, Enter to add.
  await dialog.getByRole("combobox", { name: "Method" }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: "POST" }).focus();
  await page.keyboard.press("Enter");
  await dialog.getByLabel("Path").focus();
  await page.keyboard.type("/v1/items");
  await page.keyboard.press("Tab");
  await page.keyboard.type("page");
  await page.keyboard.press("Enter");
  const listed = dialog.getByRole("list", { name: "Allowed requests" });
  await expect(listed.getByRole("listitem")).toHaveText(["POST /v1/itemsMay carry: page"]);
  await dialog.getByRole("button", { name: "Save the requests" }).click();
  await expect(dialog.getByText("The requests Billing API may make are saved.")).toBeVisible();
  await page.getByRole("link", { name: "All connections" }).click();
  await expect(row).not.toContainText("No requests allowed yet");

  // Read back from the service, not from what was typed.
  await page.getByRole("link", { name: "Billing API", exact: true }).click();
  await expect(listed.getByRole("listitem")).toHaveText(["POST /v1/itemsMay carry: page"]);
});

test("a long connection name stays in its row, and its row's buttons keep to their boxes", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await visit(page, "/connections/services", "&theme=light&long_name");
  const row = serviceRow(page, /The billing system/);
  await expect(row).toBeVisible();
  await withoutHitRegions(page, async () => {
    for (const button of await row.locator("button, a").all()) {
      // What is drawn in the button fits the button: nothing runs out of its box (the empty hit region is not drawn).
      // A link in the text has no box of its own to fit (its client size is 0): the row's parts below hold it.
      if (await button.evaluate((el) => getComputedStyle(el).display === "inline")) continue;
      expect(await button.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
    }
    const fits = await row.evaluate((el) => [...el.children].every((part) => part.scrollWidth <= part.clientWidth));
    expect(fits).toBe(true);
  });
  await settled(page);
  expect(await axe(page)).toEqual([]);
});

test("oauth_popup_completes_and_status_becomes_ok", async ({ page }) => {
  await visit(page, "/connections/services", "&theme=light");
  const dialog = await addConnection(page, "Google Calendar");
  // The fake provider's consent page is an https address (the screen opens nothing else); answer it
  // here so the popup never goes to the network.
  await page.context().route("https://consent.example.test/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>consent</title>" }));
  const popupOpened = page.waitForEvent("popup");
  await dialog.getByRole("button", { name: "Sign in" }).click();
  const popup = await popupOpened;
  await expect(dialog.getByRole("heading", { name: "Finish signing in" })).toBeVisible();

  // The fake provider's consent, then the popup closes as the done page would close it.
  await page.evaluate(() => (window as unknown as { __oafCompleteOAuth(): string | null }).__oafCompleteOAuth());
  await popup.close();
  await expect(dialog.getByRole("heading", { name: "Google Calendar is connected" })).toBeVisible({ timeout: 10_000 });
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(serviceRow(page, /Google Calendar/).first()).toContainText("Working");
});

test("needs_attention_badge_and_reconnect", async ({ page }) => {
  await visit(page, "/connections/services", "&theme=light");
  const row = serviceRow(page, /Billing API/);
  await expect(row).toContainText("Needs attention");
  // Icon plus label, never colour alone.
  await expect(row.getByText("Needs attention").locator("[data-icon]")).toHaveCount(1);
  await expect(row.getByText("No requests allowed yet").locator("[data-icon]")).toHaveCount(1);
  await row.getByRole("button", { name: "Reconnect Billing API" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "A new key for Billing API" })).toBeVisible();
  await expect(dialog.getByLabel("API key")).toHaveValue("");
  await dialog.getByLabel("API key").fill(KEY);
  await dialog.getByRole("button", { name: "Save the new key" }).click();
  await dialog.getByRole("button", { name: "Test" }).click();
  await expect(dialog.getByRole("heading", { name: "Billing API is connected" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(row).toContainText("Working");
  expect(await page.content()).not.toContain(KEY);
});

test("builder_sees_use_but_not_settings_of_shared_connection", async ({ page }) => {
  await visit(page, "/connections/services", "&role=builder&theme=light");
  const shared = serviceRow(page, /Team calendar/);
  await expect(shared).toContainText("Shared with you: you can use it");
  await expect(shared.getByRole("button")).toHaveCount(0);
  await expect(serviceRow(page, /Finance ledger/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "OAuth apps" })).toHaveCount(0);
});

test("enters_box_switch_hidden_for_builder", async ({ page }) => {
  await visit(page, "/connections/services", "&role=builder&theme=light");
  await page.getByRole("link", { name: "Settings for Office mail" }).click();
  await expect(page.getByRole("heading", { name: "Where its key may be sent" })).toBeVisible();
  await expect(page.getByRole("switch")).toHaveCount(0);

  await visit(page, "/connections/services", "&role=admin&theme=light");
  await page.getByRole("link", { name: "Settings for Office mail" }).click();
  const toggle = page.getByRole("switch", { name: "Give this connection's password to the agent's code" });
  await expect(toggle).toBeVisible();
  await toggle.check();
  await expect(page.getByText("Office mail's password is now given to the agent's code.")).toBeVisible();
});

test("ConnectionSetup is usable from the keyboard alone", async ({ page }) => {
  await visit(page, "/connections/services", "&theme=light");
  await page.getByRole("button", { name: "Add a connection" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  const kind = dialog.getByRole("combobox", { name: "Service" });
  await kind.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: "GitHub (token)" }).focus();
  await page.keyboard.press("Enter");
  await expect(dialog.getByLabel("Name", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByLabel("Repository")).toBeFocused();
  await page.keyboard.type("acme/website");
  await page.keyboard.press("Tab");
  await expect(dialog.getByLabel("Token")).toBeFocused();
  await page.keyboard.type(KEY);
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("heading", { name: "Test GitHub (token)" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Test" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("heading", { name: "GitHub (token) is connected" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(dialog.getByRole("button", { name: "Done" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  expect(await page.content()).not.toContain(KEY);
});

test("an MCP server is registered with its read-only tools named, and refreshed", async ({ page }) => {
  await visit(page, "/connections/mcp", "&theme=light");
  await page.getByRole("button", { name: "Add an MCP server" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Docs");
  await dialog.getByLabel("Address").fill("https://mcp.example.test/mcp");
  await dialog.getByLabel("Tools that only read").fill("search_docs");
  await dialog.getByRole("button", { name: "Add and import" }).click();
  // Its tools are folded under its row (oaf-ui#132); Refresh is in its ⋯.
  await page.getByText("Tools from Docs", { exact: true }).click();
  const tools = page.getByRole("list", { name: "Tools from Docs" });
  await expect(tools.getByRole("listitem").filter({ hasText: "search_docs" })).toContainText("Only reads");
  await expect(tools.getByRole("listitem").filter({ hasText: "create_ticket" })).toContainText("Asks first");
  await page.getByRole("button", { name: "Actions for Docs" }).click();
  await page.getByRole("menuitem", { name: "Refresh" }).click();
  await expect(page.getByText("Docs is refreshed: 0 new tool versions.")).toBeVisible();
});

test("the operator pins and unpins a trust root; the defaults stay", async ({ page }) => {
  await visitTrust(page, "light");
  await expect(page.getByRole("row", { name: /This installation/ }).getByRole("button")).toHaveCount(0);
  await page.getByLabel("Name").fill("Acme tools");
  await page.getByLabel("Fingerprint").fill("SHA256:acme-root-77aa");
  await page.getByRole("button", { name: "Pin this root" }).click();
  await expect(page.getByText("Acme tools is pinned.")).toBeVisible();
  await page.getByRole("button", { name: "Unpin Acme tools" }).click();
  await expect(page.getByText("Acme tools is unpinned.")).toBeVisible();
  await expect(page.getByRole("row", { name: /Acme tools/ })).toHaveCount(0);
});

// One test per theme (see `AXE_SWEEP_BUDGET_MS`).
for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (m05, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    const scan = async (label: string, include?: string) => {
      await settled(page);
      expect(await axe(page, include), `${theme} ${label}`).toEqual([]);
    };
    await visit(page, "/connections/services", `&theme=${theme}`);
    await inTheme(page, theme);
    await expect(serviceRow(page, /Billing API/)).toBeVisible();
    await scan("services");

    await addConnection(page, "Web API (API key)");
    await expect(page.getByRole("dialog").getByLabel("API key")).toBeVisible();
    await scan("setup", '[role="dialog"]');
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // The requests block: empty, then with a request in it and a problem under the path.
    // The connection's page (oaf-ui#103), whole: the requests block empty, then with a request in it
    // and a problem under the path.
    await page.getByRole("link", { name: "Billing API", exact: true }).click();
    const requests = page.getByTestId("connection-limits");
    await expect(requests.getByRole("note")).toBeVisible();
    await scan("connection page, requests none");
    await requests.getByLabel("Path").fill("/v1/items");
    await requests.getByRole("button", { name: "Add this request" }).click();
    await requests.getByLabel("Path").fill("items");
    await requests.getByRole("button", { name: "Add this request" }).click();
    await expect(requests.getByText(/Start the path with/)).toBeVisible();
    await scan("connection page, requests one and a problem");
    // Its two dialogs: a new key, and the removal's confirmation.
    await page.getByRole("button", { name: "Replace the key" }).click();
    await expect(page.getByRole("dialog").getByLabel("API key")).toBeVisible();
    await scan("connection page, new key", '[role="dialog"]');
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Remove this connection" }).click();
    await expect(page.getByRole("dialog", { name: "Remove Billing API?" })).toBeVisible();
    await scan("connection page, remove", '[role="dialog"]');
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("link", { name: "All connections" }).click();

    await page.getByRole("link", { name: "Settings for Office mail" }).click();
    await expect(page.getByRole("switch")).toBeVisible();
    await scan("connection page, password given to the agent's code");
    await page.getByRole("link", { name: "All connections" }).click();

    for (const [link, ready] of [
      ["MCP servers", "Add an MCP server"],
      ["OAuth apps", "Add an OAuth app"],
    ] as const) {
      await page.getByRole("link", { name: link }).click();
      await expect(page.getByRole("button", { name: ready })).toBeVisible();
      await scan(link);
    }
    await page.getByRole("link", { name: "Extensions" }).click();
    await expect(page.getByRole("list", { name: "Extensions" }).getByRole("listitem").filter({ hasText: /acme-lookup/ }).first()).toBeVisible();
    await scan("extensions");

    await visitTrust(page, theme);
    await inTheme(page, theme);
    await expect(page.getByRole("row", { name: /Platform publisher/ })).toBeVisible();
    await scan("trust policy");
  });
}

test("a connection's settings are a page at its own address: heading, the way back, and removing it (oaf-ui#103)", async ({ page }) => {
  await visit(page, "/connections/services", "&theme=light");
  await page.getByRole("link", { name: "Billing API", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Billing API" })).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/connections\/services\/.+/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveTitle("Billing API - OpenAgenticFramework");
  // The shell stays: the navigation beside it, no top bar.
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();

  // The browser's Back returns to the list, Forward to the page.
  await page.goBack();
  await expect(serviceRow(page, /Billing API/)).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { level: 1, name: "Billing API" })).toBeVisible();

  // Remove asks first, then lands on the list without it.
  await page.getByRole("button", { name: "Remove this connection" }).click();
  const confirm = page.getByRole("dialog", { name: "Remove Billing API?" });
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeVisible();
  await confirm.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByText("Billing API is removed.", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Connections" })).toBeVisible();
  await expect(serviceRow(page, /Billing API/)).toHaveCount(0);
});

test("a connection's page fits a phone: nothing runs off the side", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // Below 1024 px the navigation is a drawer behind the Menu ribbon, so the list's own heading says it is loaded.
  await page.goto(`${HARNESS}?screens&connections&at=${encodeURIComponent("/connections/services")}&theme=dark&long_name`);
  await page.getByRole("link", { name: /^The billing system/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /The billing system/ })).toBeVisible();
  await settled(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await axe(page)).toEqual([]);
});
