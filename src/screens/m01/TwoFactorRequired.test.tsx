// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A member of a workspace that requires two-factor, who has not enrolled (oaf-api#122, oaf-ui#56):
 * walked through setup instead of shown a refusal, and into the workspace afterwards.
 *
 * Rendered through the whole router, because what is under test is a **gate**: nothing navigates to
 * this screen, and the signal that puts it on arrives from a call the shell already made.
 */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { expect, test } from "vitest";
import { Providers, Routes } from "../../App";
import { FAKE_STEP_UP_CODE, FakeApi } from "../../api/fake";
import { SessionHolder } from "../../api/session";
import { renderScreen } from "../harness";

/** A member who is signed in, not enrolled, in a workspace whose owner requires two-factor. */
function mustEnrol(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "builder", is_operator: false, two_factor_enrolled: false };
  fake.requireTwoFactor.add(fake.me.membership_id);
  return fake;
}

test("the fake refuses the session everything but the profile and the enrolment pair", async () => {
  // Not a claim about a screen: a claim about the fake, which the gate's shape depends on. A fake
  // that let this session read the workspace would make "outside AppShell" look like a preference.
  const fake = mustEnrol();
  const token = fake.mintToken();

  for (const path of ["/v1/tenant", "/v1/me/memberships", "/v1/roles", "/v1/tenant/auth-policy"]) {
    const response = await fake.fetch(new Request(`${fake.baseUrl}${path}`, { headers: { authorization: `Bearer ${token}` } }));
    expect(response.status, path).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code, path).toBe("auth.two_factor_enrolment_required");
  }
  const admitted: [string, string][] = [
    ["GET", "/v1/me"],
    ["POST", "/v1/me/two-factor"],
    ["POST", "/v1/me/two-factor/confirmation"],
  ];
  for (const [method, path] of admitted) {
    const response = await fake.fetch(
      new Request(`${fake.baseUrl}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        ...(method === "POST" ? { body: JSON.stringify({ enrollment_id: "enr_none", code: "000000" }) } : {}),
      }),
    );
    const code = response.ok ? null : ((await response.json()) as { error: { code: string } }).error.code;
    expect(code, `${method} ${path}`).not.toBe("auth.two_factor_enrolment_required");
  }
});

test("a member who must enrol is walked through setup and lands in the workspace", async () => {
  const fake = mustEnrol();
  window.history.replaceState(null, "", "/agents");
  renderScreen(fake, (s) => <Routes session={s} apiBaseUrl={fake.baseUrl} />);
  const user = userEvent.setup();

  expect(await screen.findByRole("heading", { name: "Set up two-factor verification" })).toBeVisible();
  // The shell is not on screen: everything it reads is refused, so a refusal is all it could show.
  expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
  // The one thing the person has to be told that no refusal says.
  expect(screen.getByText(/signed out on your other devices/)).toBeVisible();

  await screen.findByText("JBSWY3DPEHPK3PXP");
  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Confirm and continue" }));

  // The same session, with no new login: the shell reads what it was refused, and now it answers.
  expect(await screen.findByRole("navigation", { name: "Main" })).toBeVisible();
  expect(fake.me.two_factor_enrolled).toBe(true);
  expect(fake.requestsTo("/v1/auth/login/password", "POST")).toHaveLength(0);
}, 15_000);

test("every tab a new member has open shows one secret, its code works, and they all move on", async () => {
  // Signing up, the emailed link and signing in leave several tabs behind, and the tabs share the
  // session: each used to ask for a secret of its own, and only the last one asked for worked.
  const fake = mustEnrol();
  fake.refreshCookie = false;
  window.history.replaceState(null, "", "/agents");
  const name = `oaf-session-test-${Math.random()}`;
  let queue: Promise<unknown> = Promise.resolve();
  const locks = { request: <T,>(_: string, run: () => Promise<T>) => {
    const turn = queue.then(run, run);
    queue = turn.catch(() => undefined);
    return turn;
  } };
  const tab = () => {
    const session = new SessionHolder({ baseUrl: fake.baseUrl, channel: new BroadcastChannel(name), locks, fetch: fake.fetch });
    const { container } = render(
      <StrictMode>
        <Providers session={session}>
          <Routes session={session} apiBaseUrl={fake.baseUrl} />
        </Providers>
      </StrictMode>,
    );
    return { session, view: within(container) };
  };
  const tabs = [tab(), tab(), tab()];
  fake.accounts.set(fake.me.email, { password: "a long enough password", name: "Nina", verified: true });
  for (const each of tabs) await each.view.findByRole("button", { name: "Sign in" });
  await tabs[0].session.signInWithPassword(fake.me.email, "a long enough password");

  const shown = [];
  for (const each of tabs) shown.push((await each.view.findByText(/^JBSWY3DPEHPK3PX/, undefined, { timeout: 8_000 })).textContent);
  expect(new Set(shown).size).toBe(1);
  expect(fake.requestsTo("/v1/me/two-factor", "POST")).toHaveLength(1);

  // Typed the way the app shows it, with a gap in the middle, in the tab they signed in on.
  const user = userEvent.setup();
  const spaced = `${FAKE_STEP_UP_CODE.slice(0, 3)} ${FAKE_STEP_UP_CODE.slice(3)}`;
  await user.type(tabs[0].view.getByLabelText("Code from the app"), spaced);
  await user.click(tabs[0].view.getByRole("button", { name: "Confirm and continue" }));
  for (const each of tabs) expect(await each.view.findByRole("navigation", { name: "Main" }, { timeout: 8_000 })).toBeVisible();
  for (const each of tabs) each.session.dispose();
}, 40_000);

test("the setup screen offers a way out, because nothing else here is reachable", async () => {
  const fake = mustEnrol();
  const { session } = renderScreen(fake, (s) => <Routes session={s} apiBaseUrl={fake.baseUrl} />);
  const user = userEvent.setup();

  await screen.findByRole("heading", { name: "Set up two-factor verification" });
  await user.click(screen.getByRole("button", { name: "Log out instead" }));

  await waitFor(() => expect(session.state).toBe("signed_out"));
  expect(fake.requestsTo("/v1/auth/logout", "POST")).toHaveLength(1);
  expect(await screen.findByRole("button", { name: "Sign in" })).toBeVisible();
});

test("an un-enrolled operator still goes to the wizard, not to a member's screen", async () => {
  // Both refusals read the same. The operator's enrolment is the one the install is waiting on, and
  // only the wizard records that step, so their branch has to be the one that wins.
  const fake = new FakeApi();
  fake.openFirstRun({ through: 1 });
  fake.me = { ...fake.me, is_operator: true, two_factor_enrolled: false };
  fake.setupSteps[1] = "done";
  fake.refreshCookie = true;
  fake.requireTwoFactor.add(fake.me.membership_id);
  window.history.replaceState(null, "", "/agents");
  renderScreen(fake, (s) => <Routes session={s} apiBaseUrl={fake.baseUrl} />);

  expect(await screen.findByRole("heading", { name: "Add two-factor verification" })).toBeVisible();
  expect(window.location.pathname).toBe("/setup");
});

test("a refused switch leaves the person in the workspace they are in, and says where to set it up", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, two_factor_enrolled: false };
  // The workspace being switched into requires it; the one the person is in does not.
  fake.requireTwoFactor.add("mem_2");
  window.history.replaceState(null, "", "/");
  const { session } = renderScreen(fake, (s) => <Routes session={s} apiBaseUrl={fake.baseUrl} />);
  const user = userEvent.setup();

  await screen.findByRole("navigation", { name: "Main" });
  await user.click(screen.getByRole("combobox", { name: "Workspace" }));
  const other = fake.memberships.find((m) => m.membership_id === "mem_2")!;
  await user.click(await screen.findByRole("option", { name: other.workspace_name }));

  const link = await screen.findByRole("link", { name: "Set it up, then switch again" });
  // Still signed in to the first workspace, which asks nothing of them, so nothing replaces it.
  expect(session.enrolmentRequired).toBe(false);
  expect(screen.getByRole("navigation", { name: "Main" })).toBeVisible();
  expect(fake.me.membership_id).toBe("mem_1");

  // The notice takes clicks once the menu has closed and its own area has drawn, a moment later.
  await waitFor(() => user.click(link), { timeout: 5_000 });
  expect(window.location.pathname).toBe("/account/two-factor");
  // The screen loads with its address, so a busy machine gets longer than the default second. It
  // starts nothing on arrival: the secret is there once the person has pressed Set up.
  await user.click(await screen.findByRole("button", { name: "Set up" }, { timeout: 8_000 }));
  await screen.findByText("JBSWY3DPEHPK3PXP", undefined, { timeout: 8_000 });
}, 15_000);

test.each([
  ["signing out", (s: SessionHolder) => s.logout()],
  ["enrolling", (s: SessionHolder) => Promise.resolve(s.enrolled())],
  ["switching workspace", (s: SessionHolder) => s.switchTenant("mem_2")],
])("a refusal that arrives after %s is not kept", async (_after, move) => {
  const fake = mustEnrol();
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let asked = () => {};
  const sent = new Promise<void>((resolve) => (asked = resolve));
  const session = new SessionHolder({
    baseUrl: fake.baseUrl,
    channel: null,
    fetch: async (input, init) => {
      const response = await fake.fetch(input as Request, init);
      if (new URL((input as Request).url).pathname === "/v1/tenant") {
        asked();
        await held;
      }
      return response;
    },
  });
  fake.refreshCookie = true;
  await session.resume();

  const late = session.fetch(new Request(`${fake.baseUrl}/v1/tenant`));
  await sent;
  await move(session);
  release();

  expect((await late).status).toBe(403);
  expect(session.enrolmentRequired).toBe(false);
  session.dispose();
});

test("switching into it while enrolled asks for a code instead, and goes through", async () => {
  const fake = new FakeApi();
  fake.requireTwoFactor.add("mem_2");
  window.history.replaceState(null, "", "/");
  const { session } = renderScreen(fake, (s) => <Routes session={s} apiBaseUrl={fake.baseUrl} />);
  const user = userEvent.setup();

  await screen.findByRole("navigation", { name: "Main" });
  const switched = session.switchTenant("mem_2");

  // The shell's own step-up prompt answers `auth.step_up_required`, whatever its status code.
  await user.type(await screen.findByLabelText("Code"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Confirm" }));
  await switched;

  expect(fake.me.membership_id).toBe("mem_2");
  expect(screen.queryByRole("heading", { name: "Set up two-factor verification" })).toBeNull();
}, 15_000);
