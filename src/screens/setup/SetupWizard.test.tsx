// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The first-run wizard against `FakeApi` (oaf-ui#7).
 *
 * What is measured here rather than in the browser: **where the step comes from**, and what each
 * call actually carried. `e2e/setup.spec.ts` drives the same flow through three real browsers and
 * proves it is usable and axe-clean; these tests read `fake.requests`, which is the only place the
 * claims "the setup link went out as a setup link and nothing else", "the password went out once"
 * and "no second master key was created" can be settled.
 */
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import jsQR from "jsqr";
import { beforeEach, expect, test } from "vitest";
import { Providers, Routes } from "../../App";
import { errorResponse, FAKE_SETUP_TOKEN, FAKE_STEP_UP_CODE, FakeApi } from "../../api/fake";
import { SessionHolder } from "../../api/session";
import en from "../../i18n/en.json";
import es from "../../i18n/es.json";
import setupScreenWords from "../../i18n/lazy/setupScreen.json";
import { createQueryClient, ME_KEY } from "../../api/react";
import { provideQueryClient, renderScreen, renderSignedIn } from "../harness";
import { backupBody } from "./MasterKeyStep";
import { StepUpPrompt } from "../../shell/StepUpPrompt";
import SetupWizard from "./SetupWizard";
import { forgetSetupToken, SETUP_KEY } from "./setup";

const PASSWORD = "a long enough first password";

beforeEach(() => {
  // The wizard holds the link in memory once read; each test opens a fresh page.
  forgetSetupToken();
  window.history.replaceState(null, "", "/setup");
});

/** Opens `/setup` with the printed link in the fragment, as the log's link does. */
function atSetupLink(token = FAKE_SETUP_TOKEN) {
  window.history.replaceState(null, "", `/setup#token=${token}`);
}

test("the wizard shows the first unfinished step, and reads it from the server", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  await renderSignedIn(fake, () => <SetupWizard />);

  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Your AI");
  // Not from anything this screen was told: the one read it made is the status.
  expect(fake.requestsTo("/v1/setup", "GET")).not.toHaveLength(0);
});

test("where setup is: a progress bar, the step under way in the activity tone, marked current", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  await renderSignedIn(fake, () => <SetupWizard />);
  await screen.findByTestId("setup-step");

  const bar = screen.getByRole("progressbar", { name: "Setup steps" });
  expect(bar).toHaveAttribute("aria-valuetext", expect.stringMatching(/^Step 4 of 7 · \d+ %$/));
  const current = screen.getByRole("listitem", { current: "step" });
  expect(current).toHaveTextContent("Your AI");
  expect(current.querySelector("[data-icon]")).toHaveClass("fb-spin", "text-activity");
});

test("a wizard opened without the setup link says so instead of showing a form", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.openFirstRun({ through: 1 });
  renderScreen(fake, () => <SetupWizard />);

  expect(await screen.findByRole("heading", { name: "Open the setup link" })).toBeVisible();
  expect(screen.getByText("oaf-admin setup-link")).toBeVisible();
  // A long command scrolls sideways in a narrow pane: a keyboard reaches it, and it has a name.
  const command = screen.getByRole("group", { name: setupScreenWords.en.setup.link_missing.command_label });
  expect(command.tagName).toBe("PRE");
  expect(command).toHaveAttribute("tabindex", "0");
  expect(command).toHaveTextContent("oaf-admin setup-link");
  expect(screen.queryByLabelText("Your name")).toBeNull();
});

test("test_first_admin_login_ends_through_handoff_code_not_a_cookie_from_setup", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.openFirstRun({ through: 1 });
  atSetupLink();
  const { session } = renderScreen(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await screen.findByRole("heading", { name: "Create the first account" });
  await user.type(screen.getByLabelText("Your name"), "Ada Lovelace");
  await user.type(screen.getByLabelText("Your email"), "ada@example.test");
  await user.type(screen.getByLabelText("Password"), PASSWORD);
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(PASSWORD);
  await user.type(screen.getByLabelText("Workspace name"), "Analytical Engine");
  await user.click(screen.getByRole("button", { name: "Create account and continue" }));

  // Signed in, and by the exchange rather than by anything setup set.
  await waitFor(() => expect(session.token).not.toBeNull());
  const admin = fake.requestsTo("/v1/setup/admin", "POST");
  expect(admin).toHaveLength(1);
  // The setup link went out as a setup link, which is accepted by this one operation and nothing
  // else — never as a `Bearer`, which would make it look like a platform credential.
  expect(admin[0].headers.get("authorization")).toBe(`Setup ${FAKE_SETUP_TOKEN}`);
  // Setup is not an `/v1/auth/*` path, so it is sent without the refresh cookie: the cookie is
  // `completeLogin`'s to receive.
  expect(admin[0].credentials).toBe("omit");
  expect(fake.requestsTo("/v1/auth/login/complete", "POST")).toHaveLength(1);
  // The browser's own address was recorded, so nobody had to type it (ADR 0009 points 3, 5, 11).
  expect(fake.recordedUiOrigin).toBe(window.location.origin);
  expect((admin[0].body as { workspace_name: string }).workspace_name).toBe("Analytical Engine");

  // The password went out once, in the body of the one call that creates the account, and the
  // field it was typed into is empty afterwards.
  const carried = fake.requests.filter((r) => JSON.stringify(r.body ?? null).includes(PASSWORD));
  expect(carried.map((r) => `${r.method} ${r.path}`)).toEqual(["POST /v1/setup/admin"]);

  // The link is out of the address bar, and out of the session history with it.
  expect(window.location.hash).toBe("");
});

/** Every recorded call that carried `token` anywhere: a header, the body or the query. */
function carrying(fake: FakeApi, token = FAKE_SETUP_TOKEN) {
  return fake.requests.filter(
    (r) => (r.headers.get("authorization") ?? "").includes(token) || JSON.stringify(r.body ?? null).includes(token) || r.query.toString().includes(token),
  );
}

test("the link leaves the address bar on arrival, and only the setup call carries it", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.openFirstRun({ through: 1 });
  atSetupLink();
  const { session } = renderScreen(fake, () => <SetupWizard />);
  // Out of the bar as soon as the wizard is drawn, before the form is even shown.
  expect(window.location.hash).toBe("");
  expect(window.location.href).not.toContain(FAKE_SETUP_TOKEN);
  await screen.findByRole("heading", { name: "Create the first account" });

  // Nothing the screen read on the way in carried it.
  expect(carrying(fake)).toHaveLength(0);

  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Your name"), "Ada Lovelace");
  await user.type(screen.getByLabelText("Your email"), "ada@example.test");
  await user.type(screen.getByLabelText("Password"), PASSWORD);
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(PASSWORD);
  await user.click(screen.getByRole("button", { name: "Create account and continue" }));
  await waitFor(() => expect(session.token).not.toBeNull());

  // And of every call made, the setup call is the one that carried it.
  expect(carrying(fake).map((r) => `${r.method} ${r.path}`)).toEqual(["POST /v1/setup/admin"]);
});

test("the link leaves the address bar on paths that never draw the form", async () => {
  // The status read failing, the likely case on a clean install while the API starts.
  const down = new FakeApi({ signedIn: false });
  down.openFirstRun({ through: 1 });
  down.setNetworkDown(true);
  atSetupLink();
  const first = renderScreen(down, () => <SetupWizard />);
  expect(await screen.findByRole("alert")).toHaveTextContent("The service cannot be reached.");
  expect(window.location.href).not.toContain(FAKE_SETUP_TOKEN);
  first.unmount();

  // The link opened again once a session exists and a later step is current.
  forgetSetupToken();
  const later = new FakeApi();
  later.openFirstRun({ through: 3 });
  atSetupLink();
  await renderSignedIn(later, () => <SetupWizard />);
  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Your AI");
  expect(window.location.href).not.toContain(FAKE_SETUP_TOKEN);
  expect(carrying(later)).toHaveLength(0);
});

