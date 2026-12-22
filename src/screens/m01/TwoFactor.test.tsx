// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Account → Two-factor verification (oaf-ui#56): setting it up, and removing it.
 */
import { useState } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FAKE_STEP_UP_CODE, FakeApi } from "../../api/fake";
import { createApiClient } from "../../api/client";
import { SessionHolder } from "../../api/session";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import TwoFactor from "./TwoFactor";

function notEnrolled(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, two_factor_enrolled: false };
  return fake;
}

/**
 * A setup started before this page loaded: an earlier load of it, or another device. The browser
 * rendering the page holds nothing of it, as after a reload.
 */
async function startedElsewhere(fake: FakeApi): Promise<void> {
  const earlier = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null, locks: null });
  await earlier.resume();
  const { data } = await createApiClient(fake.baseUrl, earlier).POST("/v1/me/two-factor");
  expect(data?.enrollment_id).toBeTruthy();
  earlier.dispose();
}

test("visiting the page shows the state and a Set up button, and starts no enrolment", async () => {
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);

  expect(await screen.findByText("Two-factor verification is off for your account.")).toBeVisible();
  // The button is drawn only after the state was read, so by now any effect of the visit has run.
  // Each start replaces the pending secret, so a visit that started one would cancel the secret in
  // somebody's authenticator.
  expect(await screen.findByRole("button", { name: "Set up" })).toBeVisible();
  expect(fake.requestsTo("/v1/me/two-factor", "GET").length).toBeGreaterThan(0);
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(0);
  expect(fake.requestsTo("/v1/me/two-factor/enrollment", "DELETE")).toHaveLength(0);
  expect(screen.queryByRole("img", { name: "QR code for your authenticator app" })).toBeNull();
  expect(screen.queryByText("JBSWY3DPEHPK3PXP")).toBeNull();
  expect(screen.queryByLabelText("Code from the app")).toBeNull();
});

test("pressing Set up starts one enrolment and offers the QR code, the key and a first code", async () => {
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Set up" }));

  // One enrolment however many times the effect runs: a second hands out a second secret.
  await waitFor(() => expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1));
  expect(await screen.findByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  expect(screen.getByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Set up" })).toBeNull();

  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Confirm and continue" }));

  expect(await screen.findByText("Two-factor verification is on for your account from now on.")).toBeVisible();
  expect(fake.me.two_factor_enrolled).toBe(true);
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);
});

test("leaving and coming back says the setup is in progress, and Continue shows the same secret", async () => {
  const fake = notEnrolled();
  function Away() {
    const [here, setHere] = useState(true);
    return (
      <>
        <button onClick={() => setHere((h) => !h)}>toggle</button>
        {here && <TwoFactor />}
      </>
    );
  }
  await renderSignedIn(fake, () => <Away />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Set up" }));
  await screen.findByText("JBSWY3DPEHPK3PXP");
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);

  await user.click(screen.getByRole("button", { name: "toggle" }));
  await user.click(screen.getByRole("button", { name: "toggle" }));

  // Back on the page: the setup in progress, no new secret and no Set up that would replace it.
  expect(await screen.findByText(/A setup is already in progress for your account/)).toBeVisible();
  expect(screen.queryByText("JBSWY3DPEHPK3PXP")).toBeNull();
  expect(screen.queryByRole("button", { name: "Set up" })).toBeNull();
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);

  // The browser still holds the pending secret, so continuing is answered with it, not a new one.
  await user.click(screen.getByRole("button", { name: "Continue setup" }));
  expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);
  expect(fake.requestsTo("/v1/me/two-factor/enrollment", "DELETE")).toHaveLength(0);
});

test("Continue starts nothing when the held secret was let go while the page was open", async () => {
  const fake = notEnrolled();
  function Away() {
    const [here, setHere] = useState(true);
    return (
      <>
        <button onClick={() => setHere((h) => !h)}>toggle</button>
        {here && <TwoFactor />}
      </>
    );
  }
  const { session } = await renderSignedIn(fake, () => <Away />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Set up" }));
  await screen.findByText("JBSWY3DPEHPK3PXP");
  await user.click(screen.getByRole("button", { name: "toggle" }));
  await user.click(screen.getByRole("button", { name: "toggle" }));
  const continueButton = await screen.findByRole("button", { name: "Continue setup" });

  // The secret leaves this browser (its ten minutes ran out) with nothing redrawing the page.
  session.enrolmentDropped(fake.me.user_id);
  await user.click(continueButton);

  // Continuing now would start a new secret and replace the pending one without saying so.
  await waitFor(() => expect(screen.queryByRole("button", { name: "Continue setup" })).toBeNull());
  expect(screen.getByRole("button", { name: "Start over" })).toBeVisible();
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);
});

