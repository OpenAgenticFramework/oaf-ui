// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Approval links** (M13 section 3 *Chat and email approvals*, ruling R16; phase 4 Task 7d).
 *
 * A chat or email approval opens `/approve/<pending action id>#<credential>`. The credential is an
 * M01 `approval_link` (`oafa_…`): it answers that one pending action, as its one recipient, until the
 * action is answered or the link expires (oaf-api#495). It rides in the **fragment** because a
 * fragment is never sent to a server, never reaches a `Referer` or `document.referrer`, and is not in
 * an access log. The action id sits in the path because it is not a secret: it names nothing without
 * a credential that admits it.
 *
 * `takeApprovalLink` reads the fragment **before anything else draws** and takes it out of the
 * address bar and the session history at once (`history.replaceState`, repository rule 2), holding
 * the value in this module's memory only — never `localStorage`, `sessionStorage` or a URL. A reload
 * therefore finds no credential, and the page says to open the link again from the message.
 *
 * `createLinkClient` is the generated client over the session holder's transport with the link as
 * the bearer instead of the session's token (`SessionHolder.withCredential`).
 */
import createClient from "openapi-fetch";
import type { ApiClient } from "./client";
import type { paths } from "./paths";
import type { HistoryLike, LocationLike, SessionHolder } from "./session";

/** The page's path, without the action id. */
export const APPROVAL_PATH = "/approve";

/** The approval-link bearer format (README C73): `oafa_ten_<32 hex>_<64 hex>`. */
const CREDENTIAL = /^oafa_ten_[0-9a-f]{32}_[0-9a-f]{64}$/;

let held: { path: string; credential: string | null } | null = null;

/**
 * The approval link in the address, taken out of it now. Idempotent: a second call for the same
 * path (StrictMode renders twice) answers what the first one took. A fragment that is not an
 * approval link is cleared too and answers `null`, so it is never sent anywhere as a bearer.
 */
export function takeApprovalLink(
  location: LocationLike & { pathname: string } = window.location,
  history: HistoryLike = window.history,
): string | null {
  const raw = location.hash.replace(/^#/, "");
  if (raw !== "") {
    history.replaceState(null, "", `${location.pathname}${location.search}`);
    held = { path: location.pathname, credential: CREDENTIAL.test(raw) ? raw : null };
  }
  return held !== null && held.path === location.pathname ? held.credential : null;
}

/** Forgets the held link (a test's reset; the page itself never needs to). */
export function forgetApprovalLink(): void {
  held = null;
}

export function createLinkClient(session: SessionHolder, credential: string): ApiClient {
  return createClient<paths>({ baseUrl: session.baseUrl.replace(/\/+$/, ""), fetch: session.withCredential(credential) });
}
