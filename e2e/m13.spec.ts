// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Approval links, form answers and notification settings in a real browser (phase 4 Task 7d),
 * against `FakeApi` through the development harness.
 *
 * The approval link is opened the way a chat or email message opens it: `/approve/<id>#<link>`, the
 * credential in the **fragment** of the harness's own address (`FAKE_APPROVAL_LINK`), so it is never
 * part of a query string the test itself would have sent. `?approval` plants the actions;
 * `?approval_link=<id>` issues the link (see `src/dev/gallery-main.tsx`).
 */
import { expect, test, type Page, type Request } from "@playwright/test";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, inThemeBeforeSignIn, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
/** `FAKE_APPROVAL_LINK` in `src/api/fake.ts`. */
const LINK = `oafa_ten_${"0".repeat(31)}1_${"b".repeat(64)}`;

/** Every request the browser sends while `run` goes on, by its full address. */
async function recordRequests(page: Page, run: () => Promise<void>): Promise<string[]> {
  const urls: string[] = [];
  const listener = (request: Request) => urls.push(request.url());
  page.on("request", listener);
  try {
    await run();
  } finally {
    page.off("request", listener);
  }
  return urls;
}

async function openLink(page: Page, actionId: string, extra = "") {
  await page.goto(`${HARNESS}?signedout&approval&approval_link=${actionId}${extra}&at=${encodeURIComponent(`/approve/${actionId}`)}#${LINK}`);
}

async function calls(page: Page, name: "__oafRequestUrls" | "__oafBearers" | "__oafRequests"): Promise<string[]> {
  return page.evaluate((fn) => (window as unknown as Record<string, () => string[]>)[fn](), name);
}

/**
 * The calls made to pending actions, each with the credential it presented. The signed-out boot's
 * own refresh attempt is left out: it is the session's, not the link's, and says nothing here.
 */
async function pendingCalls(page: Page): Promise<string[]> {
  const [paths, bearers] = await Promise.all([calls(page, "__oafRequests"), calls(page, "__oafBearers")]);
  return paths.map((p, i) => `${p} ${bearers[i]}`.trim()).filter((c) => c.includes("/v1/pending-actions"));
}

async function visit(page: Page, at: string, query = "") {
  await page.goto(`${HARNESS}?screens&at=${encodeURIComponent(at)}${query}`);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}

test("test_link_page_approves_once_and_shows_used_on_second_open", async ({ page }) => {
  await openLink(page, "pact_link");
  await expect(page.getByRole("heading", { name: "Pay supplier invoice 4471", level: 1 })).toBeVisible();
  await expect(page.getByText("The invoice workflow wants to pay 1,250.00 USD to Acme Supplies.")).toBeVisible();
  // The comment is folded under "Add a comment", as on the request's own page (oaf-ui#137).
  await page.getByText("Add a comment").click();
  await page.getByLabel("Comment (optional)").fill("Checked against the PO.");
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("approval-done")).toHaveText("Approved. You can close this page.");
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  // Answered with the link, as its recipient: the link was the bearer of both calls.
  expect(await pendingCalls(page)).toEqual([`GET /v1/pending-actions/pact_link Bearer ${LINK}`, `POST /v1/pending-actions/pact_link/approve Bearer ${LINK}`]);

  // The same link again, in a new document: the action is answered, so the link admits nothing.
  await openLink(page, "pact_link");
  await expect(page.getByRole("heading", { name: "This link can't be used", level: 1 })).toBeVisible();
  await expect(page.getByTestId("approval-link-refused")).toContainText("This link has already been used");
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
  expect(await pendingCalls(page)).toEqual([`GET /v1/pending-actions/pact_link Bearer ${LINK}`]);
});