test("coming back waits for a new read rather than offering Set up from the earlier one", async () => {
  const fake = notEnrolled();
  function Away() {
    const [here, setHere] = useState(true);
    return (
      <>
        <button onClick={() => setHere((h) => !h)}>toggle</button>
        {here && <TwoFactor />}
      </>
    );
  }
  await renderSignedIn(fake, () => <Away />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Set up" }));
  await screen.findByText("JBSWY3DPEHPK3PXP");
  await user.click(screen.getByRole("button", { name: "toggle" }));

  // The read on the way back is held in flight. The first visit's answer said nothing was pending;
  // drawn again now, its Set up would replace the setup that has since been started.
  // Every read is held (a remount in strict mode may send it twice), and all are answered together.
  const held: (() => void)[] = [];
  const answer = () => held.splice(0).forEach((release) => release());
  fake.on("GET", "/v1/me/two-factor", (req) => new Promise<Response>((resolve) => held.push(() => resolve(fake.answerUnheld(req)))), 10);
  await user.click(screen.getByRole("button", { name: "toggle" }));
  // The read in flight is the loading region (its label after 300 ms, outside the busy placeholder so it
  // is spoken), never a stale Set up.
  expect(await screen.findByText("Loading")).toBeVisible();
  expect(screen.getByText("Loading").closest("[aria-busy]")).toBeNull();
  expect(screen.getByText("Loading").closest("[data-loading]")!.querySelector("[aria-busy=true]")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Set up" })).toBeNull();

  answer();
  expect(await screen.findByText(/A setup is already in progress for your account/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Set up" })).toBeNull();
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);
});

test("Set up after another tab started a setup is answered with that tab's secret", async () => {
  const fake = notEnrolled();
  const { session } = await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();
  const setUpButton = await screen.findByRole("button", { name: "Set up" });

  // Another tab of this browser starts a setup after this page read that nothing was pending.
  const other = createApiClient(fake.baseUrl, session);
  await session.startEnrolment(fake.me.user_id, async () => (await other.POST("/v1/me/two-factor")).data!);

  await user.click(setUpButton);
  expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);
});

test("a secret this browser still holds is not handed back once the server has nothing pending", async () => {
  const fake = notEnrolled();
  function Away() {
    const [here, setHere] = useState(true);
    return (
      <>
        <button onClick={() => setHere((h) => !h)}>toggle</button>
        {here && <TwoFactor />}
      </>
    );
  }
  await renderSignedIn(fake, () => <Away />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Set up" }));
  await screen.findByText("JBSWY3DPEHPK3PXP");
  await user.click(screen.getByRole("button", { name: "toggle" }));

  // Cancelled from another device while this page was away.
  const elsewhere = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null, locks: null });
  await elsewhere.resume();
  await createApiClient(fake.baseUrl, elsewhere).DELETE("/v1/me/two-factor/enrollment");
  elsewhere.dispose();

  await user.click(screen.getByRole("button", { name: "toggle" }));
  await user.click(await screen.findByRole("button", { name: "Set up" }));
  expect(await screen.findByText("JBSWY3DPEHPK3PXQ")).toBeVisible();
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(2);
});

test("after a reload a pending setup is said, not replaced, until Start over", async () => {
  const fake = notEnrolled();
  await startedElsewhere(fake);
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  expect(await screen.findByText(/A setup is already in progress for your account/)).toBeVisible();
  expect(screen.getByText(/that entry keeps working until you start over/)).toBeVisible();
  // This browser does not hold that secret, so there is nothing to continue here.
  expect(screen.queryByRole("button", { name: "Continue setup" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Set up" })).toBeNull();
  expect(screen.queryByText(/JBSWY3DPEHPK3PX/)).toBeNull();
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);

  await user.click(screen.getByRole("button", { name: "Start over" }));

  // Cancelled first, then one new start: the new key, not the first one.
  expect(await screen.findByText("JBSWY3DPEHPK3PXQ")).toBeVisible();
  expect(fake.requestsTo("/v1/me/two-factor/enrollment", "DELETE")).toHaveLength(1);
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(2);

  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Confirm and continue" }));
  expect(await screen.findByText("Two-factor verification is on for your account from now on.")).toBeVisible();
  expect(fake.me.two_factor_enrolled).toBe(true);
});

/** A setup this very tab started, then a reload: the tab's storage outlives the page, its memory does not. */
async function startedHereThenReloaded(fake: FakeApi): Promise<void> {
  const before = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null, locks: null });
  await before.resume();
  const client = createApiClient(fake.baseUrl, before);
  await before.startEnrolment(fake.me.user_id, async () => {
    const { data } = await client.POST("/v1/me/two-factor");
    return data!;
  });
  before.dispose();
}

test("after a reload in the same tab, the code from the existing app entry finishes the setup (oaf-ui#223)", async () => {
  sessionStorage.clear();
  const fake = notEnrolled();
  await startedHereThenReloaded(fake);
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  expect(await screen.findByText(/A setup is already in progress for your account/)).toBeVisible();
  // No new secret: the key is not shown again and nothing new is started.
  expect(screen.queryByText(/JBSWY3DPEHPK3PX/)).toBeNull();
  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Finish setup" }));

  expect(await screen.findByText("Two-factor verification is on for your account from now on.")).toBeVisible();
  expect(fake.me.two_factor_enrolled).toBe(true);
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);
  expect(fake.requestsTo("/v1/me/two-factor/enrollment", "DELETE")).toHaveLength(0);
  sessionStorage.clear();
});