test("a failed sign-in after the first admin is created still leads to enrolment, never to the shell", async () => {
  // `createFirstAdmin` succeeds and `completeLogin` then fails: the account exists and the browser
  // holds no session. The way back is signing in with the password just set, and from there every
  // path leads into the wizard — the shell, whose every read this session is refused, never mounts.
  const fake = new FakeApi({ signedIn: false });
  fake.openFirstRun({ through: 1 });
  fake.failNext("POST", "/v1/auth/login/complete", 503, "service.unavailable");
  atSetupLink();
  const { session } = renderScreen(fake, (s) => <Routes session={s} apiBaseUrl={fake.baseUrl} />);
  // Nothing here is about typing: the fields are filled by pasting, one input event each, rather than
  // by some 130 keystrokes that each re-render the whole app (oaf-ui#77).
  const user = userEvent.setup();
  const fill = async (field: HTMLElement, text: string) => {
    await user.click(field);
    await user.paste(text);
  };

  await screen.findByRole("heading", { name: "Create the first account" });
  await fill(screen.getByLabelText("Your name"), "Ada Lovelace");
  await fill(screen.getByLabelText("Your email"), "ada@example.test");
  await fill(screen.getByLabelText("Password"), PASSWORD);
  await fill(screen.getByLabelText("Confirm password"), PASSWORD);
  await user.click(screen.getByRole("button", { name: "Create account and continue" }));
  await screen.findByRole("alert");
  expect(session.state).toBe("signed_out");

  // Trying again is refused — the account exists — and the refusal offers the way in.
  await fill(screen.getByLabelText("Password"), PASSWORD);
  await fill(screen.getByLabelText("Confirm password"), PASSWORD);
  await user.click(screen.getByRole("button", { name: "Create account and continue" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(en.errors.auth.setup_already_done);
  await user.click(screen.getByRole("link", { name: "Sign in" }));

  expect(window.location.pathname).toBe("/sign-in");
  await fill(await screen.findByLabelText("Email"), "ada@example.test");
  await fill(screen.getByLabelText("Password"), PASSWORD);
  await user.click(screen.getByRole("button", { name: "Sign in" }));

  // Signed in, and sent to the wizard's enrolment rather than into the shell.
  expect(await screen.findByRole("heading", { name: "Add two-factor verification" })).toBeVisible();
  expect(window.location.pathname).toBe("/setup");
  expect(session.state).toBe("signed_in");
  // The shell never mounted: its frame is absent, and neither of the reads only it makes was sent.
  // (`/v1/tenant` is not one of them: the API provider reconciles the workspace on every new token.)
  expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
  for (const path of ["/v1/me/memberships", "/v1/roles"]) expect(fake.requestsTo(path, "GET"), path).toHaveLength(0);
  // It walks four screens through the whole router — setup, two refusals, sign-in, enrolment — and
  // with the rest of the suite running beside it that took close to the default five seconds
  // (oaf-ui#77). Alone it takes about one.
}, 15_000);

test("an un-enrolled first admin opening any other path is sent to the wizard", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 1 });
  fake.me = { ...fake.me, is_operator: true, two_factor_enrolled: false };
  fake.setupSteps[1] = "done";
  fake.refreshCookie = true;
  window.history.replaceState(null, "", "/agents");
  renderScreen(fake, (s) => <Routes session={s} apiBaseUrl={fake.baseUrl} />);

  expect(await screen.findByRole("heading", { name: "Add two-factor verification" })).toBeVisible();
  expect(window.location.pathname).toBe("/setup");
  expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
  for (const path of ["/v1/me/memberships", "/v1/roles"]) expect(fake.requestsTo(path, "GET"), path).toHaveLength(0);
});

test("a spent link is refused and the wizard shows the service's own words", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.openFirstRun({ through: 1, token: "stp_a_different_link" });
  atSetupLink();
  renderScreen(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await screen.findByRole("heading", { name: "Create the first account" });
  await user.type(screen.getByLabelText("Your name"), "Ada Lovelace");
  await user.type(screen.getByLabelText("Your email"), "ada@example.test");
  await user.type(screen.getByLabelText("Password"), PASSWORD);
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(PASSWORD);
  await user.click(screen.getByRole("button", { name: "Create account and continue" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("This setup link is not valid or was already used.");
});

test("enrolment is asked for once, and the step is recorded only after the code is confirmed", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 1 });
  // The state straight after `createFirstAdmin`: operator, signed in, no second factor yet.
  fake.me = { ...fake.me, is_operator: true, two_factor_enrolled: false };
  fake.setupSteps[1] = "done";
  fake.refreshCookie = true;
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Your account");
  // One enrolment, however many times the effect runs: a second would hand out a second secret.
  await waitFor(() => expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1));
  expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  // Nothing is recorded yet.
  expect(fake.setupSteps[2]).toBe("pending");

  await user.type(screen.getByLabelText("Code from the app"), "000000");
  await user.click(screen.getByRole("button", { name: "Confirm and continue" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("That code is not valid.");
  expect(fake.setupSteps[2]).toBe("pending");

  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Confirm and continue" }));
  await waitFor(() => expect(fake.setupSteps[2]).toBe("done"));
  // And on, with the step the server now reports.
  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Master key and backup");
});

/**
 * What a scanner reads from the squares drawn in the SVG. They are read back out of the path and
 * handed to an independent decoder, so this checks the drawn matrix, not the library that made it.
 * Colours are checked separately by the caller. A path in any other shape throws rather than
 * decoding a partial picture.
 */
function scanQr(svg: Element): string | null {
  const size = Number(svg.getAttribute("viewBox")!.split(" ")[2]);
  const d = svg.querySelector("path")!.getAttribute("d")!;
  const cell = /M(\d+) (\d+)h1v1h-1z/y;
  const dark = new Set<string>();
  for (let i = 0; i < d.length; ) {
    cell.lastIndex = i;
    const m = cell.exec(d);
    if (!m) throw new Error(`unexpected QR path at ${i}: ${d.slice(i, i + 20)}`);
    dark.add(`${m[1]},${m[2]}`);
    i = cell.lastIndex;
  }
  const scale = 8;
  const px = size * scale;
  const rgba = new Uint8ClampedArray(px * px * 4);
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const v = dark.has(`${Math.floor(x / scale)},${Math.floor(y / scale)}`) ? 0 : 255;
      rgba.set([v, v, v, 255], (y * px + x) * 4);
    }
  }
  return jsQR(rgba, px, px)?.data ?? null;
}

test("the setup key is shown as a QR code that scans to the same enrolment, and as text", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 1 });
  fake.me = { ...fake.me, is_operator: true, two_factor_enrolled: false };
  fake.setupSteps[1] = "done";
  fake.refreshCookie = true;
  await renderSignedIn(fake, () => <SetupWizard />);

  const qr = await screen.findByRole("img", { name: "QR code for your authenticator app" });
  const enrolment = fake.requestsTo("/v1/me/two-factor", "POST");
  expect(enrolment).toHaveLength(1);
  expect(scanQr(qr)).toBe(
    `otpauth://totp/OpenAgenticFramework:${encodeURIComponent(fake.me.email)}?secret=JBSWY3DPEHPK3PXP&issuer=OpenAgenticFramework&algorithm=SHA1&digits=6&period=30`,
  );
  // Dark squares on a light ground, from the tokens that stay the same in both themes.
  expect(qr.querySelector("path")).toHaveClass("fill-qr-dark");
  expect(qr.querySelector("rect")).toHaveClass("fill-qr-light");
  // The typed key stays, for a screen reader or a keyboard.
  expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();
});

test("the first account is not created while the two passwords differ", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.openFirstRun({ through: 1 });
  atSetupLink();
  const { session } = renderScreen(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await screen.findByRole("heading", { name: "Create the first account" });
  await user.type(screen.getByLabelText("Your name"), "Ada Lovelace");
  await user.type(screen.getByLabelText("Your email"), "ada@example.test");
  await user.type(screen.getByLabelText("Password"), PASSWORD);
  await user.type(screen.getByLabelText("Confirm password"), `${PASSWORD}x`);
  // Not while typing (validation B): Enter submits, the check stops it and says why, as an alert.
  expect(screen.queryByText("The passwords do not match.")).toBeNull();
  const submit = screen.getByRole("button", { name: "Create account and continue" });
  await user.type(screen.getByLabelText("Confirm password"), "{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent("The passwords do not match.");
  expect(fake.requestsTo("/v1/setup/admin", "POST")).toHaveLength(0);

  await user.type(screen.getByLabelText("Confirm password"), "{Backspace}");
  await user.click(submit);
  await waitFor(() => expect(session.token).not.toBeNull());
  expect(fake.requestsTo("/v1/setup/admin", "POST")).toHaveLength(1);
});

test("the master key is created, the warning is said first, and downloading is not confirming", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 2 });
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Master key and backup");
  // The part nobody expects is on the screen before the button that acts on it.
  expect(screen.getByRole("note")).toHaveTextContent("every stored secret is gone for good");
  expect(screen.getByRole("note")).toHaveAttribute("data-tone", "warning");
  await waitFor(() => expect(fake.masterKeys).toHaveLength(1));
  expect(fake.setupSteps[3]).toBe("pending");

  await user.type(screen.getByLabelText("Backup passphrase"), "a long backup passphrase");
  await user.click(screen.getByRole("button", { name: "Download the backup" }));
  expect(await screen.findByText(/saving the backup as mk-/)).toBeVisible();

  // Downloading is not confirming. The step stays open until the file comes back and opens, and
  // the passphrase was sent to exactly one operation — the one that seals the backup with it.
  expect(fake.setupSteps[3]).toBe("pending");
  const carried = fake.requests.filter((r) => JSON.stringify(r.body ?? null).includes("a long backup passphrase"));
  expect(carried.map((r) => r.path)).toEqual(["/v1/operator/vault/master-keys/{key_id}/sealed-backup".replace("{key_id}", fake.masterKeys[0].key_id)]);
});