test("test_fragment_cleared_from_history", async ({ page }) => {
  const sent = await recordRequests(page, async () => {
    await openLink(page, "pact_link");
    await expect(page.getByRole("heading", { name: "Pay supplier invoice 4471", level: 1 })).toBeVisible();
    // Gone from the address bar and from this history entry, before the person did anything.
    expect(await page.evaluate(() => window.location.hash)).toBe("");
    expect(page.url()).not.toContain(LINK);
    expect(page.url()).toContain("/approve/pact_link");
    await page.getByRole("button", { name: "Reject" }).click();
    await expect(page.getByTestId("approval-done")).toHaveText("Rejected. You can close this page.");
  });
  // Done when: the credential never appears in a request URL — neither one the browser sent nor one
  // the API was called at — and it did travel, as the bearer (the positive control).
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.filter((url) => url.includes(LINK))).toEqual([]);
  const apiUrls = await calls(page, "__oafRequestUrls");
  expect(apiUrls.filter((url) => url.includes("/v1/pending-actions"))).toHaveLength(2);
  expect(apiUrls.filter((url) => url.includes(LINK))).toEqual([]);
  expect(await pendingCalls(page)).toEqual([`GET /v1/pending-actions/pact_link Bearer ${LINK}`, `POST /v1/pending-actions/pact_link/reject Bearer ${LINK}`]);

  // …nor in `document.referrer` of the page the person goes to next. The approval page asks for no
  // referrer at all, so not even its path leaks.
  await page.evaluate(() => {
    window.location.href = "/ds-gallery.html?signedout&at=%2Fsign-in";
  });
  await expect(page.getByRole("heading", { name: "Sign in", level: 1 })).toBeVisible();
  const referrer = await page.evaluate(() => document.referrer);
  expect(referrer).not.toContain(LINK);
  expect(referrer).not.toContain("/approve");
});

test("link_page_says_expired_and_not_for_you_plainly", async ({ page }) => {
  await openLink(page, "pact_link", ":expired");
  await expect(page.getByTestId("approval-link-refused")).toHaveText("This link has expired. Approval links work for a limited time.");

  // A recipient who has since lost the role: M01 refuses it exactly as it refuses a used link.
  await openLink(page, "pact_change", ":revoked");
  await expect(page.getByTestId("approval-link-refused")).toContainText("or it isn't for you");

  // A link for another action than the one in the address names nothing.
  await page.goto(`${HARNESS}?signedout&approval&approval_link=pact_link&at=${encodeURIComponent("/approve/pact_change")}#${LINK}`);
  await expect(page.getByTestId("approval-link-refused")).toContainText("This link has already been used, or it isn't for you.");

  // A reload: the key was read once and taken out of the address, so there is nothing to send.
  await page.goto(`${HARNESS}?signedout&approval&at=${encodeURIComponent("/approve/pact_link")}`);
  await expect(page.getByTestId("approval-link-refused")).toContainText("Open the link again from the message it came in.");
  expect(await pendingCalls(page)).toEqual([]);
});

test("link_page_shows_the_platform_rendered_diff", async ({ page }) => {
  await openLink(page, "pact_change");
  await expect(page.getByRole("heading", { name: "Change Report bot's schedule", level: 1 })).toBeVisible();
  await expect(page.getByTestId("pending-diff")).toHaveText("- schedule: daily 09:00\n+ schedule: mondays 09:00");
});