test("after a reload, a wrong code is refused and Start over is still there", async () => {
  sessionStorage.clear();
  const fake = notEnrolled();
  await startedHereThenReloaded(fake);
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("Code from the app"), "000000");
  await user.click(screen.getByRole("button", { name: "Finish setup" }));

  expect(await screen.findByRole("alert")).toBeVisible();
  expect(fake.me.two_factor_enrolled).toBe(false);
  expect(screen.getByRole("button", { name: "Start over" })).toBeVisible();
  sessionStorage.clear();
});

test("a refused Start over says why and starts nothing", async () => {
  const fake = notEnrolled();
  await startedElsewhere(fake);
  fake.failNext("DELETE", "/v1/me/two-factor/enrollment", 409, "auth.two_factor_already_enrolled");
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Start over" }));

  expect(await screen.findByRole("alert")).toBeVisible();
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);
  expect(screen.queryByLabelText("Code from the app")).toBeNull();
});

test("Set up moves focus to the step, past nothing, and says it is loading politely", async () => {
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Set up" }));

  // The button is gone: focus goes to the heading of what replaced it, not to the page.
  const heading = await screen.findByRole("heading", { name: "Add two-factor verification" });
  await waitFor(() => expect(heading).toHaveFocus());
  await screen.findByText("JBSWY3DPEHPK3PXP");
  // The code field does not take focus over the QR code and the key, which come before it.
  expect(screen.getByLabelText("Code from the app")).not.toHaveFocus();
  expect(heading).toHaveFocus();
  // The loading line lives in a polite live region, drawn before it is needed and emptied after.
  const live = screen.getAllByRole("status");
  expect(live.length).toBeGreaterThan(0);
  expect(live.every((n) => !n.textContent?.includes("Loading"))).toBe(true);
});

test("the account screen does not say the operator's step cannot be skipped", async () => {
  // That sentence is about the installation operator (design 6.1). Here enrolment is a choice, and
  // a screen that told an ordinary member they could not skip it would be stating something false.
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Set up" }));
  await screen.findByText("JBSWY3DPEHPK3PXP");
  expect(screen.queryByText(/cannot be skipped/)).toBeNull();
});