test("the backup is confirmed with the file as a file part, under the names the service reads", async () => {
  // The body's shape, asserted directly. A file inside a `FormData` does not survive
  // serialisation under jsdom — every part comes out empty — so the **bytes** reaching the service
  // are `e2e/setup.spec.ts`'s claim, in a browser that serialises multipart properly. What is
  // settled here is that the file goes as a file, under its own name, with the passphrase beside it.
  const file = new File(["OAF-SEALED-MASTER-KEY\nmk-000000000001\n"], "mk-000000000001.sealed");
  const body = backupBody(file, "a long backup passphrase");
  const sealed = body.get("sealed");
  // A file part, not a string one: the service declares `sealed: UploadFile`, and a part without a
  // filename is parsed as text and refused.
  expect(sealed).toBeInstanceOf(File);
  expect((sealed as File).name).toBe("mk-000000000001.sealed");
  expect(await (sealed as File).text()).toBe("OAF-SEALED-MASTER-KEY\nmk-000000000001\n");
  expect(body.get("passphrase")).toBe("a long backup passphrase");
  expect([...body.keys()].sort()).toEqual(["passphrase", "sealed"]);
});

test("test_master_key_step_done_only_after_backup_confirmed_by_upload", async () => {
  // The service's half, at the wire. The multipart body is written here as a browser writes it,
  // because jsdom's `FormData` cannot (see above) — and the claim is about what the service does
  // with the bytes, not about who assembled them.
  const fake = new FakeApi();
  fake.openFirstRun({ through: 2 });
  await renderSignedIn(fake, () => <SetupWizard />);
  await waitFor(() => expect(fake.masterKeys).toHaveLength(1));
  const keyId = fake.masterKeys[0].key_id;
  const passphrase = "a long backup passphrase";

  // Nothing is confirmed before a backup has even been handed out.
  expect(await confirm(fake, "anything at all", passphrase)).toBe("vault.backup_invalid");
  expect(fake.setupSteps[3]).toBe("pending");

  const download = await fake.fetch(
    new Request(`${fake.baseUrl}/v1/operator/vault/master-keys/${keyId}/sealed-backup`, {
      method: "POST",
      headers: { authorization: `Bearer ${fake.lastToken}`, "content-type": "application/json" },
      body: JSON.stringify({ passphrase }),
    }),
  );
  const sealed = await download.text();

  // The right file with the wrong passphrase is refused, and changes nothing.
  expect(await confirm(fake, sealed, "some other passphrase")).toBe("vault.backup_invalid");
  expect(fake.masterKeys[0].backup_confirmed_at).toBeNull();
  // A different file with the right passphrase is refused too.
  expect(await confirm(fake, "OAF-SEALED-MASTER-KEY\nmk-somebody-elses\n", passphrase)).toBe("vault.backup_invalid");
  expect(fake.masterKeys[0].backup_confirmed_at).toBeNull();

  // The file that went out, with the passphrase it was sealed with. Only this confirms it.
  expect(await confirm(fake, sealed, passphrase)).toBe("ok");
  expect(fake.masterKeys[0].backup_confirmed_at).not.toBeNull();

  // And only now will the service record the step.
  const recorded = await fake.fetch(
    new Request(`${fake.baseUrl}/v1/setup/steps/3`, {
      method: "POST",
      headers: { authorization: `Bearer ${fake.lastToken}`, "content-type": "application/json" },
      body: JSON.stringify({ state: "done" }),
    }),
  );
  expect(recorded.ok).toBe(true);
  expect(fake.setupSteps[3]).toBe("done");
});

/** Posts a multipart backup confirmation exactly as a browser's `FormData` writes it. */
async function confirm(fake: FakeApi, sealed: string, passphrase: string): Promise<string> {
  const boundary = "----oafTestBoundary";
  const body =
    `--${boundary}\r\nContent-Disposition: form-data; name="sealed"; filename="backup.sealed"\r\n` +
    `Content-Type: application/octet-stream\r\n\r\n${sealed}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="passphrase"\r\n\r\n${passphrase}\r\n` +
    `--${boundary}--\r\n`;
  const response = await fake.fetch(
    new Request(`${fake.baseUrl}/v1/operator/vault/backup-confirmation`, {
      method: "POST",
      headers: { authorization: `Bearer ${fake.lastToken}`, "content-type": `multipart/form-data; boundary=${boundary}` },
      body,
    }),
  );
  if (response.ok) return "ok";
  return ((await response.json()) as { error: { code: string } }).error.code;
}

test("a reload in the middle of step 3 does not create a second master key", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 2 });
  const { unmount } = await renderSignedIn(fake, () => <SetupWizard />);
  await waitFor(() => expect(fake.masterKeys).toHaveLength(1));
  const first = fake.masterKeys[0].key_id;
  unmount();

  // The page comes back on the same install, which already has a key.
  await renderSignedIn(fake, () => <SetupWizard />);
  expect(await screen.findByText(first)).toBeVisible();
  expect(fake.masterKeys).toHaveLength(1);
  expect(fake.requestsTo("/v1/setup/master-key", "POST")).toHaveLength(1);
});

test("test_provider_step_done_only_after_live_test_ok", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.rejectedKeys.add("sk-refused-by-the-provider");
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Your AI");
  await user.click(screen.getByRole("combobox", { name: "Provider" }));
  await user.click(await screen.findByRole("option", { name: "Anthropic" }));
  await user.type(screen.getByLabelText("Name"), "Anthropic prod");
  await user.type(screen.getByLabelText("API key"), "sk-refused-by-the-provider");
  await user.click(screen.getByRole("button", { name: "Connect and test" }));

  // Stored and failing: a 201 is not a passed test, and the step stays open.
  await waitFor(() => expect(fake.providers).toHaveLength(1));
  expect(await screen.findByRole("alert")).toHaveTextContent("The provider did not accept this key.");
  expect(fake.setupSteps[4]).toBe("pending");
  expect(fake.requestsTo("/v1/setup/steps/4", "POST")).toHaveLength(0);
  // What the refusal left behind is said inside the same message, not in a second banner (oaf-ui#377).
  expect(within(screen.getByRole("alert")).getByTestId("provider-refused")).toHaveTextContent("Anthropic prod was saved, and its test did not pass.");
  // A refused key is not an address problem: nothing offers an allowlist entry.
  expect(screen.queryByTestId("egress-offer")).toBeNull();
});

