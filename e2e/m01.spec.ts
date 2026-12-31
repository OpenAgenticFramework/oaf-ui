// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The M01 screens in a real browser (oaf-ui#5), against `FakeApi` through the development harness.
 *
 * **Why the fake and not the stack.** The plan's step 4 asks for these paths against `docker compose
 * up`, and `oaf-auth` serves only refresh, switch, logout and logout-all today: sign-up, password
 * login, verification and reset answer `platform.unavailable` (503) until oaf-api#128 lands. Running
 * them against that stack would assert the 503, not the screen. The compose-stack run is a follow-up
 * on oaf-api#128; what is proven here is the screen, the browser's own form behaviour, and axe.
 */
import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, inTheme, inThemeBeforeSignIn, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
const EMAIL = "ana@example.test";
const PASSWORD = "correct horse battery staple";
const LONG_PASSWORD = "a long enough password";
const SECOND_FACTOR_CODE = "123456";
/** The handoff code the harness's stand-in provider comes back with (`?provider_login`). */
const HANDOFF_CODE = "hc_e2e";

async function visit(page: Page, query: string) {
  await page.goto(`${HARNESS}?signedout&${query}`);
}

test("sign_in_with_password_and_land_on_home", async ({ page }) => {
  await visit(page, "at=/sign-in");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();

  // The shell is what being signed in looks like.
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Workspace" })).toBeVisible();
  // And the address is the home, not the form that was just left.
  expect(new URL(page.url()).pathname).toBe("/");

  // What the browser can prove about the password: it is not in the page, not in the address, and
  // not in either storage.
  //
  // **The plan's wire-level check is NOT made here and is not replaced by anything below.** It asks
  // that no network *response* carry the pasted value, and in this harness `FakeApi` answers inside
  // the page, so those bodies never become responses Playwright can observe; the bodies it can
  // observe are the development server's own modules, one of which declares the fake's password as
  // a constant. The unit tests assert the password is in exactly one *request* and no other, which
  // is a different claim — a service that echoed a password back would satisfy every assertion in
  // this diff. That gap closes with the compose-stack run on oaf-api#128, not here.
  await expect(page.getByLabel("Password")).toHaveCount(0);
  expect(await page.content()).not.toContain(PASSWORD);
  expect(new URL(page.url()).href).not.toContain(PASSWORD);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain(PASSWORD);
});

test("sign_in_from_a_deep_link_lands_on_the_page_asked_for", async ({ page }) => {
  // oaf-ui#143 (A13): signed out at /agents, the form is drawn in place, and signing in stays there.
  await visit(page, "at=/agents");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Agents" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/agents");
});

test("a_public_page_does_not_ask_for_a_refresh_once_the_browser_knows_it_is_signed_out", async ({ page }) => {
  // oaf-ui#143 (A15): the refresh cookie is HttpOnly, so the browser keeps its own hint. A browser
  // with none asks once; from then on a signed-out page asks nothing, and logs no 401.
  const refreshes = () => page.evaluate(() => (window as unknown as { __oafRefreshCalls(): number }).__oafRefreshCalls());
  await visit(page, "at=/sign-in");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(await refreshes()).toBe(1);

  await visit(page, "at=/sign-in");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(await refreshes()).toBe(0);

  // Signing in leaves the hint, so the next start resumes as before.
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("oaf.session_hint"))).toBe("1");
});

test("sign_in_with_a_wrong_password_says_so_and_stays_on_the_form", async ({ page }) => {
  await visit(page, "at=/sign-in");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("alert")).toContainText("The email or password is wrong.");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue(EMAIL);
  await expect(page.getByLabel("Password")).toHaveValue("");
  // The keyboard is where the retry starts (oaf-ui#166), not at the top of the page.
  await expect(page.getByLabel("Password")).toBeFocused();
});

test("second_factor_account_answers_the_challenge_and_gets_in", async ({ page }) => {
  await visit(page, "second_factor&at=/sign-in");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();

  // The challenge replaces the form, and an accepted password is not yet a session.
  await expect(page.getByLabel("Verification code")).toBeVisible();
  await expect(page.getByLabel("Password")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);

  // Typed and submitted from the keyboard alone, which is the whole of this form.
  await page.getByLabel("Verification code").focus();
  await page.keyboard.type(SECOND_FACTOR_CODE);
  await page.keyboard.press("Enter");

  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  // Not in the address bar and not in either storage. **Deliberately not a scan of `page.content()`:**
  // the harness's own stylesheet carries a `bg-[#123456]` class for the raw-colour lint rule, so that
  // scan reports a hit on somebody else's text whatever this screen does with the code.
  expect(page.url()).not.toContain(SECOND_FACTOR_CODE);
  const held = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(held).not.toContain(SECOND_FACTOR_CODE);
});

