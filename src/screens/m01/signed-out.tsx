// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the four signed-out screens share: the frame they sit in and reading a one-time credential
 * out of the link. `asErrorBody` is re-exported from here because every screen reaches for it.
 */
import { useEffect, useState, type ReactNode } from "react";
import { usePageTitle } from "../../ds/patterns/Page";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";

/** Where it lives now; the four screens here import it from this module. */
export { asErrorBody } from "../../api/errors";

/** The card every signed-out screen is drawn in: one column, centred, with the product name above. */
export function SignedOutFrame(props: { title: string; children: ReactNode }) {
  const t = useT();
  usePageTitle(props.title);
  return (
    <main className="oaf-plate mx-auto grid w-full max-w-md gap-4 p-6 md:p-8">
      <p className="text-sm font-medium text-fg-muted">{t("app.title")}</p>
      <h1 className="text-2xl font-semibold text-fg">{props.title}</h1>
      {props.children}
    </main>
  );
}

export function SignInLink({ labelKey = "auth.sign_in.submit" }: { labelKey?: string }) {
  const t = useT();
  return (
    <Link href="/sign-in" className="w-fit text-sm text-accent underline underline-offset-4">
      {t(labelKey)}
    </Link>
  );
}

/**
 * A one-time credential from the link that opened this screen, read **once** and removed from the
 * address bar at once (the repository's rule 2).
 *
 * The **fragment** is where such a credential belongs and where this looks first: a fragment is not
 * sent to the server, does not reach `document.referrer` and is not written to most access logs.
 *
 * The query string is read only as a fallback, because the link is composed by the service rather
 * than by this repository and oaf-api#128 — which builds these emails — has not landed: a link
 * arriving as `?token=` would otherwise look to the person like a broken page.
 *
 * **What scrubbing a query credential cannot do**, since this used to claim more than it can: by
 * the time any of this runs, `?token=…` has already been sent to the server in the request for the
 * document itself, and is in whatever logged it. `replaceState` cannot reach back for that. It
 * removes the value from the address bar, the session history and anything the page later links or
 * shares — which is worth doing and is not the same as the value never having left the browser.
 * **The fragment is therefore the shape these links have to be issued in**, and that belongs to
 * oaf-api#128; the fallback is a kindness to a person holding the other shape, not a guarantee.
 */
export function useLinkToken(name: string): string | null {
  // Read on the first render, so a screen never draws the wrong half of itself first and then
  // corrects it. Clearing the address bar is the side effect and belongs in the effect; it is
  // idempotent, which is what makes a second pass in StrictMode harmless.
  const [token] = useState(() => {
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, "")).get(name);
    return fragment ?? new URLSearchParams(window.location.search).get(name);
  });
  useEffect(() => {
    if (token !== null) window.history.replaceState(null, "", window.location.pathname);
  }, [token]);
  return token;
}