test("test_form_answer_validates_before_submit", async ({ page }) => {
  await visit(page, "/runs/pending/pact_form", "&form&theme=light");
  await expect(page.getByRole("heading", { name: "Approve the print run", level: 1 })).toBeVisible();
  const form = page.getByRole("form", { name: "Your answer" });
  await form.getByRole("button", { name: "Send answer" }).click();
  await expect(form.getByTestId("form-problems")).toHaveText("Fix the fields marked above before sending. Nothing was sent.");
  // An empty required text is sent as "" and judged by its schema (here `minLength: 3`); an empty
  // number has no value at all, so it is missing.
  await expect(form.getByLabel("Reason (required)")).toHaveAccessibleDescription("This value is shorter than 3 characters.");
  await expect(form.getByLabel("Copies (required)")).toHaveAccessibleDescription("Fill this in.");
  // Two problems (validation B): the summary above Send lists them and has the focus; each link goes to its field.
  const summary = form.getByTestId("error-summary");
  await expect(summary).toBeFocused();
  await expect(summary.getByRole("link")).toHaveCount(2);
  await summary.getByRole("link").first().click();
  await expect(form.getByLabel("Reason (required)")).toBeFocused();

  await form.getByLabel("Reason (required)").fill("ok");
  await form.getByLabel("Copies (required)").fill("20");
  await form.getByRole("button", { name: "Send answer" }).click();
  await expect(form.getByLabel("Reason (required)")).toHaveAccessibleDescription("This value is shorter than 3 characters.");
  await expect(form.getByLabel("Copies (required)")).toHaveAccessibleDescription("This value is more than 10.");
  // Nothing invalid left the browser.
  expect((await calls(page, "__oafRequests")).filter((c) => c.endsWith("/submit"))).toEqual([]);

  await form.getByLabel("Reason (required)").fill("Quarterly review");
  await form.getByLabel("Copies (required)").fill("3");
  await form.getByLabel("Urgent").check();
  await form.getByRole("button", { name: "Send answer" }).click();
  await expect(page.getByRole("status")).toHaveText("Sent. The workflow it was holding goes on.");
  const submitted = await page.evaluate(() => (window as unknown as { __oafFormSubmissions(): unknown[] }).__oafFormSubmissions());
  expect(submitted).toEqual([{ actionId: "pact_form", values: { reason: "Quarterly review", copies: 3, urgent: true } }]);
});

test("my_notifications_add_confirm_and_remove_a_channel", async ({ page }) => {
  await visit(page, "/account/notifications", "&mattermost&theme=light");
  await expect(page.getByRole("heading", { name: "My notifications", level: 1 })).toBeVisible();
  const add = page.getByRole("region", { name: "Add a channel" });
  await add.getByRole("combobox", { name: "Where" }).click();
  // Telegram has no service behind it yet, so it is not offered.
  await expect(page.getByRole("option")).toHaveText(["Mattermost"]);
  await page.getByRole("option", { name: "Mattermost" }).click();
  await add.getByLabel("Your Mattermost username").fill("ana.lopez");
  await add.getByRole("button", { name: "Add and send a code" }).click();
  await expect(add.getByRole("status")).toContainText("We sent a six-digit code to ana.lopez on Mattermost.");
  const row = page.locator("[data-channel-state]").first();
  await expect(row).toHaveAttribute("data-channel-state", "waiting");

  const code = await page.evaluate(() => (window as unknown as { __oafSentCode(a: string): string }).__oafSentCode("ana.lopez"));
  const list = page.getByRole("region", { name: "Your channels" });
  await list.getByLabel("Code").fill(code === "000000" ? "111111" : "000000");
  await list.getByRole("button", { name: "Confirm" }).click();
  await expect(list.getByRole("alert")).toContainText("That code is not right.");
  await list.getByLabel("Code").fill(code);
  await list.getByRole("button", { name: "Confirm" }).click();
  await expect(row).toHaveAttribute("data-channel-state", "verified");
  await expect(list.getByText("Confirmed")).toBeVisible();

  await list.getByRole("button", { name: "Remove Mattermost ana.lopez" }).click();
  await expect(list.getByText("ana.lopez")).toHaveCount(0);
  expect(await calls(page, "__oafRequests")).toContain(`DELETE /v1/me/notification-channels/nch_${"0".repeat(31)}1`);
});

