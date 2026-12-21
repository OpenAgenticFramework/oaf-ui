// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The root's routing, where being signed in or out decides which screen a path reaches.
 *
 * The case that matters here is a **credential arriving in a link to somebody who is already
 * signed in** — the email with the verification or reset link, opened in the browser where the
 * person has a session. Sending them to their home page would drop the operation the link was for
 * and leave its one-time token sitting in the address bar.
 */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode, Suspense } from "react";
import { expect, test } from "vitest";
import { PREFETCHED_ROUTES, prefetchRoutes, Providers, Routes, ShellRoutes } from "./App";
import { renderScreen } from "./screens/harness";
import { FakeApi } from "./api/fake";
import { SessionHolder } from "./api/session";

async function signedIn(fake: FakeApi, path: string) {
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  expect(await session.resume()).toBe(true);
  render(
    <StrictMode>
      <Providers session={session}>
        <Suspense fallback={null}>
          <ShellRoutes path={path} />
        </Suspense>
      </Providers>
    </StrictMode>,
  );
  return session;
}

test("a verification link followed while signed in is acted on, not dropped", async () => {
  const fake = new FakeApi();
  fake.issueVerificationToken("vt_signed_in");
  window.history.replaceState(null, "", "/verify-email#token=vt_signed_in");

  await signedIn(fake, "/verify-email");

  expect(await screen.findByText("Your email is confirmed")).toBeVisible();
  expect(fake.requestsTo("/v1/auth/email-verification")).toHaveLength(1);
  expect(window.location.hash).toBe("");
});

test("a reset link followed while signed in reaches the form that uses it", async () => {
  const fake = new FakeApi();
  fake.issueResetToken("rt_signed_in");
  window.history.replaceState(null, "", "/reset-password#token=rt_signed_in");

  await signedIn(fake, "/reset-password");

  expect(await screen.findByLabelText("New password")).toBeVisible();
  expect(window.location.hash).toBe("");
});

test("a sign-up link followed while signed in goes home and still takes the token out of the URL", async () => {
  const fake = new FakeApi();
  fake.issueInvitation("inv_signed_in");
  window.history.replaceState(null, "", "/sign-up#invitation_token=inv_signed_in");

  await signedIn(fake, "/sign-up");

  // Signing up as somebody else from inside a session is not offered; leaving the invitation in
  // the address bar is not the price of that.
  expect(screen.queryByRole("button", { name: "Create account" })).toBeNull();
  await waitFor(() => expect(window.location.hash).toBe(""));
  expect(fake.requestsTo("/v1/auth/sign-up")).toHaveLength(0);
});

test("an invite link opened signed out reaches the sign-up form with the invite", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueInvitation("tok_route");
  window.history.replaceState(null, "", "/auth/invitation#token=tok_route");

  renderScreen(fake, (session) => <Routes session={session} apiBaseUrl={fake.baseUrl} />);

  expect(await screen.findByRole("heading", { name: "Accept your invitation" })).toBeVisible();
  await waitFor(() => expect(window.location.hash).toBe(""));
});

test("the verification link as oaf-api mails it confirms the address", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueVerificationToken("vt_mailed");
  window.history.replaceState(null, "", "/auth/verify-email#token=vt_mailed");

  renderScreen(fake, (session) => <Routes session={session} apiBaseUrl={fake.baseUrl} />);

  expect(await screen.findByText("Your email is confirmed")).toBeVisible();
  expect(fake.requestsTo("/v1/auth/email-verification")).toHaveLength(1);
  await waitFor(() => expect(window.location.hash).toBe(""));
});

test("the reset link as oaf-api mails it reaches the new-password form", async () => {
  const fake = new FakeApi({ signedIn: false });
  fake.issueResetToken("rt_mailed");
  window.history.replaceState(null, "", "/auth/reset-password#token=rt_mailed");

  renderScreen(fake, (session) => <Routes session={session} apiBaseUrl={fake.baseUrl} />);

  expect(await screen.findByLabelText("New password")).toBeVisible();
  await waitFor(() => expect(window.location.hash).toBe(""));
});

