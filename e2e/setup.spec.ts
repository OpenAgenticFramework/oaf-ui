// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M17 first run in a real browser (oaf-ui#7), against `FakeApi` through the development harness.
 *
 * **Why the fake and not the stack.** The plan's step 4 asks for this path against `docker compose
 * up`, and amendment A5b moved that run to the glue repository's own `first-run` job (P1-46), which
 * is where a clean clone, the printed link and a live Ollama belong. It also cannot be run here for
 * a second reason: setup is a **one-way** operation on an installation, so a single pass against a
 * shared stack would close setup for every later spec in this repository and leave nothing that
 * could reopen it — `finishSetup` invalidates the link and no published operation prints a new one.
 *
 * **What this file proves that the unit tests cannot.** Three real browsers, axe on every step, the
 * keyboard, and — the one that matters — the **sealed backup actually making the round trip**:
 * downloaded to disk, picked up again from disk, and opened by the service. A file inside a
 * `FormData` does not survive serialisation under jsdom, so `src/screens/setup/SetupWizard.test.tsx`
 * can only assert the body's shape; the bytes are settled here.
 */
import { expect, test, type Page } from "./fixtures";
import { AXE_SWEEP_BUDGET_MS, axe, inThemeBeforeSignIn, settled } from "./helpers";

const HARNESS = "/ds-gallery.html";
/** The token the harness plants, as `first-boot` prints it in the log. */
const LINK = "stp_fake_first_run_token";
const CODE = "123456";
const PASSPHRASE = "a long backup passphrase";
const ADMIN = { name: "Ada Lovelace", email: "ada@example.test", password: "a long enough first password" };

/**
 * Opens the wizard as somebody following the printed link does: the token in the **fragment**.
 * `through` is the last step already finished, so `1` is a clean install whose services are up.
 */
async function visit(page: Page, through = 1, query = "") {
  await page.goto(`${HARNESS}?setup=${through}${query}&at=${encodeURIComponent(`/setup#token=${LINK}`)}`);
  await expect(page.getByTestId("setup-step")).toBeVisible();
}

/**
 * A reload, as this harness can express one.
 *
 * `page.reload()` cannot be used: the harness is served at `/ds-gallery.html` and then **rewrites
 * the address** to the one the test asked for, so reloading would re-request `/setup` — a path the
 * development server does not serve the harness at, which takes the fake out of the page along with
 * everything under test. Going to the harness again boots the application from nothing, against the
 * same installation, which is what a reload costs the browser.
 *
 * `?setup` has to be on the URL for the harness to take its first-run branch at all; the step state
 * comes from the stored snapshot, not from this number, whenever one exists — which it does from the
 * first visit on. The link is **not** replanted: it was scrubbed out of the address when it was
 * read, so somebody reloading no longer has it.
 */
async function reboot(page: Page) {
  await page.goto(`${HARNESS}?setup=1&at=${encodeURIComponent("/setup")}`);
}

/**
 * Restarts the API: the fake throws away what a process holds and keeps what a database holds.
 *
 * It answers how many restarts there have been, so a harness that stopped offering this would fail
 * the test rather than leave it quietly measuring a plain reload twice.
 */
async function restartApi(page: Page): Promise<number> {
  return await page.evaluate(() => (window as unknown as { __oafRestartApi(): number }).__oafRestartApi());
}

/** Step 2's first half: the first admin, who is signed in by the handoff when this returns. */
async function createFirstAdmin(page: Page) {
  await expect(page.getByRole("heading", { name: "Create the first account" })).toBeVisible();
  await page.getByLabel("Your name").fill(ADMIN.name);
  await page.getByLabel("Your email").fill(ADMIN.email);
  await page.getByLabel("Password", { exact: true }).fill(ADMIN.password);
  await page.getByLabel("Confirm password").fill(ADMIN.password);
  await page.getByLabel("Workspace name").fill("Analytical Engine");
  await page.getByRole("button", { name: "Create account and continue" }).click();
}

/** Step 2's second half: enrol in two-factor and confirm with a code. */
async function enrolTwoFactor(page: Page) {
  await expect(page.getByRole("heading", { name: "Add two-factor verification" })).toBeVisible();
  // The secret is readable and selectable, which is what somebody typing it into an app needs.
  await expect(page.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  await page.getByLabel("Code from the app").fill(CODE);
  await page.getByRole("button", { name: "Confirm and continue" }).click();
}

/**
 * Step 3: back the master key up for real — download the sealed file, then pick that same file off
 * disk and upload it. Nothing here knows what is in it; the service does, and refuses anything else.
 */
async function backUpMasterKey(page: Page) {
  await expect(page.getByRole("heading", { name: "Back up the master key" })).toBeVisible();
  // The warning is on the screen before the control that acts on it.
  await expect(page.getByRole("note")).toContainText("every stored secret is gone for good");
  await page.getByLabel("Backup passphrase").fill(PASSPHRASE);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the backup" }).click();
  const download = await downloading;
  const saved = await download.path();
  await expect(page.getByText(/saving the backup as mk-/)).toBeVisible();

  await page.getByLabel("Upload the backup you saved").setInputFiles(saved);
  // The service opened it, so the step is recorded and the wizard moves on. That is the outcome to
  // wait for: the screen's own "it opened" line belongs to the state where the backup is confirmed
  // and the step is not yet recorded, which this path passes straight through.
  await expect(page.getByRole("listitem").filter({ hasText: "Master key and backup" })).toContainText("done");
}

/** Step 4: an Ollama at an address the operator gives, which needs no key and no outbound reach. */
async function connectProvider(page: Page) {
  await expect(page.getByRole("heading", { name: "Connect your AI" })).toBeVisible();
  await page.getByLabel("Name").fill("Local Ollama");
  await page.getByLabel("Address").fill("http://10.0.0.20:11434");
  await expect(page.getByText("This provider needs no key.")).toBeVisible();
  await page.getByRole("button", { name: "Connect and test" }).click();
}

/**
 * Step 6: run the isolation check. It starts containers on a real host, so the wizard never runs
 * it on arrival — a person presses the button, which is what this drives.
 */
async function runIsolationCheck(page: Page) {
  await expect(page.getByRole("heading", { name: "Check that runs are isolated" })).toBeVisible();
  await page.getByRole("button", { name: "Run the check", exact: true }).click();
}

/** Changes what the host the check runs against looks like, while the page stays up. */
async function hostFinds(page: Page, codes: string[]) {
  await page.evaluate((c) => (window as unknown as { __oafSetRunnerProblems(codes: string[]): void }).__oafSetRunnerProblems(c), codes);
}

/** Drives the wizard up to and including `last`. */
async function completeThrough(page: Page, last: "admin" | "two_factor" | "master_key" | "provider" | "sign_in" | "runner") {
  await createFirstAdmin(page);
  if (last === "admin") return;
  await enrolTwoFactor(page);
  if (last === "two_factor") return;
  await backUpMasterKey(page);
  if (last === "master_key") return;
  await connectProvider(page);
  if (last === "provider") return;
  await page.getByRole("button", { name: "Skip for now" }).click();
  if (last === "sign_in") return;
  await runIsolationCheck(page);
}

test("test_clean_install_reaches_home_through_setup_with_no_hand_edits", async ({ page }) => {
  await visit(page, 1, "&theme=light");

  // Step 1 is the server's own and is already done when the link is printed.
  await expect(page.getByRole("listitem").filter({ hasText: "Services are running" })).toContainText("done");
  await expect(page.getByTestId("setup-step")).toHaveText("Your account");

  await completeThrough(page, "runner");

  // The check passed, so the server recorded step 6 and the wizard offers the finish — which it
  // could not before, because `finishSetup` requires step 6 (oaf-api#384).
  await expect(page.getByTestId("setup-step")).toHaveText("Finish and go to Home");
  await expect(page.getByText(/The isolation check passed/)).toBeVisible();
  await page.getByRole("button", { name: "Finish and go to Home" }).click();

  // Home, inside the shell, as the person who just set the server up.
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
  // The workspace this person named, in the top bar.
  await expect(page.getByLabel("Workspace")).toContainText("Analytical Engine");
});

/**
 * A plain-HTTP address that is not `localhost`, as a self-hosted install on a LAN is opened at
 * (`http://192.168.x.y:18080`). Browsers treat `localhost` and all of 127.0.0.0/8 as secure, so the
 * dev server's own address cannot stand in for it. The page is served at a made-up host instead:
 * every request to it is answered from the dev server, so the browser sees an ordinary insecure
 * origin and withholds what it withholds there (`crypto.randomUUID`, `crypto.subtle`,
 * `navigator.clipboard`).
 */
