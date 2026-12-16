// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Where a sign-in lands (oaf-ui#143, A13): the page the person asked for, not always the home.
 *
 * Signed out, every address that is not one of the signed-out screens draws the sign-in form **in
 * place**, so the address bar still holds the page that was asked for (`/agents`, an agent, a run).
 * A sign-in made there stays there: the root draws the shell over the same address once the holder
 * is signed in. Only a sign-in made on a signed-out screen goes home, because the form it came from
 * is not a destination.
 *
 * A provider sign-in leaves this origin and comes back to `/auth/callback`, so the address is kept
 * for that one trip in `sessionStorage` (this tab only, removed once the callback is answered). It is
 * a path on this origin and nothing else: anything that is not one is ignored.
 */
import { navigate } from "../../shell/router";

/** The addresses whose screen is a signed-out one (and the emailed aliases and the callback). */
const SIGNED_OUT_SCREENS = new Set([
  "/sign-in",
  "/sign-up",
  "/verify-email",
  "/reset-password",
  "/auth/verify-email",
  "/auth/reset-password",
  "/auth/invitation",
  "/auth/callback",
]);

export const RETURN_KEY = "oaf.return_to";

/** A path on this origin that is worth coming back to, or `null`. */
function destination(path: string | null): string | null {
  if (!path || !path.startsWith("/") || path.startsWith("//")) return null;
  const pathname = path.split(/[?#]/, 1)[0];
  return SIGNED_OUT_SCREENS.has(pathname) ? null : path;
}

/** After a password sign-in: stay on the page asked for, or go home from a signed-out screen. */
export function leaveSignIn(): void {
  if (!destination(window.location.pathname)) navigate("/");
}

/** Before leaving for a provider: keep the page asked for, for `returnPath` on the way back. */
export function rememberReturnPath(storage: Storage = sessionStorage): void {
  const here = destination(`${window.location.pathname}${window.location.search}`);
  if (here) storage.setItem(RETURN_KEY, here);
  else storage.removeItem(RETURN_KEY);
}

/**
 * On the way back from a provider: the page kept by `rememberReturnPath`, or the home. Only read:
 * a render may run twice (StrictMode), so the entry is removed by `forgetReturnPath`, from an effect.
 */
export function returnPath(storage: Storage = sessionStorage): string {
  return destination(storage.getItem(RETURN_KEY)) ?? "/";
}

/** The trip is over: the kept page is not reused by a later callback. */
export function forgetReturnPath(storage: Storage = sessionStorage): void {
  storage.removeItem(RETURN_KEY);
}