test("an invite link opened signed in offers the workspace, and joins it when asked", async () => {
  const fake = new FakeApi();
  fake.invitationRows.push({ invitation_id: "inv_r", email: fake.me.email, role: "viewer", team_ids: [], state: "pending", expires_at: "2026-12-15T09:00:00.000Z", token: "tok_r" });
  window.history.replaceState(null, "", "/auth/invitation#token=tok_r");

  await signedIn(fake, "/auth/invitation");

  await userEvent.click(await screen.findByRole("button", { name: "Join workspace" }));
  expect(await screen.findByText("You joined Invited workspace.")).toBeVisible();
  expect(fake.invitationRows[0].state).toBe("accepted");
});

test("an area still to come is headed by its own name above its empty state", async () => {
  // Buyers is still to come.
  const fake = new FakeApi({ publisher: true });
  await signedIn(fake, "/buyers");

  expect(await screen.findByRole("heading", { level: 1, name: "Buyers" })).toBeVisible();
  expect(screen.getByRole("heading", { level: 2, name: "No buyers yet" })).toBeVisible();
});

test("home is headed Home, once, above what its empty state teaches", async () => {
  const fake = new FakeApi();
  await signedIn(fake, "/");

  expect(await screen.findByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  expect(screen.getAllByRole("heading", { name: "Home" })).toHaveLength(1);
});

test("an address that leads nowhere says so, with the address and two ways out (approved 7b)", async () => {
  const fake = new FakeApi();
  await signedIn(fake, "/agnets/research");

  const page = await screen.findByTestId("not-found");
  expect(screen.getByRole("heading", { level: 1, name: "We can't find this page" })).toBeVisible();
  expect(page).toHaveTextContent("/agnets/research");
  expect(page).toHaveTextContent("Page not found");
  expect(screen.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("button", { name: "Back" })).toBeVisible();
  // Not Home in silence any more.
  expect(screen.queryByRole("heading", { level: 1, name: "Home" })).toBeNull();
});

test("a deeper address under an entry, and the operator console for a non-operator, are not found either", async () => {
  const fake = new FakeApi();
  await signedIn(fake, "/operator/health");
  expect(await screen.findByRole("heading", { level: 1, name: "We can't find this page" })).toBeVisible();
});

test("a placeholder entry's address with more after it is not found", async () => {
  const fake = new FakeApi({ publisher: true });
  await signedIn(fake, "/buyers/extra");
  expect(await screen.findByRole("heading", { level: 1, name: "We can't find this page" })).toBeVisible();
});

test("the account path reaches the account screen", async () => {
  const fake = new FakeApi();
  await signedIn(fake, "/account");

  expect(await screen.findByLabelText("Your name")).toHaveValue("Ana Pérez");
});

test("an invitation in the query string is scrubbed too, not only one in the fragment", async () => {
  const fake = new FakeApi();
  fake.issueInvitation("inv_query");
  window.history.replaceState(null, "", "/sign-up?invitation_token=inv_query");

  await signedIn(fake, "/sign-up");

  // The first version of this scrub looked at the fragment alone, so the query form survived in
  // the address bar — and `useLinkToken` accepts either, so either can arrive.
  await waitFor(() => expect(window.location.search).toBe(""));
  expect(window.location.hash).toBe("");
});

test("every prefetched route chunk is asked for, and a failed fetch is left alone", async () => {
  const calls: string[] = [];
  const loader = (name: string, ok = true) => () => {
    calls.push(name);
    return ok ? Promise.resolve({}) : Promise.reject(new Error("offline"));
  };
  prefetchRoutes([loader("workflows"), loader("builder", false)]);
  expect(calls).toEqual(["workflows", "builder"]);
  // The four routes that blanked on first visit (OpenAgenticFramework#654).
  expect(PREFETCHED_ROUTES).toHaveLength(4);
});