const LAN = "http://oaf-lan.test:18080";

async function serveOverLan(page: Page, local: string) {
  await page.route(`${LAN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const headers = { ...route.request().headers() };
    delete headers.host;
    const response = await route.fetch({ url: `${local}${url.pathname}${url.search}`, headers });
    await route.fulfill({ response });
  });
}

/**
 * Release every route handler before the test ends.
 *
 * `serveOverLan` installs a CATCH-ALL that proxies each request through `route.fetch()`, so any
 * request still in flight when the test finishes rejects with `route.fetch: Test ended`. Playwright
 * reports that as "1 error was not a part of any test" and exits 1 **with every assertion passing**
 * -- a red job whose own summary says `270 passed`, which is the most expensive shape of failure to
 * read.
 *
 * The screen reached at the end of that test now also reads the extension-package list, so there is
 * one more request in flight at teardown than there used to be. The race was always here; it simply
 * had nothing to catch. Unrouting is what Playwright's own message prescribes, and `ignoreErrors`
 * covers the handler already unwinding. In `afterEach` rather than at the end of the test body so a
 * mid-test failure cannot leave the proxy installed either.
 */
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("setup completes on a plain-HTTP LAN address, which is not a secure context (oaf-ui#110)", async ({ page, baseURL }) => {
  await serveOverLan(page, baseURL!);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${LAN}${HARNESS}?setup=1&at=${encodeURIComponent(`/setup#token=${LINK}`)}`);
  await expect(page.getByTestId("setup-step")).toBeVisible();
  // The control: this would prove nothing on a secure origin, where the APIs the bug was about exist.
  expect(
    await page.evaluate(() => ({
      secure: window.isSecureContext,
      origin: location.origin,
      subtle: typeof crypto.subtle,
      randomUUID: typeof crypto.randomUUID,
    })),
  ).toEqual({ secure: false, origin: LAN, subtle: "undefined", randomUUID: "undefined" });

  await completeThrough(page, "runner");
  await expect(page.getByTestId("setup-step")).toHaveText("Finish and go to Home");
  await page.getByRole("button", { name: "Finish and go to Home" }).click();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  await expect(page.getByLabel("Workspace")).toContainText("Analytical Engine");
  expect(new URL(page.url()).origin).toBe(LAN);
  expect(errors).toEqual([]);
});