test("a provider the server cannot reach is pointed at the egress allowlist", async () => {
  // The first-run case: the address is right and the egress allowlist has no entry for it, so the
  // only thing the operator can act on is the allowlist (rulings RA2). The step stays open, and the
  // message beside it must name the allowlist rather than the address they just typed correctly.
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.unreachableBaseUrls.add("http://ollama.internal:11434");
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Your AI");
  await user.type(screen.getByLabelText("Name"), "Local Ollama");
  await user.type(screen.getByLabelText("Address"), "http://ollama.internal:11434");
  await user.click(screen.getByRole("button", { name: "Connect and test" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("allowlist");
  expect(alert).toHaveTextContent("key_test");
  // The code under test is the reachability one and not the screen's fallback: the stored provider
  // records what the test reported, and a key nothing asked for was not blamed for it.
  expect(fake.providers[0].last_test_error).toBe("provider.unreachable");
  expect(fake.setupSteps[4]).toBe("pending");
});

/** Step 4 with an Ollama at `address`, sent once and refused as unreachable. */
async function refusedAt(fake: FakeApi, address: string) {
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();
  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Your AI");
  await user.type(screen.getByLabelText("Name"), "Local Ollama");
  await user.type(screen.getByLabelText("Address"), address);
  await user.click(screen.getByRole("button", { name: "Connect and test" }));
  await screen.findByRole("alert");
  return user;
}

test("a refused private address is offered as an allowlist entry, and allowing it tests again (oaf-ui#377)", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.unreachableBaseUrls.add("http://10.0.0.20:11434");
  fake.egressAllowlist = [{ target: "wiki.internal", port: 443, tenants: "all", route_kinds: ["connection"], reason: "Office wiki" }];
  const user = await refusedAt(fake, "http://10.0.0.20:11434");
  const workspace = fake.tenants[fake.me.membership_id];

  // One message for the refusal and what it left behind, then the offer: conditional, with the exact entry.
  expect(within(screen.getByRole("alert")).getByTestId("provider-refused")).toHaveTextContent("Local Ollama was saved, and its test did not pass.");
  const offer = await screen.findByTestId("egress-offer");
  expect(offer).toHaveAttribute("data-offer", "allow");
  expect(offer).toHaveTextContent("Is 10.0.0.20 on your private network?");
  expect(offer).toHaveTextContent("If the provider is down or the address is wrong, allowing it does not fix that.");
  const entry = within(offer).getByLabelText("The entry that will be added");
  expect(entry).toHaveTextContent("10.0.0.20, port 11434");
  expect(entry).toHaveTextContent("using the provider and testing its key");
  await waitFor(() => expect(entry).toHaveTextContent(workspace.name));
  // One primary action: while the offer leads, the form's own submit steps back.
  expect(screen.getByRole("button", { name: "Connect and test" })).not.toHaveClass("bg-accent");
  expect(within(offer).getByRole("button", { name: "Allow this address and test again" })).toHaveClass("bg-accent");

  await user.click(within(offer).getByRole("button", { name: "Allow this address and test again" }));

  // Written whole, the other entry kept, the new one for this workspace and the provider's two route kinds only.
  await waitFor(() => expect(fake.requestsTo("/v1/operator/egress-allowlist", "PUT")).toHaveLength(1));
  expect(fake.egressAllowlist).toEqual([
    { target: "wiki.internal", port: 443, tenants: "all", route_kinds: ["connection"], reason: "Office wiki" },
    { target: "10.0.0.20", port: 11434, tenants: [workspace.id], route_kinds: ["provider", "key_test"], reason: "Provider from first-run setup" },
  ]);
  // Tested again: the refused provider was replaced, and the step is done.
  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  expect(fake.setupSteps[4]).toBe("done");
  expect(fake.providers.filter((p) => p.name === "Local Ollama")).toHaveLength(1);
});

test("an allowed address that still fails says the allowlist is no longer the cause (oaf-ui#377)", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.unreachableBaseUrls.add("http://10.0.0.20:11434");
  fake.downBaseUrls.add("http://10.0.0.20:11434");
  const user = await refusedAt(fake, "http://10.0.0.20:11434");

  await user.click(await screen.findByRole("button", { name: "Allow this address and test again" }));

  const offer = await screen.findByText("10.0.0.20:11434 is allowed, and the test still does not pass");
  expect(offer.closest("[data-testid=egress-offer]")).toHaveAttribute("data-offer", "still");
  expect(screen.queryByRole("button", { name: "Allow this address and test again" })).toBeNull();
  expect(fake.egressAllowlist).toHaveLength(1);
  expect(fake.setupSteps[4]).toBe("pending");
});

test("localhost is never offered as an entry: the step says what to type instead (oaf-ui#377)", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.unreachableBaseUrls.add("http://localhost:11434");
  await refusedAt(fake, "http://localhost:11434");

  const offer = await screen.findByTestId("egress-offer");
  expect(offer).toHaveAttribute("data-offer", "never");
  expect(offer).toHaveTextContent("localhost cannot be allowed");
  expect(offer).toHaveTextContent("Type the network address of the machine the provider runs on");
  expect(within(offer).queryByRole("button")).toBeNull();
  expect(fake.requestsTo("/v1/operator/egress-allowlist")).toHaveLength(0);
});

test("a public IP gets no offer: the step says the allowlist is not the cause (review of #425)", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.unreachableBaseUrls.add("http://8.8.8.8:11434");
  await refusedAt(fake, "http://8.8.8.8:11434");

  const offer = await screen.findByTestId("egress-offer");
  expect(offer).toHaveAttribute("data-offer", "public");
  expect(offer).toHaveTextContent("8.8.8.8 is a public address, so the allowlist is not the cause");
  expect(offer).toHaveTextContent("Check that the provider is running and that the address is right");
  expect(screen.queryByRole("button", { name: "Allow this address and test again" })).toBeNull();
  // With no offer leading, the form's own submit is the way on again.
  expect(screen.getByRole("button", { name: "Connect and test" })).toHaveClass("bg-accent");
});

test("the Ollama address hint gives a private address and says never localhost, in both languages (oaf-ui#377)", () => {
  for (const words of [setupScreenWords.en.setup.provider.base_url_hint, setupScreenWords.es.setup.provider.base_url_hint]) {
    expect(words).toContain("http://10.0.0.20:11434");
    expect(words).not.toContain("http://localhost");
  }
  expect(setupScreenWords.en.setup.provider.base_url_hint).toContain("Never localhost");
  expect(setupScreenWords.es.setup.provider.base_url_hint).toContain("Nunca localhost");
});

test("a backup the server already confirmed records step 3 instead of claiming it is done", async () => {
  // A reload between the confirmation and `completeSetupStep(3)` landing: the key's backup is
  // confirmed and the step is still pending.
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.setupSteps[3] = "pending";
  await renderSignedIn(fake, () => <SetupWizard />);

  // Recorded by the screen, with no second upload asked for, and the wizard moves on.
  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Your AI"));
  expect(fake.setupSteps[3]).toBe("done");
  expect(fake.requestsTo("/v1/operator/vault/backup-confirmation", "POST")).toHaveLength(0);
  expect(fake.requestsTo("/v1/setup/master-key", "POST")).toHaveLength(0);
});

test("when recording step 3 is refused, one button records it and nothing says it is done", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.setupSteps[3] = "pending";
  fake.failNext("POST", "/v1/setup/steps/3", 503, "service.unavailable");
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  const proceed = await screen.findByRole("button", { name: "Continue" });
  // The backup itself was opened: that is said in the success look, the step is not.
  expect(screen.getByTestId("backup-confirmed")).toHaveTextContent("The server opened the backup with its passphrase.");
  expect(screen.getByTestId("backup-confirmed").querySelector("[data-draw-icon]")).not.toBeNull();
  expect(fake.setupSteps[3]).toBe("pending");
  expect(screen.queryByText(/This step is done\./)).toBeNull();
  expect(screen.getByTestId("setup-step")).toHaveTextContent("Master key and backup");

  await user.click(proceed);
  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Your AI"));
  expect(fake.setupSteps[3]).toBe("done");
});

test("a retry after a refused test replaces the failing provider rather than adding one", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.rejectedKeys.add("sk-refused-by-the-provider");
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await screen.findByRole("button", { name: "Connect and test" });
  await user.click(screen.getByRole("combobox", { name: "Provider" }));
  await user.click(await screen.findByRole("option", { name: "Anthropic" }));
  await user.type(screen.getByLabelText("Name"), "Anthropic prod");
  await user.type(screen.getByLabelText("API key"), "sk-refused-by-the-provider");
  await user.click(screen.getByRole("button", { name: "Connect and test" }));
  await screen.findByText(/is removed and the corrected one is saved in its place/);
  expect(fake.providers).toHaveLength(1);
  const failing = fake.providers[0].id;

  // The key is corrected and the same name tried again.
  await user.clear(screen.getByLabelText("API key"));
  await user.type(screen.getByLabelText("API key"), "sk-a-key-that-works");
  await user.click(screen.getByRole("button", { name: "Connect and test" }));

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  // One provider, the passing one; the failing one was deleted, not left behind.
  expect(fake.providers.map((x) => [x.name, x.status])).toEqual([["Anthropic prod", "ok"]]);
  expect(fake.providers[0].id).not.toBe(failing);
  expect(fake.requestsTo(`/v1/providers/${failing}`, "DELETE")).toHaveLength(1);
});

test("a provider that already passed is offered on arrival and records step 4", async () => {
  // A reload between a passing test and `completeSetupStep(4)` landing.
  const fake = new FakeApi();
  fake.openFirstRun({ through: 4 });
  fake.setupSteps[4] = "pending";
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Use Local Ollama and continue" }));
  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  expect(fake.setupSteps[4]).toBe("done");
  expect(fake.requestsTo("/v1/providers", "POST")).toHaveLength(0);
});

// ---- a second factor that is no longer recent (oaf-ui#265) ---------------------------------------

/** Step 4 with a working Ollama typed in and sent, as the operator does. */
async function connectOllama(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole("button", { name: "Connect and test" });
  await user.type(screen.getByLabelText("Name"), "Local Ollama");
  await user.type(screen.getByLabelText("Address"), "http://ollama.internal:11434");
  await user.click(screen.getByRole("button", { name: "Connect and test" }));
}