test("a_wrong_verification_code_says_so_and_leaves_the_challenge_usable", async ({ page }) => {
  await visit(page, "second_factor&at=/sign-in");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByLabel("Verification code").fill("000000");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(page.getByRole("alert")).toContainText("That code is not valid. Try again.");
  await expect(page.getByLabel("Verification code")).toHaveValue("");
  await page.getByLabel("Verification code").fill(SECOND_FACTOR_CODE);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});

/**
 * The provider round trip, and **the reason it is a browser test and not a unit test**: the document
 * that starts the login is destroyed by the redirect and a different one finishes it. Only a real
 * browser replaces a document, keeps `sessionStorage` across it, and holds the session history that
 * the spent code must not be left in.
 */
test("provider_sign_in_comes_back_through_the_callback_and_lands_signed_in", async ({ page }) => {
  await visit(page, "sign_in_methods=google&provider_login&at=/sign-in");
  await page.getByRole("button", { name: "Continue with Google" }).click();

  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  // Home, not the callback whose one-time code has been spent.
  expect(new URL(page.url()).pathname).toBe("/");
  expect(new URL(page.url()).hash).toBe("");
  expect(page.url()).not.toContain(HANDOFF_CODE);
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).not.toContain(HANDOFF_CODE);

  // The callback entry was replaced rather than pushed, so going back reaches the form that
  // started the attempt and no entry on the way holds the code.
  await page.goBack();
  await expect(page.getByLabel("Password")).toBeVisible();
  expect(page.url()).not.toContain(HANDOFF_CODE);
});