test("a wrong first code is refused and nothing is enrolled", async () => {
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Set up" }));
  await screen.findByText("JBSWY3DPEHPK3PXP");

  await user.type(screen.getByLabelText("Code from the app"), "000000");
  await user.click(screen.getByRole("button", { name: "Confirm and continue" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("That code is not valid.");
  expect(fake.me.two_factor_enrolled).toBe(false);
});

test("somebody enrolled can remove it with a current code", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  expect(await screen.findByText("Two-factor verification is on for your account.")).toBeVisible();
  // Nothing is sent until a code is typed, so the button cannot remove by itself.
  const submit = screen.getByRole("button", { name: "Remove two-factor verification" });
  expect(submit).toBeDisabled();

  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(submit);

  expect(await screen.findByText("Two-factor verification is removed from your account.")).toBeVisible();
  expect(fake.me.two_factor_enrolled).toBe(false);
  expect(fake.requestsTo("/v1/me/two-factor", "DELETE").map((r) => r.body)).toEqual([{ code: FAKE_STEP_UP_CODE }]);
});

test("a wrong code is refused and the enrolment stays", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();
  await screen.findByText("Two-factor verification is on for your account.");

  await user.type(screen.getByLabelText("Code from the app"), "000000");
  await user.click(screen.getByRole("button", { name: "Remove two-factor verification" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("That code is not valid.");
  expect(fake.me.two_factor_enrolled).toBe(true);
  // A code is good for half a minute; a refused one is never the one to send again.
  expect(screen.getByLabelText("Code from the app")).toHaveValue("");
});

test("a workspace that requires it says so instead of offering a removal that is refused", async () => {
  const fake = new FakeApi();
  fake.requireTwoFactor.add(fake.me.membership_id);
  await renderSignedIn(fake, () => <TwoFactor />);

  expect(await screen.findByText(/This workspace asks every member to use two-factor verification/)).toBeVisible();
  // Not a form somebody fills in and is then refused.
  expect(screen.queryByLabelText("Code from the app")).toBeNull();
  await waitFor(() => expect(fake.requestsTo("/v1/tenant/auth-policy", "GET").length).toBeGreaterThan(0));
  expect(fake.requestsTo("/v1/me/two-factor", "DELETE")).toHaveLength(0);
});

test("the operator is told their own enrolment is the installation's, without reading the policy", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  await renderSignedIn(fake, () => <TwoFactor />);

  expect(await screen.findByText(/The operator of this server must always use two-factor verification/)).toBeVisible();
  expect(screen.queryByLabelText("Code from the app")).toBeNull();
  // Not allowed here: the blocked tone's lock beside the reason (feedback states, F-089).
  expect(screen.getByTestId("two-factor-kept").querySelector("svg")).toHaveClass("text-blocked");
});

test("a refusal that arrives anyway is shown as the reason, not as a bare refusal", async () => {
  // The case the read cannot cover: an owner turned the setting on while this screen was open, or
  // the policy is not readable by this role at all.
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();
  await screen.findByText("Two-factor verification is on for your account.");
  fake.requireTwoFactor.add(fake.me.membership_id);

  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Remove two-factor verification" }));

  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/This workspace asks every member to use two-factor verification/);
  // Not the catalogue's one-line version of the code, which names a role and not the workspace.
  expect(alert).not.toHaveTextContent("Your role requires two-factor verification");
  expect(fake.me.two_factor_enrolled).toBe(true);
});

test("a policy read that is refused still leaves the removal reachable", async () => {
  // The document does not say who may read the policy. A screen that read a refusal as "nothing
  // requires it" would be guessing; one that hid the removal would take away a thing the person
  // may well be allowed to do. So the form stands and the server decides.
  const fake = new FakeApi();
  fake.failNext("GET", "/v1/tenant/auth-policy", 403, "auth.forbidden");
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await screen.findByText("Two-factor verification is on for your account.");
  await user.type(await screen.findByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Remove two-factor verification" }));

  expect(await screen.findByText("Two-factor verification is removed from your account.")).toBeVisible();
  expect(fake.me.two_factor_enrolled).toBe(false);
});

test("the Set up button reads in Spanish too", async () => {
  const fake = notEnrolled();
  await renderSignedIn(fake, () => <TwoFactor />);
  await screen.findByText("Two-factor verification is off for your account.");
  try {
    await i18n.changeLanguage("es");
    expect(await screen.findByRole("button", { name: "Configurar" })).toBeVisible();
    expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(0);
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("the setup in progress reads in Spanish too", async () => {
  const fake = notEnrolled();
  await startedElsewhere(fake);
  await renderSignedIn(fake, () => <TwoFactor />);
  await screen.findByText(/A setup is already in progress/);
  try {
    await i18n.changeLanguage("es");
    expect(await screen.findByText(/Ya hay una configuración en curso para tu cuenta/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Volver a empezar" })).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("the screen reads in Spanish too", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <TwoFactor />);
  await screen.findByText("Two-factor verification is on for your account.");
  try {
    await i18n.changeLanguage("es");
    expect(await screen.findByText("Tu cuenta tiene activada la verificación en dos pasos.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Quitar la verificación en dos pasos" })).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("a refusal the workspace did not cause does not blame the workspace", async () => {
  // Owning a workspace that publishes is refused the same way, and its own policy may be off.
  const fake = new FakeApi();
  fake.failNext("DELETE", "/v1/me/two-factor", 409, "auth.two_factor_required_for_role");
  await renderSignedIn(fake, () => <TwoFactor />);
  const user = userEvent.setup();

  await user.type(await screen.findByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Remove two-factor verification" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Your role requires two-factor verification");
  expect(screen.queryByText(/This workspace asks every member/)).toBeNull();
});