test("a step completed with an expired second factor asks for a code in the wizard, then continues", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  // The code given at enrolment is older than the installation's window.
  fake.stepUpDone = false;
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await connectOllama(user);
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.type(within(dialog).getByLabelText("Code"), FAKE_STEP_UP_CODE);
  await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  expect(screen.queryByRole("dialog", { name: "Confirm it's you" })).toBeNull();
  expect(fake.setupSteps[4]).toBe("done");
  // Refused once, stepped up, and sent again: one provider, saved once.
  expect(fake.requestsTo("/v1/setup/steps/4", "POST")).toHaveLength(2);
  expect(fake.requestsTo("/v1/auth/step-up", "POST")).toHaveLength(1);
  expect(fake.requestsTo("/v1/providers", "POST")).toHaveLength(1);
  expect(fake.providers).toHaveLength(1);
});

test("a cancelled code prompt leaves step 4 open, and the retry does not save the provider again", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.stepUpDone = false;
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await connectOllama(user);
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

  // The refusal is said, the step is still open, and the provider that passed is the way on: the form
  // closes, and its focus goes to that button rather than to the body.
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(fake.setupSteps[4]).toBe("pending");
  expect(screen.getByText("Local Ollama is already connected and passed its test.")).toBeVisible();
  const useIt = screen.getByRole("button", { name: "Use Local Ollama and continue" });
  await waitFor(() => expect(useIt).toHaveFocus());
  expect(screen.queryByRole("button", { name: "Connect and test" })).toBeNull();

  await user.click(useIt);
  const again = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.type(within(again).getByLabelText("Code"), FAKE_STEP_UP_CODE);
  await user.click(within(again).getByRole("button", { name: "Confirm" }));

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  expect(fake.requestsTo("/v1/providers", "POST")).toHaveLength(1);
  expect(fake.providers.map((x) => [x.name, x.status])).toEqual([["Local Ollama", "ok"]]);
});

test("after a reload, the saved provider is the way on, and the same provider sent again is not saved twice", async () => {
  // The issue's route: the provider passed, step 4 was refused, and the page was opened again.
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.stepUpDone = false;
  const first = await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();
  await connectOllama(user);
  await user.click(within(await screen.findByRole("dialog", { name: "Confirm it's you" })).getByRole("button", { name: "Cancel" }));
  await screen.findByRole("button", { name: "Use Local Ollama and continue" });
  first.unmount();

  // A reload: a new page reads everything again.
  provideQueryClient(fake, createQueryClient());
  await renderSignedIn(fake, () => <SetupWizard />);
  // The form is closed: the saved provider is offered, and another one is an explicit choice.
  await screen.findByRole("button", { name: "Use Local Ollama and continue" });
  expect(screen.queryByLabelText("Name")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Connect a different provider" }));
  // The same provider typed again records the step with the one already saved.
  await connectOllama(user);
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.type(within(dialog).getByLabelText("Code"), FAKE_STEP_UP_CODE);
  await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  expect(fake.requestsTo("/v1/providers", "POST")).toHaveLength(1);
  expect(fake.providers).toHaveLength(1);
});

test("a different provider is connected only when asked for, and the step is recorded with it", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.failNext("POST", "/v1/setup/steps/4", 503, "service.unavailable");
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();
  await connectOllama(user);
  await screen.findByRole("button", { name: "Use Local Ollama and continue" });

  // Edits are made in a form the person opened on purpose, and what they typed is what is saved.
  expect(screen.getByRole("button", { name: "Use Local Ollama and continue" })).toHaveClass("bg-accent");
  await user.click(screen.getByRole("button", { name: "Connect a different provider" }));
  // One primary in the step: beside the open form, "Connect and test" is; the saved provider's action steps back.
  expect(screen.getByRole("button", { name: "Use Local Ollama and continue" })).not.toHaveClass("bg-accent");
  await user.type(screen.getByLabelText("Name"), "Office Ollama");
  await user.type(screen.getByLabelText("Address"), "http://ollama.office:11434");
  await user.click(screen.getByRole("button", { name: "Connect and test" }));

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  expect(fake.requestsTo("/v1/providers", "POST").map((r) => (r.body as { name: string }).name)).toEqual(["Local Ollama", "Office Ollama"]);
});

test("a refused step 4 offers the provider it saved, and that button records the step without a second one", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.failNext("POST", "/v1/setup/steps/4", 503, "service.unavailable");
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await connectOllama(user);
  await screen.findByRole("alert");
  expect(fake.setupSteps[4]).toBe("pending");

  await user.click(screen.getByRole("button", { name: "Use Local Ollama and continue" }));
  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  expect(fake.requestsTo("/v1/providers", "POST")).toHaveLength(1);
  expect(fake.providers).toHaveLength(1);
});

test("a saved provider removed elsewhere stops being offered once step 4 is refused, and can be connected again", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 4 });
  fake.setupSteps[4] = "pending";
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  const useIt = await screen.findByRole("button", { name: "Use Local Ollama and continue" });
  // Somebody removes it from another tab: the server now refuses step 4 for want of a passing provider.
  fake.providers.length = 0;
  await user.click(useIt);
  await screen.findByRole("alert");
  // Read again: no longer offered, and the form is open to connect it anew.
  await waitFor(() => expect(screen.queryByRole("button", { name: "Use Local Ollama and continue" })).toBeNull());
  await connectOllama(user);

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  expect(fake.requestsTo("/v1/providers", "POST")).toHaveLength(1);
  expect(fake.providers.map((x) => [x.name, x.status])).toEqual([["Local Ollama", "ok"]]);
});

test("correcting a failed alternative back to the saved provider removes the failing one first", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 4 });
  fake.setupSteps[4] = "pending";
  fake.unreachableBaseUrls.add("http://ollama.office:11434");
  const saved = fake.providers[0];
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Connect a different provider" }));
  await user.type(screen.getByLabelText("Name"), "Office Ollama");
  await user.type(screen.getByLabelText("Address"), "http://ollama.office:11434");
  await user.click(screen.getByRole("button", { name: "Connect and test" }));
  await screen.findByTestId("provider-refused");
  expect(fake.providers).toHaveLength(2);

  // Corrected to the connection that already passed: recorded with it, and the failing one is gone.
  await user.clear(screen.getByLabelText("Name"));
  await user.type(screen.getByLabelText("Name"), saved.name);
  await user.clear(screen.getByLabelText("Address"));
  await user.type(screen.getByLabelText("Address"), saved.base_url ?? "");
  await user.click(screen.getByRole("button", { name: "Connect and test" }));

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  expect(fake.providers.map((x) => x.id)).toEqual([saved.id]);
  expect(fake.requestsTo("/v1/providers", "POST")).toHaveLength(1);
});

test("a code check that never answers ends after the deadline, and the step can be tried again", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 4 });
  fake.stepUpDone = false;
  let stall = true;
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (stall && request.url.endsWith("/v1/auth/step-up")) return new Promise<Response>(() => {});
    return fake.fetch(request);
  };
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch, channel: null, stepUpTimeoutMs: 300 });
  await session.resume();
  render(
    <Providers session={session} queryClient={createQueryClient()}>
      <SetupWizard />
    </Providers>,
  );
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Skip for now" }));
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.type(within(dialog).getByLabelText("Code"), FAKE_STEP_UP_CODE);
  await user.click(within(dialog).getByRole("button", { name: "Confirm" }));
  await within(dialog).findByRole("button", { name: /Checking/ });

  // No answer: the prompt lets go, the step stays open saying no answer came and what to do, and nothing is stuck.
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Confirm it's you" })).toBeNull(), { timeout: 3000 });
  expect(await screen.findByRole("alert")).toHaveTextContent(en.ui.step_up_unanswered);
  expect(fake.setupSteps[5]).toBe("pending");

  stall = false;
  await user.click(screen.getByRole("button", { name: "Skip for now" }));
  const again = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.type(within(again).getByLabelText("Code"), FAKE_STEP_UP_CODE);
  await user.click(within(again).getByRole("button", { name: "Confirm" }));
  await waitFor(() => expect(fake.setupSteps[5]).toBe("skipped"));
});

test("a finish screen that loads slowly still takes the focus on its heading", async () => {
  const fake = atRunnerCheck();
  let hold = false;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const inner = fake.fetch;
  (fake as { fetch: typeof fake.fetch }).fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (hold && new URL(request.url).pathname === "/v1/me" && request.method === "GET") await held;
    return inner(request);
  };
  const queryClient = createQueryClient();
  provideQueryClient(fake, queryClient);
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  const run = await screen.findByRole("button", { name: "Run the check" });
  // The finish reads the profile afresh, and that read is slow.
  queryClient.removeQueries({ queryKey: ME_KEY });
  hold = true;
  await user.click(run);
  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Finish and go to Home"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  release();

  const heading = await screen.findByRole("heading", { level: 2, name: "You are ready" });
  await waitFor(() => expect(heading).toHaveFocus());
});