test("my_notifications_says_when_mattermost_is_not_connected", async ({ page }) => {
  await visit(page, "/account/notifications", "&theme=light");
  const add = page.getByRole("region", { name: "Add a channel" });
  await add.getByLabel("Your Mattermost username").fill("ana.lopez");
  await add.getByRole("button", { name: "Add and send a code" }).click();
  await expect(add.getByRole("alert")).toContainText("That kind of channel is not connected here yet. Ask an admin to set it up.");
});

test("admin_connects_mattermost_and_the_token_is_never_shown", async ({ page }) => {
  await visit(page, "/settings/notifications", "&role=admin&theme=light");
  // A section of the settings page (oaf-ui#109).
  await expect(page.getByRole("heading", { name: "Workspace settings", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Notifications", exact: true })).toHaveAttribute("aria-current", "page");
  await page.getByLabel("Server address").fill("https://chat.example.com");
  const token = page.getByLabel("Bot token");
  await token.fill("mm-secret-token-1");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved and checked.");
  await expect(token).toHaveValue("");
  await expect(page.locator("[data-adapter-state]")).toHaveAttribute("data-adapter-state", "configured");
  await expect(page.getByText("mm-secret-token-1")).toHaveCount(0);

  // A new address needs a new token: the save waits for one rather than failing.
  await page.getByLabel("Server address").fill("https://chat2.example.com");
  await expect(page.getByText("A new address needs a new token")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
});

test("operator_page_says_telegram_is_not_available", async ({ page }) => {
  await visit(page, "/operator/notifications", "&operator&theme=light");
  await expect(page.getByRole("heading", { name: "Chat notifications", level: 1 })).toBeVisible();
  await expect(page.getByText("Telegram is not available yet.")).toBeVisible();
  await expect(page.getByLabel("Bot token")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Server" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Chat notifications" })).toHaveCount(0);
  expect((await calls(page, "__oafRequests")).filter((c) => c.includes("telegram"))).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe[m13] (${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    // The approval page is signed out, so its theme is the default (dark): see `inThemeBeforeSignIn`.
    for (const [actionId, ready] of [
      ["pact_change", "Change Report bot's schedule"],
      ["pact_ask", "Tell us the budget"],
    ] as const) {
      await openLink(page, actionId);
      await expect(page.getByRole("heading", { name: ready, level: 1 })).toBeVisible();
      await inThemeBeforeSignIn(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} /approve/${actionId}`).toEqual([]);
    }
    await openLink(page, "pact_link", ":expired");
    await expect(page.getByTestId("approval-link-refused")).toBeVisible();
    await inThemeBeforeSignIn(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} refused link`).toEqual([]);

    // The form, with its problems on screen.
    await visit(page, "/runs/pending/pact_form", `&form&theme=${theme}`);
    await inTheme(page, theme);
    await page.getByRole("button", { name: "Send answer" }).click();
    await expect(page.getByTestId("form-problems")).toBeVisible();
    await settled(page);
    expect(await axe(page), `${theme} form answer`).toEqual([]);

    for (const [at, query, ready] of [
      ["/account/notifications", "&mattermost&mm_channel", "My notifications"],
      ["/settings/notifications", "&role=admin&mattermost", "Workspace settings"],
    ] as const) {
      await visit(page, at, `${query}&theme=${theme}`);
      await expect(page.getByRole("heading", { name: ready, level: 1 })).toBeVisible();
      await inTheme(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} ${at}`).toEqual([]);
    }
    // A channel still waiting for its code, with the code field.
    await visit(page, "/account/notifications", `&mattermost&theme=${theme}`);
    await page.getByLabel("Your Mattermost username").fill("ana.lopez");
    await page.getByRole("button", { name: "Add and send a code" }).click();
    await expect(page.locator("[data-channel-state=waiting]")).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} waiting channel`).toEqual([]);

    await visit(page, "/operator/notifications", `&operator&theme=${theme}`);
    await expect(page.getByRole("heading", { name: "Chat notifications", level: 1 })).toBeVisible();
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /operator/notifications`).toEqual([]);
  });
}
