// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What the last sign-up on this page was told (oaf-ui#143, A5), for the sign-in that follows it.
 *
 * **Whether this server sends email is not something a signed-out page can ask**:
 * `getSignInOptions` names the methods and the sign-up mode only, and the sign-in refusal
 * `auth.email_not_verified` carries no detail. The one answer that says it is `signUp`'s
 * `verification`. So it is kept here, in memory only (never storage: it holds an address), and the
 * sign-in screen picks its words from it: on a server that sends no email, "we sent you a link" is a
 * sentence nobody can act on.
 */

export interface SignUpOutcome {
  email: string;
  verification: "sent" | "not_configured";
  /** The account came with an invitation, so on a server with no email there is an invite code. */
  invited: boolean;
}

let last: SignUpOutcome | null = null;

export function rememberSignUp(outcome: SignUpOutcome): void {
  last = outcome;
}

export function lastSignUp(): SignUpOutcome | null {
  return last;
}

/** For tests: the page is new again. */
export function forgetSignUp(): void {
  last = null;
}