test("setup_step6_shows_docker_socket_not_reachable", async ({ page }) => {
  // The Docker socket hidden from the API container, as a compose override hides it: the check
  // finds it, says so in words, and setup does not move on.
  await visit(page, 1, "&runner=docker_unreachable");
  await completeThrough(page, "runner");

  await expect(page.getByRole("list", { name: "What needs fixing" })).toContainText("Docker socket not reachable.");
  await expect(page.getByTestId("setup-step")).toHaveText("Isolation check");
  await expect(page.getByRole("button", { name: "Finish and go to Home" })).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: "Isolation check" })).toContainText("now");

  // The socket is put back and the check run again: a real second check, in the same page.
  await hostFinds(page, []);
  await page.getByRole("button", { name: "Run the check again" }).click();
  await expect(page.getByTestId("setup-step")).toHaveText("Finish and go to Home");
  await expect(page.getByRole("list", { name: "What needs fixing" })).toHaveCount(0);
});

test("setup_step6_passes_and_lands_on_home", async ({ page }) => {
  await visit(page, 5);
  await runIsolationCheck(page);

  await expect(page.getByTestId("setup-step")).toHaveText("Finish and go to Home");
  await expect(page.getByRole("listitem").filter({ hasText: "Isolation check" })).toContainText("done");
  await page.getByRole("button", { name: "Finish and go to Home" }).click();

  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/");
});

test("a runner nobody can reach is not a pass, and the finish stays out of reach", async ({ page }) => {
  await visit(page, 5, "&runner=unavailable");
  await runIsolationCheck(page);

  await expect(page.getByRole("alert")).toContainText("The service is not available right now.");
  await expect(page.getByText("Isolation works.")).toHaveCount(0);
  await expect(page.getByTestId("setup-step")).toHaveText("Isolation check");
  await expect(page.getByRole("button", { name: "Finish and go to Home" })).toHaveCount(0);
});