/** Lets a check that passed settle (the status re-read included), then makes the next Finish refused back to step 6. */
async function refuseNextFinish(fake: FakeApi) {
  await waitFor(() => expect(fake.requestsTo("/v1/setup", "GET").length).toBeGreaterThanOrEqual(2));
  await act(async () => {});
  fake.runnerProblems = ["docker_unreachable"];
  fake.setupSteps[6] = "pending";
}

test("a Finish refused back to the step the wizard opened on gives the focus to that step's heading", async () => {
  const fake = atRunnerCheck();
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Run the check" }));
  const finish = await screen.findByRole("button", { name: "Finish and go to Home" });
  await refuseNextFinish(fake);
  await user.click(finish);

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Isolation check"));
  await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: setupScreenWords.en.setup.runner.title })).toHaveFocus());
});

test("back on the finish screen it opened on, after a refused Finish and a passing check, the heading has the focus", async () => {
  const fake = atRunnerCheck();
  fake.setupSteps[6] = "done";
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Finish and go to Home");
  await refuseNextFinish(fake);
  await user.click(screen.getByRole("button", { name: "Finish and go to Home" }));
  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Isolation check"));
  fake.runnerProblems = [];
  await user.click(await screen.findByRole("button", { name: /Run the check/ }));

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Finish and go to Home"));
  await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "You are ready" })).toHaveFocus());
});

/** At step 4 with the second factor expired: saves OpenAI "OpenAI prod" with `key`, cancels the code, opens the form again. */
async function keyedProviderKeptAfterCancel(user: ReturnType<typeof userEvent.setup>) {
  const connect = async (key: string) => {
    await user.click(await screen.findByRole("combobox", { name: "Provider" }));
    await user.click(await screen.findByRole("option", { name: "OpenAI" }));
    await user.type(screen.getByLabelText("Name"), "OpenAI prod");
    await user.type(screen.getByLabelText("API key"), key);
    await user.click(screen.getByRole("button", { name: "Connect and test" }));
  };
  await connect("sk-first-key-that-works");
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await user.click(await screen.findByRole("button", { name: "Connect a different provider" }));
  return connect;
}

test("a new key typed for the saved keyed provider replaces its key, and the step is recorded with the same provider", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.stepUpDone = false;
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  const connect = await keyedProviderKeptAfterCancel(user);
  await connect("sk-second-key-the-person-wants");
  const again = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.type(within(again).getByLabelText("Code"), FAKE_STEP_UP_CODE);
  await user.click(within(again).getByRole("button", { name: "Confirm" }));

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Sign-in options"));
  expect(fake.providers).toHaveLength(1);
  expect(fake.requestsTo("/v1/providers", "POST")).toHaveLength(1);
  const puts = fake.requestsTo(`/v1/providers/${fake.providers[0].id}/key`, "PUT");
  expect(puts.map((r) => r.body)).toEqual([{ key: "sk-second-key-the-person-wants" }]);
});

test("a new key the provider refuses is said, the old one stays, and the step is not recorded", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 3 });
  fake.stepUpDone = false;
  fake.rejectedKeys.add("sk-mistyped");
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  const connect = await keyedProviderKeptAfterCancel(user);
  await connect("sk-mistyped");

  expect(await screen.findByRole("alert")).toHaveTextContent(en.errors.provider.key_rejected);
  expect(screen.queryByRole("dialog", { name: "Confirm it's you" })).toBeNull();
  expect(fake.setupSteps[4]).toBe("pending");
  expect(fake.providers).toHaveLength(1);
  expect(fake.providers[0].status).toBe("ok");
  expect(fake.requestsTo("/v1/providers", "POST")).toHaveLength(1);
  // What was typed stays for the correction.
  expect(screen.getByLabelText("API key")).toHaveValue("sk-mistyped");
});

test("Escape on the code prompt gives the focus back to the button that asked", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 4 });
  fake.stepUpDone = false;
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  const skip = await screen.findByRole("button", { name: "Skip for now" });
  await user.click(skip);
  await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.keyboard("{Escape}");

  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Confirm it's you" })).toBeNull());
  await waitFor(() => expect(screen.getByRole("button", { name: "Skip for now" })).toHaveFocus());
  expect(fake.setupSteps[5]).toBe("pending");
});

test("while a code is checked the prompt cannot be dismissed, and Cancel says why", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 4 });
  fake.stepUpDone = false;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const inner = fake.fetch;
  (fake as { fetch: typeof fake.fetch }).fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (request.url.endsWith("/v1/auth/step-up")) await held;
    return inner(request);
  };
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Skip for now" }));
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.type(within(dialog).getByLabelText("Code"), FAKE_STEP_UP_CODE);
  await user.click(within(dialog).getByRole("button", { name: "Confirm" }));
  await within(dialog).findByRole("button", { name: /Checking/ });

  const cancel = within(dialog).getByRole("button", { name: "Cancel" });
  expect(cancel).toHaveAttribute("aria-disabled", "true");
  await user.click(cancel);
  expect(cancel).toHaveAccessibleDescription("Wait while the code is checked.");
  await user.keyboard("{Escape}");
  expect(within(dialog).queryByRole("button", { name: "Close" })).toBeNull();
  expect(screen.getByRole("dialog", { name: "Confirm it's you" })).toBeVisible();

  release();
  await waitFor(() => expect(fake.setupSteps[5]).toBe("skipped"));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Confirm it's you" })).toBeNull());
});

test("a prompt unmounted while it asks lets the next refusal ask again", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 4 });
  fake.stepUpDone = false;
  const first = await renderSignedIn(fake, () => <StepUpPrompt />);
  const skip = () =>
    first.session.fetch(
      new Request(`${fake.baseUrl}/v1/setup/steps/5`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ state: "skipped" }) }),
    );
  const abandoned = skip();
  await screen.findByRole("dialog", { name: "Confirm it's you" });
  // The wizard leaves (in-app navigation) while the code is asked for.
  first.unmount();
  // Answered as a Cancel: the call comes back refused instead of waiting on a prompt that is gone.
  const gone = await abandoned;
  expect(((await gone.json()) as { error: { code: string } }).error.code).toBe("auth.step_up_required");

  // A prompt mounted later answers the next refusal, rather than the session waiting on the old ask.
  render(
    <Providers session={first.session} queryClient={createQueryClient()}>
      <StepUpPrompt />
    </Providers>,
  );
  const next = skip();
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await userEvent.type(within(dialog).getByLabelText("Code"), FAKE_STEP_UP_CODE);
  await userEvent.click(within(dialog).getByRole("button", { name: "Confirm" }));
  expect((await next).status).toBe(200);
  expect(fake.setupSteps[5]).toBe("skipped");
});

test("the later steps ask for a code the same way: skipping step 5 with an expired second factor", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 4 });
  fake.stepUpDone = false;
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Sign-in options");
  await user.click(screen.getByRole("button", { name: "Skip for now" }));
  const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
  await user.type(within(dialog).getByLabelText("Code"), FAKE_STEP_UP_CODE);
  await user.click(within(dialog).getByRole("button", { name: "Confirm" }));

  await waitFor(() => expect(fake.setupSteps[5]).toBe("skipped"));
  await waitFor(() => expect(screen.getByTestId("setup-step")).not.toHaveTextContent("Sign-in options"));
});

test("test_sign_in_step_is_skippable_and_others_are_not", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 4 });
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Sign-in options");
  await user.click(screen.getByRole("button", { name: "Skip for now" }));
  await waitFor(() => expect(fake.setupSteps[5]).toBe("skipped"));
  expect((fake.requestsTo("/v1/setup/steps/5", "POST")[0].body as { state: string }).state).toBe("skipped");

  // The service is the one that refuses a skip anywhere else, and it does.
  const { response } = await (async () => {
    const r = await fake.fetch(
      new Request(`${fake.baseUrl}/v1/setup/steps/4`, {
        method: "POST",
        headers: { authorization: `Bearer ${fake.lastToken}`, "content-type": "application/json" },
        body: JSON.stringify({ state: "skipped" }),
      }),
    );
    return { response: r };
  })();
  expect(response.status).toBe(409);
  expect(((await response.json()) as { error: { code: string } }).error.code).toBe("setup.step_not_skippable");
});

/** An install with everything but the runner check settled: the step this file is about. */
function atRunnerCheck(): FakeApi {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 4 });
  fake.setupSteps[5] = "skipped";
  return fake;
}

test("the wizard stops on step 6, and runs the check only when asked to", async () => {
  // `finishSetup` requires step 6 (oaf-api#384), so a wizard that offered the finish here would
  // offer one the server refuses. And the check starts containers: it is never run on arrival, or
  // it would fire again on every reload and on the status re-read that follows each check.
  const fake = atRunnerCheck();
  await renderSignedIn(fake, () => <SetupWizard />);

  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Isolation check");
  expect(screen.queryByRole("button", { name: "Finish and go to Home" })).toBeNull();
  expect(screen.getByRole("button", { name: "Run the check" })).toBeVisible();
  expect(fake.requestsTo("/v1/setup/runner-check", "POST")).toHaveLength(0);
});