test("a_callback_code_this_browser_cannot_prove_sends_the_person_back_to_the_form", async ({ page }) => {
  // No login was started here, so there is no verifier: the code is not spent at all.
  await visit(page, `at=${encodeURIComponent(`/auth/callback#code=${HANDOFF_CODE}`)}`);

  await expect(page.getByRole("alert")).toContainText("That sign-in could not be completed in this browser.");
  await expect(page.getByLabel("Password")).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/sign-in");
  expect(page.url()).not.toContain(HANDOFF_CODE);
});

/**
 * Signing in **with the new account** is not part of this test and its name no longer says it is:
 * the second `visit` is a page load, which builds a fresh `FakeApi`, so the account created in the
 * first half does not exist in the second. That lifecycle — sign up, verify, then sign in with the
 * password just chosen — is measured against one fake in `src/screens/m01/SignUp.test.tsx`.
 */
test("sign_up_then_verify_from_the_link", async ({ page }) => {
  await visit(page, "verification_token=vt_e2e&at=/sign-up");
  await page.getByLabel("Your name").fill("Nueva Persona");
  await page.getByLabel("Email").fill("nueva@example.test");
  await page.getByLabel("Password", { exact: true }).fill(LONG_PASSWORD);
  await page.getByLabel("Confirm password").fill(LONG_PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();

  // The link from that email, opened in the same browser.
  await visit(page, "verification_token=vt_e2e&at=/verify-email%23token=vt_e2e");
  await expect(page.getByText("Your email is confirmed")).toBeVisible();
  // A one-time credential must not be left in the address bar for the history or a screenshot.
  expect(new URL(page.url()).hash).toBe("");
});

test("accept_invitation_from_copied_link_when_email_not_configured", async ({ page }) => {
  await visit(page, "signup=invite_only&no_email&invitation=inv_e2e&at=/sign-up%23invitation_token=inv_e2e");
  await expect(page.getByRole("heading", { name: "Accept your invitation" })).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");

  await page.getByLabel("Your name").fill("Invitada");
  await page.getByLabel("Email").fill("invitada@example.test");
  await page.getByLabel("Password", { exact: true }).fill(LONG_PASSWORD);
  await page.getByLabel("Confirm password").fill(LONG_PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();

  // On an install that sends no email, "check your email" would be a sentence nobody can act on:
  // an invited account confirms with the invite code its inviter was given (oaf-ui#143, A5).
  await expect(page.getByRole("heading", { name: "Confirm your account with your invite code" })).toBeVisible();
  await expect(page.getByText("Check your email")).toHaveCount(0);

  // And signing in before that says the same, never "we sent you a link".
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByLabel("Email")).toHaveValue("invitada@example.test");
  await page.getByLabel("Password").fill(LONG_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("this server does not send email");
  await expect(alert).not.toContainText("We sent you a link");
  await expect(page.getByRole("textbox", { name: "Invite code" })).toBeVisible();
});

test("an_invitation_link_that_names_its_address_starts_the_form_with_it", async ({ page }) => {
  // oaf-ui#143 (A6): `#token=…&email=…`, the shape asked of oaf-api's invitation link.
  const at = encodeURIComponent("/auth/invitation#token=inv_e2e&email=invitada@example.test");
  await visit(page, `signup=invite_only&invitation=inv_e2e&at=${at}`);
  await expect(page.getByRole("heading", { name: "Accept your invitation" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("invitada@example.test");
  expect(new URL(page.url()).hash).toBe("");
});

test("reset_password_from_copied_link", async ({ page }) => {
  await visit(page, "at=/reset-password");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByText("Check your email")).toBeVisible();

  await visit(page, "reset_token=rt_e2e&at=/reset-password%23token=rt_e2e");
  await page.getByLabel("New password").fill("a different long password");
  await page.getByLabel("Confirm password").fill("a different long password");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Your password is changed")).toBeVisible();
  expect(new URL(page.url()).hash).toBe("");
});

// One test per theme throughout the sweeps below, not one test over both: the halves share nothing,
// and as a single test they shared a budget they outgrew — see `AXE_SWEEP_BUDGET_MS`, and oaf-ui#75.
for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (signed out, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    for (const at of ["/sign-in", "/sign-up", "/reset-password", "/verify-email"]) {
      await page.emulateMedia({ colorScheme: theme });
      await visit(page, `at=${encodeURIComponent(at)}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await inThemeBeforeSignIn(page, theme);
      await settled(page);
      expect(await axe(page), `${theme} ${at}`).toEqual([]);
    }
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (provider sign-in, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    // The sign-in screen with every provider button the catalogue has a label for.
    await page.emulateMedia({ colorScheme: theme });
    await visit(page, "sign_in_methods=google,microsoft,oidc&at=/sign-in");
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    await inThemeBeforeSignIn(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /sign-in with providers`).toEqual([]);

    // The challenge, reached the way a person reaches it.
    await visit(page, "second_factor&at=/sign-in");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByLabel("Verification code")).toBeVisible();
    await inThemeBeforeSignIn(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} second factor`).toEqual([]);

    // A callback that could not be finished: the form, carrying the reason.
    await visit(page, `at=${encodeURIComponent(`/auth/callback#code=${HANDOFF_CODE}`)}`);
    await expect(page.getByRole("alert")).toBeVisible();
    await inThemeBeforeSignIn(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /auth/callback`).toEqual([]);
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (account, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    await page.goto(`${HARNESS}?screens&theme=${theme}&path=%2Faccount`);
    await expect(page.getByRole("heading", { name: "Your account" })).toBeVisible();
    // The signed-in theme comes from the stored choice and is applied in an effect, so the heading
    // is on screen before the class is: see `inTheme`.
    await inTheme(page, theme);
    await settled(page);
    expect(await axe(page), `${theme} /account`).toEqual([]);
  });
}

test("the sign-in form is usable from the keyboard alone", async ({ page }) => {
  await visit(page, "at=/sign-in");
  await page.getByLabel("Email").focus();
  await page.keyboard.type(EMAIL);
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Password")).toBeFocused();
  await page.keyboard.type(PASSWORD);
  // Enter in a text field submits the form: a person who never reaches for the mouse still gets in.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});