test("an expired second factor at step 4 asks for a code, and the provider is saved once (oaf-ui#265)", async ({ page }) => {
  // The operator's last code is older than the step-up window: recording step 4 is refused
  // `auth.step_up_required` after the provider was saved and passed its test.
  await visit(page, 3, "&second_factor_expired");
  await connectProvider(page);

  const prompt = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(prompt).toBeVisible();
  expect(await axe(page)).toEqual([]);
  // The code field is a full 44 px target (HIG), like the dialog's buttons.
  expect(Math.round((await prompt.getByLabel("Code").boundingBox())!.height)).toBeGreaterThanOrEqual(44);
  // Cancelled: the step stays open, the refusal is said, and the saved provider is the way on.
  await prompt.getByRole("button", { name: "Cancel" }).click();
  await expect(prompt).toBeHidden();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByText("Local Ollama is already connected and passed its test.")).toBeVisible();
  await expect(page.getByTestId("setup-step")).toHaveText("Your AI");
  const useIt = page.getByRole("button", { name: "Use Local Ollama and continue" });
  await expect(useIt).toBeFocused();
  await expect(page.getByRole("button", { name: "Connect and test" })).toHaveCount(0);

  const posts = async () =>
    (await page.evaluate(() => (window as unknown as { __oafRequestUrls(): string[] }).__oafRequestUrls())).filter((u) => u.startsWith("POST /v1/providers?"));
  expect(await posts()).toHaveLength(1);

  // A reload offers the same provider, with the form closed.
  await reboot(page);
  await expect(useIt).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveCount(0);

  // Tried again with a new code: the step is recorded and the wizard moves on.
  await useIt.click();
  await expect(prompt).toBeVisible();
  await prompt.getByLabel("Code").fill(CODE);
  await prompt.getByRole("button", { name: "Confirm" }).click();
  await expect(prompt).toBeHidden();
  await expect(page.getByTestId("setup-step")).toHaveText("Sign-in options");
  // The new step's heading has the focus, not the body.
  await expect(page.getByRole("heading", { level: 2 })).toBeFocused();

  // Nothing saved again after the reload: the one provider is the one from before it.
  expect(await posts()).toHaveLength(0);
});

const UNREACHABLE = `&unreachable=${encodeURIComponent("http://10.0.0.20:11434")}`;

test("a refused private address is allowed from step 4, and the test that follows passes (oaf-ui#377)", async ({ page }) => {
  await visit(page, 3, UNREACHABLE);
  await connectProvider(page);

  // One message for the refusal and what it left behind; then the conditional offer, with the entry it adds.
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("egress allowlist");
  await expect(alert.getByTestId("provider-refused")).toContainText("Local Ollama was saved, and its test did not pass.");
  const offer = page.getByTestId("egress-offer");
  await expect(offer).toContainText("Is 10.0.0.20 on your private network?");
  const entry = offer.getByLabel("The entry that will be added");
  await expect(entry).toContainText("10.0.0.20, port 11434");
  await expect(entry).toContainText("Acme");
  await settled(page);
  expect(await axe(page)).toEqual([]);

  await offer.getByRole("button", { name: "Allow this address and test again" }).click();
  await expect(page.getByTestId("setup-step")).toHaveText("Sign-in options");
});

test("an allowed address that still fails says the list is no longer the cause (oaf-ui#377)", async ({ page }) => {
  await visit(page, 3, `${UNREACHABLE}&down=${encodeURIComponent("http://10.0.0.20:11434")}`);
  await connectProvider(page);
  await page.getByRole("button", { name: "Allow this address and test again" }).click();
  await expect(page.getByTestId("egress-offer")).toContainText("10.0.0.20:11434 is allowed, and the test still does not pass");
  await expect(page.getByRole("button", { name: "Allow this address and test again" })).toHaveCount(0);
  await expect(page.getByTestId("setup-step")).toHaveText("Your AI");
});

test("localhost gets no offer, only what to type instead (oaf-ui#377)", async ({ page }) => {
  await visit(page, 3, `&unreachable=${encodeURIComponent("http://localhost:11434")}`);
  await page.getByLabel("Name").fill("Local Ollama");
  await page.getByLabel("Address").fill("http://localhost:11434");
  await page.getByRole("button", { name: "Connect and test" }).click();
  const offer = page.getByTestId("egress-offer");
  await expect(offer).toContainText("localhost cannot be allowed");
  await expect(offer.getByRole("button")).toHaveCount(0);
  expect(await axe(page)).toEqual([]);
});