test("setup_step6_shows_docker_socket_not_reachable", async () => {
  // The socket hidden from the API container: the check finds it, and says so in this person's
  // words rather than in whichever language the runner resolved its own message in.
  const fake = atRunnerCheck();
  fake.runnerProblems = ["docker_unreachable", "box_reached_host"];
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Run the check" }));

  const problems = await screen.findByRole("list", { name: "What needs fixing" });
  expect(problems).toHaveTextContent("Docker socket not reachable.");
  expect(problems).toHaveTextContent("A test box reached this host.");
  // Not a pass, and the wizard has not moved: step 6 is back to pending and the finish is not on
  // offer. The server decides that, and the screen read it back rather than deciding it here.
  expect(fake.setupSteps[6]).toBe("pending");
  expect(screen.getByTestId("setup-step")).toHaveTextContent("Isolation check");
  expect(screen.queryByRole("button", { name: "Finish and go to Home" })).toBeNull();
  expect(screen.queryByText("Isolation works.")).toBeNull();
});

test("a check that could not be made says what to do, not that a box got out", async () => {
  const fake = atRunnerCheck();
  fake.runnerProblems = ["isolation_not_checked"];
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Run the check" }));
  const problems = await screen.findByRole("list", { name: "What needs fixing" });
  expect(problems).toHaveTextContent("could not check whether test boxes are isolated");
  expect(problems).toHaveTextContent("allow the runner's network to reach the port");
  expect(problems).toHaveTextContent("OAF_RUNNER_CHECK_HOST_PORTS");
  expect(problems).not.toHaveTextContent("no words for");
});

test("a problem this build has no words for is still named, by its code", async () => {
  const fake = atRunnerCheck();
  // A runner ahead of this UI: the code is not in the catalogue, and dropping it would leave an
  // operator with a check that failed for no stated reason.
  fake.runnerProblems = ["box_broke_the_fourth_wall" as "box_privileged"];
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Run the check" }));
  expect(await screen.findByRole("list", { name: "What needs fixing" })).toHaveTextContent(
    "The check found a problem this screen has no words for: box_broke_the_fourth_wall.",
  );
});

test("a check that could not be made is not a pass, and is not blamed on a box", async () => {
  const fake = atRunnerCheck();
  fake.runnerUnavailable = true;
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Run the check" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("The service is not available right now.");
  // Nothing is claimed about the runner: no pass, and no list of things wrong with a box either.
  expect(screen.queryByText("Isolation works.")).toBeNull();
  expect(screen.queryByRole("list", { name: "What needs fixing" })).toBeNull();
  expect(fake.setupSteps[6]).toBe("pending");
  expect(screen.getByTestId("setup-step")).toHaveTextContent("Isolation check");
});

test("a pass after a failure records step 6 and the wizard moves to the finish", async () => {
  const fake = atRunnerCheck();
  fake.runnerProblems = ["docker_unreachable"];
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Run the check" }));
  await screen.findByRole("list", { name: "What needs fixing" });

  // The operator fixes the host and runs it again: the second check is a real second call, and it
  // is the one that decides the step.
  fake.runnerProblems = [];
  await user.click(screen.getByRole("button", { name: "Run the check again" }));

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Finish and go to Home"));
  expect(fake.setupSteps[6]).toBe("done");
  expect(fake.requestsTo("/v1/setup/runner-check", "POST")).toHaveLength(2);
  // Nothing the wizard did recorded the step: `runRunnerCheck` writes it, and no button here.
  expect(fake.requestsTo("/v1/setup/steps/6", "POST")).toHaveLength(0);
  expect(screen.queryByRole("list", { name: "What needs fixing" })).toBeNull();
});

test("the server refuses a step 6 nothing has checked, so the wizard cannot record it by hand", async () => {
  // A claim about the fake, which the screen's shape depends on: if `completeSetupStep(6, "done")`
  // were accepted, a status could say boxes are isolated when nothing had checked.
  const fake = atRunnerCheck();
  const token = fake.mintToken();
  const response = await fake.fetch(
    new Request(`${fake.baseUrl}/v1/setup/steps/6`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ state: "done" }),
    }),
  );
  expect(response.status).toBe(409);
  expect(((await response.json()) as { error: { code: string } }).error.code).toBe("setup.step_incomplete");
  expect(fake.setupSteps[6]).toBe("pending");
});

test("finishing closes setup, spends the link and lands on Home", async () => {
  const fake = atRunnerCheck();
  // Step 6 has passed, which is what `finishSetup` now requires (oaf-api#384).
  fake.setupSteps[6] = "done";
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Finish and go to Home");
  expect(screen.getByText("The isolation check passed, so this server can start runs safely.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Finish and go to Home" }));

  await waitFor(() => expect(fake.setupCompletedAt).not.toBeNull());
  expect(fake.setupToken).toBeNull();
  expect(window.location.pathname).toBe("/");
});

test("a finish refused because step 6 went back to pending returns the wizard to step 6", async () => {
  // The wizard reached the finish on a passing check; then a later check, run elsewhere, failed and
  // put step 6 back to pending. The screen's copy of the status still says done.
  const fake = atRunnerCheck();
  fake.setupSteps[6] = "done";
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();
  expect(await screen.findByTestId("setup-step")).toHaveTextContent("Finish and go to Home");
  // The re-read on arrival has landed (and still said done) before anything changes elsewhere.
  await waitFor(() => expect(fake.requestsTo("/v1/setup", "GET").length).toBeGreaterThanOrEqual(2));
  await act(async () => {});
  fake.runnerProblems = ["docker_unreachable"];
  fake.setupSteps[6] = "pending";

  await user.click(screen.getByRole("button", { name: "Finish and go to Home" }));

  // Refused by the server, and the wizard believed the server rather than its cache.
  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Isolation check"));
  expect(fake.setupCompletedAt).toBeNull();
  expect(screen.getByText("This setup step is not finished yet.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Finish and go to Home" })).toBeNull();
  // And step 6 says what is wrong now: the check ran once for the refusal, not once per draw.
  const problems = await screen.findByRole("list", { name: "What needs fixing" });
  expect(problems).toHaveTextContent("Docker socket not reachable.");
  expect(fake.requestsTo("/v1/setup/runner-check", "POST")).toHaveLength(1);
});

test("the finish re-reads the status on arrival instead of trusting the cached one", async () => {
  // A cached status that still says step 6 is done, held as fresh, while the server says pending.
  const fake = atRunnerCheck();
  const queryClient = createQueryClient();
  const stale = { ...(await (await fake.fetch(new Request(`${fake.baseUrl}/v1/setup`))).json()) } as {
    steps: { step: number; state: string }[];
  };
  stale.steps = stale.steps.map((s) => (s.step === 6 ? { ...s, state: "done" } : s));
  queryClient.setQueryData(SETUP_KEY, stale, { updatedAt: Date.now() + 60 * 60 * 1000 });
  provideQueryClient(fake, queryClient);
  const before = fake.requestsTo("/v1/setup", "GET").length;

  await renderSignedIn(fake, () => <SetupWizard />);

  await waitFor(() => expect(screen.getByTestId("setup-step")).toHaveTextContent("Isolation check"));
  expect(fake.requestsTo("/v1/setup", "GET").length).toBeGreaterThan(before);
  expect(screen.queryByRole("button", { name: "Finish and go to Home" })).toBeNull();
  // Arriving this way is not a refusal: the check still waits to be asked for.
  expect(fake.requestsTo("/v1/setup/runner-check", "POST")).toHaveLength(0);
});

test("a finished install never offers the first-account form; a link opened there is for recovery", async () => {
  const fake = new FakeApi({ signedIn: false });
  atSetupLink();
  renderScreen(fake, () => <SetupWizard />);

  expect(await screen.findByRole("heading", { name: "Recover operator access" })).toBeVisible();
  expect(screen.queryByLabelText("Your name")).toBeNull();
  expect(screen.getByRole("link", { name: "Sign in" })).toBeVisible();
  // The link is out of the address bar.
  await waitFor(() => expect(window.location.hash).toBe(""));
});

test("the first admin's session is held to the first-admin exception, which the shell cannot survive", async () => {
  // Not a claim about a screen: a claim about the fake, which the wizard's shape depends on. A
  // fake that let this session read the workspace would make the "outside AppShell" decision look
  // like a preference.
  const fake = new FakeApi();
  fake.openFirstRun({ through: 1 });
  fake.me = { ...fake.me, is_operator: true, two_factor_enrolled: false };
  fake.refreshCookie = true;
  const token = fake.mintToken();

  for (const path of ["/v1/tenant", "/v1/me/memberships", "/v1/roles"]) {
    const response = await fake.fetch(new Request(`${fake.baseUrl}${path}`, { headers: { authorization: `Bearer ${token}` } }));
    expect(response.status, path).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code, path).toBe("auth.two_factor_enrolment_required");
  }
  // And what it is admitted to: `getCurrentUser`, the enrolment pair and `getSetupStatus` here;
  // `logout` is an `/v1/auth/*` route, answered before this check is reached.
  const admitted: [string, string][] = [
    ["GET", "/v1/me"],
    ["POST", "/v1/me/two-factor"],
    ["POST", "/v1/me/two-factor/confirmation"],
    ["GET", "/v1/setup"],
  ];
  for (const [method, path] of admitted) {
    const response = await fake.fetch(
      new Request(`${fake.baseUrl}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        ...(method === "POST" ? { body: JSON.stringify({ enrollment_id: "enr_none", code: "000000" }) } : {}),
      }),
    );
    // Not refused for want of enrolment; the confirmation of an unknown enrolment is refused on
    // its own terms, which is the point — it reached the operation.
    const code = response.ok ? null : ((await response.json()) as { error: { code: string } }).error.code;
    expect(code, `${method} ${path}`).not.toBe("auth.two_factor_enrolment_required");
  }
});

test("a status read that fails says why and offers a retry, rather than a blank page", async () => {
  // The likely case on a clean install: the browser reaches the UI before the API is answering.
  // This screen is drawn outside `AppShell`, so without a boundary of its own the throw would
  // unwind to the root and leave nothing at all in front of somebody installing the product.
  const fake = new FakeApi({ signedIn: false });
  fake.setNetworkDown(true);
  renderScreen(fake, () => <SetupWizard />);

  expect(await screen.findByRole("alert")).toHaveTextContent("The service cannot be reached.");
  const retry = screen.getByRole("button", { name: "Try again" });

  // And the retry is a retry: with the service back, the wizard draws.
  fake.setNetworkDown(false);
  await userEvent.setup().click(retry);
  expect(await screen.findByRole("heading", { name: "This server is already set up" })).toBeVisible();
});

test("what survives a restart carries no password, as a database holds no clear value", () => {
  // The development harness writes this snapshot to the browser's `sessionStorage`, so the claim
  // is worth a test rather than a comment: nothing password-shaped goes into it.
  const typed = "the password somebody typed into the form";
  const fake = new FakeApi();
  fake.openFirstRun({ through: 1 });
  fake.accounts.set("ada@example.test", { password: typed, name: "Ada Lovelace", verified: true });

  const snapshot = fake.installationSnapshot();
  expect(snapshot).not.toContain(typed);
  // The account itself is still there — it is the install's state, and only its password is not.
  expect(snapshot).toContain("ada@example.test");
});

test("test_every_error_code_has_en_and_es", () => {
  // Every refusal the wizard can meet has its own words in both catalogues. A code with none
  // still shows something — `ui.unknown_error_key` and a request id — which is the fallback for
  // an API ahead of this repository, not an acceptable answer for a code we already know about.
  const codes = [
    "setup.token_invalid",
    "setup.already_completed",
    "setup.step_out_of_order",
    "setup.step_not_skippable",
    "setup.step_incomplete",
    "setup.master_key_exists",
    "setup.origin_invalid",
    "auth.setup_already_done",
    "auth.two_factor_already_enrolled",
    "auth.two_factor_enrolment_required",
    "auth.second_factor_invalid",
    "auth.operator_required",
    "auth.weak_password",
    "vault.backup_invalid",
    "vault.key_not_found",
    // `runRunnerCheck` when the runner could not be asked at all.
    "platform.unavailable",
  ];
  for (const code of codes) {
    const [family, name] = code.split(".");
    for (const [lang, catalogue] of [["en", en], ["es", es]] as const) {
      const errors = catalogue.errors as Record<string, Record<string, string> | undefined>;
      expect(errors[family]?.[name], `${lang} ${code}`).toBeTruthy();
    }
  }
});

test("every runner problem the kernel can report has en and es words", () => {
  // The codes `RunnerCheckProblem.code` enumerates (M10, phase 2 Gaps G21; oaf-kernel#49). A code with no
  // words still shows something — the fallback above — but that is for a runner ahead of this
  // build, not an acceptable answer for a code we already know about.
  const codes = [
    "docker_unreachable",
    "isolated_network_unavailable",
    "box_image_missing",
    "box_start_failed",
    "box_reached_database",
    "box_reached_internal_listener",
    "box_reached_host",
    "box_reached_other_box",
    "broker_unreachable",
    "box_privileged",
    "isolation_not_checked",
  ];
  for (const code of codes) {
    for (const [lang, catalogue] of [["en", en], ["es", es]] as const) {
      expect((catalogue.runner.problem as Record<string, string | undefined>)[code], `${lang} ${code}`).toBeTruthy();
    }
  }
});

test("a link pasted into a tab opened without one is read and leaves the address bar", async () => {
  // Opened at `/setup` with no token, the page asks for the link. Pasting it into the same tab
  // changes only the fragment, so nothing reloads: the wizard must look again, take the token out
  // of the bar, and stop saying it is missing.
  const fake = new FakeApi({ signedIn: false });
  fake.openFirstRun({ through: 1 });
  window.history.replaceState(null, "", "/setup");
  renderScreen(fake, () => <SetupWizard />);
  expect(await screen.findByRole("heading", { name: setupScreenWords.en.setup.link_missing.title })).toBeInTheDocument();

  act(() => {
    window.history.replaceState(null, "", `/setup#token=${FAKE_SETUP_TOKEN}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(await screen.findByRole("heading", { name: "Create the first account" })).toBeInTheDocument();
  expect(window.location.href).not.toContain(FAKE_SETUP_TOKEN);
  expect(screen.queryByRole("heading", { name: setupScreenWords.en.setup.link_missing.title })).not.toBeInTheDocument();
});

test("the link as oaf-admin prints it, a bare fragment, is read and leaves the address bar", async () => {
  // M17 section 7: first-boot and setup-link print `<ui_origin>/setup#<token>`, with no `token=`.
  const fake = new FakeApi({ signedIn: false });
  fake.openFirstRun({ through: 1 });
  window.history.replaceState(null, "", `/setup#${FAKE_SETUP_TOKEN}`);
  renderScreen(fake, () => <SetupWizard />);
  expect(await screen.findByRole("heading", { name: "Create the first account" })).toBeInTheDocument();
  expect(window.location.href).not.toContain(FAKE_SETUP_TOKEN);
});

/** A refusal this build has no words for: the unknown error, with its reference. */
const unknownRefusal = () => errorResponse(500, "made.up_failure");
const SETUP_NEXT_STEP = "Look for this ID in the OAF service's logs, then try again.";

test("an unknown error creating the first account points at the service's logs, not at an admin who does not exist yet", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.openFirstRun({ through: 1 });
  fake.on("POST", "/v1/setup/admin", unknownRefusal);
  atSetupLink();
  renderScreen(fake, () => <SetupWizard />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Create the first account" });
  await user.type(screen.getByLabelText("Your name"), "Ada Lovelace");
  await user.type(screen.getByLabelText("Your email"), "ada@example.test");
  await user.type(screen.getByLabelText("Password"), PASSWORD);
  await user.click(screen.getByLabelText("Confirm password"));
  await user.paste(PASSWORD);
  await user.click(screen.getByRole("button", { name: "Create account and continue" }));
  expect(await screen.findByText(SETUP_NEXT_STEP)).toBeVisible();
  expect(screen.queryByText(/tell whoever runs OAF/)).toBeNull();
});

test("an unknown error creating the master key points at the service's logs", async () => {
  const fake = new FakeApi();
  fake.openFirstRun({ through: 2 });
  fake.on("POST", "/v1/setup/master-key", unknownRefusal);
  await renderSignedIn(fake, () => <SetupWizard />);
  expect(await screen.findByText(SETUP_NEXT_STEP)).toBeVisible();
  expect(screen.queryByText(/tell whoever runs OAF/)).toBeNull();
});

test("an unknown error finishing setup points at the service's logs", async () => {
  const fake = atRunnerCheck();
  fake.setupSteps[6] = "done";
  fake.on("POST", "/v1/setup/finish", unknownRefusal);
  await renderSignedIn(fake, () => <SetupWizard />);
  await screen.findByRole("button", { name: "Finish and go to Home" });
  await userEvent.setup().click(screen.getByRole("button", { name: "Finish and go to Home" }));
  expect(await screen.findByText(SETUP_NEXT_STEP)).toBeVisible();
  expect(screen.queryByText(/tell whoever runs OAF/)).toBeNull();
});