test.describe("the step 4 offer in Spanish on a 390 px phone (oaf-ui#377)", () => {
  test.use({ locale: "es-ES", viewport: { width: 390, height: 844 } });

  test("fits the screen, and allowing the address finishes the step", async ({ page }) => {
    await visit(page, 3, UNREACHABLE);
    await page.getByLabel("Nombre").fill("Ollama local");
    await page.getByLabel("Dirección").fill("http://10.0.0.20:11434");
    await page.getByRole("button", { name: "Conectar y probar" }).click();
    const offer = page.getByTestId("egress-offer");
    await expect(offer).toContainText("¿10.0.0.20 está en tu red privada?");
    await expect(page.getByRole("alert").getByTestId("provider-refused")).toContainText("Ollama local se guardó y su prueba no pasó.");
    const allow = offer.getByRole("button", { name: "Permitir esta dirección y probar de nuevo" });
    expect(Math.round((await allow.boundingBox())!.height)).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(await axe(page)).toEqual([]);
    await allow.click();
    await expect(page.getByTestId("setup-step")).toHaveText("Opciones de inicio de sesión");
  });
});

test("the code prompt fits a 320 px phone at 200 % text, without sideways scrolling (oaf-ui#265)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await visit(page, 4, "&second_factor_expired");
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await page.getByRole("button", { name: "Skip for now" }).click();
  const prompt = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(prompt).toBeVisible();
  const { scroll, client } = await prompt.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
  expect(scroll).toBeLessThanOrEqual(client);
  for (const control of [prompt.getByLabel("Code"), prompt.getByRole("button", { name: "Cancel" }), prompt.getByRole("button", { name: "Confirm" })]) {
    const box = (await control.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  // Escape gives the focus back to the button that asked.
  await page.keyboard.press("Escape");
  await expect(prompt).toBeHidden();
  await expect(page.getByRole("button", { name: "Skip for now" })).toBeFocused();
});

/** Every `POST /v1/providers` this page's fake has answered. */
async function providerPosts(page: Page): Promise<string[]> {
  return (await page.evaluate(() => (window as unknown as { __oafRequestUrls(): string[] }).__oafRequestUrls())).filter((u) => u.startsWith("POST /v1/providers?"));
}

/** Moves within the app as a link does (no reload): the router follows `popstate`. */
async function goInApp(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState(null, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

test("a keyed provider sent again after a reload is not saved twice (oaf-ui#265)", async ({ page }) => {
  await visit(page, 3, "&second_factor_expired");
  const prompt = page.getByRole("dialog", { name: "Confirm it's you" });
  const connectOpenAi = async () => {
    await page.getByRole("combobox", { name: "Provider" }).click();
    await page.getByRole("option", { name: "OpenAI", exact: true }).click();
    await page.getByLabel("Name").fill("OpenAI prod");
    await page.getByLabel("API key").fill("sk-a-key-that-works");
    await page.getByRole("button", { name: "Connect and test" }).click();
  };
  await connectOpenAi();
  await prompt.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Use OpenAI prod and continue" })).toBeFocused();
  expect(await providerPosts(page)).toHaveLength(1);

  // Reloaded, the person asks for "a different" provider and types the same kind, name and key.
  await reboot(page);
  await page.getByRole("button", { name: "Connect a different provider" }).click();
  await connectOpenAi();
  await prompt.getByLabel("Code").fill(CODE);
  await prompt.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByTestId("setup-step")).toHaveText("Sign-in options");
  expect(await providerPosts(page)).toHaveLength(0);
});

test("the saved provider is still offered after going Home and back in the same session (oaf-ui#265)", async ({ page }) => {
  await visit(page, 3, "&second_factor_expired");
  await connectProvider(page);
  const prompt = page.getByRole("dialog", { name: "Confirm it's you" });
  await prompt.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Use Local Ollama and continue" })).toBeVisible();

  await goInApp(page, "/");
  await expect(page.getByTestId("setup-step")).toHaveCount(0);
  await goInApp(page, "/setup");
  // The cached list holds the provider this session saved: it is the way on, and the form is closed.
  await expect(page.getByRole("button", { name: "Use Local Ollama and continue" })).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveCount(0);
  // Asking for "a different" one and typing the same records the step with the saved one.
  await page.getByRole("button", { name: "Connect a different provider" }).click();
  await connectProvider(page);
  await prompt.getByLabel("Code").fill(CODE);
  await prompt.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByTestId("setup-step")).toHaveText("Sign-in options");
  expect(await providerPosts(page)).toHaveLength(1);
});

test.describe("in Spanish at 200 % text on a 320 px phone (oaf-ui#265)", () => {
  test.use({ locale: "es-ES", viewport: { width: 320, height: 640 } });

  test("the code prompt and the saved-provider action stay inside the screen", async ({ page }) => {
    await visit(page, 3, "&second_factor_expired");
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    // The form as it first opens: its address hint ("http://10.0.0.20:11434") is wider than the line.
    await expect(page.getByLabel("Dirección")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(await brokenWords(page)).toEqual([]);
    await page.getByLabel("Nombre").fill("Ollama de la oficina principal");
    await page.getByLabel("Dirección").fill("http://10.0.0.20:11434");
    await page.getByRole("button", { name: "Conectar y probar" }).click();

    const prompt = page.getByRole("dialog", { name: "Confirma que eres tú" });
    await expect(prompt).toBeVisible();
    const sideways = (el: Element) => el.scrollWidth - el.clientWidth;
    expect(await prompt.evaluate(sideways)).toBeLessThanOrEqual(0);
    await prompt.getByRole("button", { name: "Cancelar" }).click();

    // The long primary wraps inside its own fill, and the page does not scroll sideways.
    const useIt = page.getByRole("button", { name: "Usar Ollama de la oficina principal y continuar" });
    await expect(useIt).toBeVisible();
    const fits = await useIt.evaluate((button) => {
      const box = button.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(button);
      const text = range.getBoundingClientRect();
      return { inside: text.top >= box.top - 0.5 && text.bottom <= box.bottom + 0.5 && box.right <= window.innerWidth, page: document.documentElement.scrollWidth };
    });
    expect(fits.inside).toBe(true);
    expect(fits.page).toBeLessThanOrEqual(320);
    // And ordinary words stay whole: only a word wider than its whole line may break ("li/s/t/o" did).
    expect(await brokenWords(page)).toEqual([]);
  });
});

test.describe("in English at 200 % text on a 320 px phone (oaf-ui#265)", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("the provider form stays inside the screen, with whole words", async ({ page }) => {
    await visit(page, 3);
    await page.addStyleTag({ content: "html { font-size: 200% }" });
    await expect(page.getByLabel("Address")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    expect(await brokenWords(page)).toEqual([]);
  });
});

/**
 * The words on the page split across lines although they are narrower than the page's own column. Only a word
 * wider than that whole line may break; a box squeezed down to a few letters (which split "li/s/t/o") may not.
 */
async function brokenWords(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const main = document.querySelector("main");
    if (main === null) return ["(no main)"];
    const column = getComputedStyle(main);
    const line = main.clientWidth - parseFloat(column.paddingLeft) - parseFloat(column.paddingRight);
    const broken: string[] = [];
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (parent === null || parent.closest("[hidden], .sr-only") !== null) continue;
      const style = getComputedStyle(parent);
      for (const match of (node.textContent ?? "").matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
        if (lines.size < 2) continue;
        const probe = document.createElement("span");
        probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${style.font};letter-spacing:${style.letterSpacing}`;
        probe.textContent = match[0];
        document.body.append(probe);
        const width = probe.getBoundingClientRect().width;
        probe.remove();
        if (width <= line) broken.push(match[0]);
      }
    }
    return broken;
  });
}

test("test_setup_resumes_at_first_pending_step_after_reload", async ({ page }) => {
  await visit(page, 1);
  await completeThrough(page, "master_key");

  // The browser reloaded. The wizard holds no step of its own, so it comes back on the step the
  // server says is first unfinished.
  await reboot(page);
  await expect(page.getByTestId("setup-step")).toHaveText("Your AI");

  // And the server restarted. In this harness the installation's state is what a database would
  // hold and is restored; what a process would hold is thrown away, which is what `__oafRestartApi`
  // does. The session is therefore re-established from the refresh cookie before the step is read.
  expect(await restartApi(page)).toBe(1);
  await reboot(page);
  await expect(page.getByTestId("setup-step")).toHaveText("Your AI");

  // Step 3 is still recorded after the restart. (That no second master key is created on the way
  // back is the unit test "a reload in the middle of step 3 does not create a second master key",
  // which can count them; this harness cannot.)
  await expect(page.getByRole("listitem").filter({ hasText: "Master key and backup" })).toContainText("done");
  await page.getByRole("button", { name: "Connect and test" }).waitFor();
});

test("a second master key is not created when step 3 is reloaded in the middle", async ({ page }) => {
  await visit(page, 1);
  await createFirstAdmin(page);
  await enrolTwoFactor(page);
  await expect(page.getByRole("heading", { name: "Back up the master key" })).toBeVisible();
  const first = await page.getByText(/^mk-[0-9a-f]{12}$/).innerText();

  await reboot(page);
  await expect(page.getByRole("heading", { name: "Back up the master key" })).toBeVisible();
  // The same key, and no refusal on the screen: the vault was read before anything was created.
  await expect(page.getByText(first, { exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the sealed backup must be the one that was downloaded, and open with its passphrase", async ({ page }) => {
  await visit(page, 1);
  await createFirstAdmin(page);
  await enrolTwoFactor(page);
  await expect(page.getByRole("heading", { name: "Back up the master key" })).toBeVisible();
  await page.getByLabel("Backup passphrase").fill(PASSPHRASE);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the backup" }).click();
  await downloading;

  // Some other file is refused, in the service's own words, and the step stays open.
  await page.getByLabel("Upload the backup you saved").setInputFiles({
    name: "not-the-backup.sealed",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("this is not a sealed master key"),
  });
  await expect(page.getByRole("alert")).toContainText("This backup could not be opened with that passphrase, or it is for another key.");
  await expect(page.getByTestId("setup-step")).toHaveText("Master key and backup");
});

test("a spent or missing link is said plainly rather than shown as a form", async ({ page }) => {
  // No fragment at all: there is nothing to submit, so no form is offered.
  await page.goto(`${HARNESS}?setup=1&at=${encodeURIComponent("/setup")}`);
  await expect(page.getByRole("heading", { name: "Open the setup link" })).toBeVisible();
  await expect(page.getByText("oaf-admin setup-link")).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0);
});

test("a link opened on a finished install offers recovery, and leaves the address", async ({ page }) => {
  // `?setup` absent: the harness's default installation is one whose setup is finished.
  await page.goto(`${HARNESS}?signedout&at=${encodeURIComponent(`/setup#token=${LINK}`)}`);
  await expect(page.getByRole("heading", { name: "Recover operator access" })).toBeVisible();
  await expect(page.getByLabel("New password")).toBeVisible();
  await expect.poll(() => new URL(page.url()).hash).toBe("");
  expect(await axe(page)).toEqual([]);
});

test("a finished install opened without a link says so", async ({ page }) => {
  await page.goto(`${HARNESS}?signedout&at=${encodeURIComponent("/setup")}`);
  await expect(page.getByRole("heading", { name: "This server is already set up" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("the setup link leaves the address as soon as it is read, and goes into no later request", async ({ page }) => {
  await visit(page, 1);
  // Only from here: the harness's **own** URL carries the token in a query, because that is how a
  // test tells the page what address to pretend to be at. A real link carries it in the fragment of
  // the UI's own address and so never reaches a server at all; that shape is `oaf-api#128`'s to
  // issue, and `src/screens/m01/signed-out.tsx` says what scrubbing can and cannot undo.
  const seen: string[] = [];
  page.on("request", (request) => seen.push(request.url()));

  await createFirstAdmin(page);
  await expect(page.getByRole("heading", { name: "Add two-factor verification" })).toBeVisible();
  // `FakeApi` answers inside the page, so the API calls are not requests Playwright can observe;
  // what this catches is the token reaching a navigation, an asset URL or the address bar — the
  // half a browser can see and the unit tests cannot.
  expect(seen.filter((url) => url.includes(LINK))).toEqual([]);
  expect(new URL(page.url()).hash).toBe("");
  expect(new URL(page.url()).search).toBe("");
});

test("every setup step is usable from the keyboard alone", async ({ page }) => {
  await visit(page, 1);
  await page.getByLabel("Your name").focus();
  await page.keyboard.type(ADMIN.name);
  await page.keyboard.press("Tab");
  await page.keyboard.type(ADMIN.email);
  await page.keyboard.press("Tab");
  await page.keyboard.type(ADMIN.password);
  await page.keyboard.press("Tab");
  await page.keyboard.type(ADMIN.password);
  // Enter submits the form from inside a field, as a form should.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Add two-factor verification" })).toBeVisible();

  await page.getByLabel("Code from the app").focus();
  await page.keyboard.type(CODE);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Back up the master key" })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`test_every_screen_passes_axe (setup, ${theme})`, async ({ page }) => {
    test.setTimeout(AXE_SWEEP_BUDGET_MS);
    // The page first: before anybody is signed in the theme follows the system, and
    // `inThemeBeforeSignIn` needs a page to be on to check the class against it.
    await visit(page, 1);
    await inThemeBeforeSignIn(page, theme);
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await createFirstAdmin(page);
    await expect(page.getByRole("heading", { name: "Add two-factor verification" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await enrolTwoFactor(page);
    await expect(page.getByRole("heading", { name: "Back up the master key" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await backUpMasterKey(page);
    await expect(page.getByRole("heading", { name: "Connect your AI" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await connectProvider(page);
    await expect(page.getByRole("heading", { name: "Sign-in options" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await page.getByRole("button", { name: "Skip for now" }).click();
    await expect(page.getByRole("heading", { name: "Check that runs are isolated" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);

    // And the step carrying a list of problems, which is the state with the most on it.
    await hostFinds(page, ["docker_unreachable", "box_reached_host", "isolation_not_checked"]);
    await page.getByRole("button", { name: "Run the check", exact: true }).click();
    await expect(page.getByRole("list", { name: "What needs fixing" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);

    await hostFinds(page, []);
    await page.getByRole("button", { name: "Run the check again" }).click();
    await expect(page.getByRole("heading", { name: "You are ready" })).toBeVisible();
    await settled(page);
    expect(await axe(page)).toEqual([]);
  });
}

test("setup_usable_on_tablet_and_readable_on_phone", async ({ page }) => {
  for (const size of [{ width: 820, height: 1180 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await visit(page, 3);
    await expect(page.getByRole("heading", { name: "Connect your AI" })).toBeVisible();
    // Nothing spills sideways: a step somebody has to scroll horizontally to read is not readable.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${size.width}px`).toBeLessThanOrEqual(1);
  }
});

test("the setup link survives the reload that recovers a wizard file that failed to load", async ({ page }) => {
  // The wizard's file fails once, as it does on an install that is still coming up. The app then
  // reloads the page itself (`lazyRoute.ts`), after the token has already left the address. The
  // harness turns that reload off unless asked (`chunk_reload`, oaf-ui#329), and here it is tested.
  let failures = 0;
  await page.route("**/screens/setup/SetupWizard.tsx*", async (route) => {
    failures += 1;
    if (failures === 1) await route.abort();
    else await route.continue();
  });
  // The reload asks for `/setup`, which here is not the harness (see `reboot`), so it is sent there.
  const reloads: string[] = [];
  await page.route(/\/setup$/, async (route) => {
    reloads.push(route.request().url());
    // A page that moves on, not a 302: WebKit cannot be handed a redirect. It keeps the address's fragment, as a
    // redirect does, so a token the app left there is still seen below.
    const harness = `${HARNESS}?setup=1&chunk_reload&at=${encodeURIComponent("/setup")}`;
    await route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(harness)} + location.hash)</script>` });
  });

  await page.goto(`${HARNESS}?setup=1&chunk_reload&at=${encodeURIComponent(`/setup#${LINK}`)}`);

  // Two page loads, not one, so the wait is wider than the default.
  await expect(page.getByTestId("setup-step")).toBeVisible({ timeout: 20_000 });
  expect(failures).toBe(2);
  expect(reloads).toHaveLength(1);
  // The reload did not carry the token, and nothing keeps it once it has been read again.
  expect(reloads[0]).not.toContain(LINK);
  expect(page.url()).not.toContain(LINK);
  expect(await page.evaluate(() => JSON.stringify([{ ...sessionStorage }, { ...localStorage }]))).not.toContain(LINK);

  await createFirstAdmin(page);
  await expect(page.getByRole("heading", { name: "Add two-factor verification" })).toBeVisible();
});
