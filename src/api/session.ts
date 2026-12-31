// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The session holder (ADR 0009, M16 section 1). The access token lives in this object's memory and
 * nowhere else. Refresh is serialised across tabs with the Web Lock `oaf-refresh`, and a new token is
 * shared with the other tabs over the `BroadcastChannel` `oaf-session`. The login verifier is the only
 * thing kept in `sessionStorage`, and only until the attempt ends.
 */
import createClient from "openapi-fetch";
import { asErrorBody, errorCodeOf, isApiErrorBody, NetworkUnreachableError, type ApiErrorBody } from "./errors";
import type { paths } from "./paths";
import { sha256Hex } from "./sha256";

export const VERIFIER_KEY = "oaf.login_verifier";
/**
 * Whether this browser last held a session (oaf-ui#143, A15): `"1"` once a token is adopted, `"0"`
 * once the session ends or a refresh is refused. Not a credential and nothing a credential can be
 * made from: the refresh cookie is HttpOnly, so this is the only hint a script can read that there
 * is one to resume. Kept in `localStorage` so every tab of this browser shares it.
 */
export const SESSION_HINT_KEY = "oaf.session_hint";
export const REFRESH_LOCK = "oaf-refresh";
export const SESSION_CHANNEL = "oaf-session";
export const ENROLMENT_LOCK = "oaf-enrolment";
/**
 * Which pending two-factor setup this tab started, and whose (oaf-ui#223). Only the id, never the
 * secret: without the code from the authenticator app it confirms nothing. Kept in `sessionStorage`
 * so a reload can still finish the setup with the app entry the person already made, instead of only
 * offering to start over. Forgotten when the setup is confirmed, cancelled, or the session ends.
 */
export const ENROLMENT_ID_KEY = "oaf.enrolment_id";
/** How long a tab waits for another to answer with the enrolment it already started. */
const ENROLMENT_ASK_MS = 150;
/** How long a started enrolment is handed out again, after which the next start makes a new one. */
const ENROLMENT_KEPT_MS = 10 * 60_000;

export type SessionState = "signed_out" | "signing_in" | "signed_in" | "refreshing" | "step_up" | "switching";

export interface SessionEvent {
  /**
   * `enrolled`: another tab confirmed the two-factor enrolment. `enrolment_replaced`: another tab
   * started a new one, so the secret on screen here is dead and `pendingEnrolment` has the live one.
   */
  type: "state" | "switched" | "token" | "enrolment" | "enrolled" | "enrolment_replaced" | "forbidden";
  state: SessionState;
  /** With `enrolled`: this tab was refused everything for want of it. */
  wasRequired?: boolean;
  /** A UI error code to tell the person about (`ui.session_expired`). */
  notice?: "ui.session_expired";
}

export interface LockManagerLike {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

export interface ChannelLike {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  removeEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  close(): void;
}

/** What `startTwoFactorEnrollment` answered: the secret, shown once by the server. */
export interface PendingEnrolment {
  enrollment_id: string;
  otpauth_uri: string;
}

type ChannelMessage =
  | { type: "token"; token: string }
  | { type: "signed_out" }
  | { type: "enrolment_wanted"; user: string }
  | { type: "enrolment_held"; user: string; enrolment: PendingEnrolment; at: number }
  | { type: "enrolment_started"; user: string; enrolment: PendingEnrolment; at: number }
  | { type: "enrolment_dropped"; user: string }
  | { type: "enrolled" };

export interface SessionOptions {
  baseUrl: string;
  fetch?: typeof fetch;
  /** Defaults to `navigator.locks`; without one, the server's 10 s reuse grace covers concurrent refreshes. */
  locks?: LockManagerLike | null;
  /** Defaults to `new BroadcastChannel("oaf-session")`; `null` keeps the tab to itself. */
  channel?: ChannelLike | null;
  storage?: Storage;
  /** Where the session hint is kept (`SESSION_HINT_KEY`); defaults to `localStorage`. */
  hintStorage?: Storage | null;
  /** How long a step-up code check may take before the step-up ends unanswered (`STEP_UP_TIMEOUT_MS`). */
  stepUpTimeoutMs?: number;
}

/**
 * A code check that takes longer than this ends the step-up (oaf-ui#265 review): the prompt cannot be dismissed
 * while a code is checked, so a stalled answer must not hold it open. The call that asked for the code fails
 * with `ui.network_unreachable`, and the person can try again.
 */
export const STEP_UP_TIMEOUT_MS = 20_000;

export interface LocationLike {
  hash: string;
  search: string;
}

export interface HistoryLike {
  replaceState(data: unknown, unused: string, url?: string | URL | null): void;
}

/** Asks the person for a second-factor code; `retry` is true after a wrong one. `null` means cancelled. */
export type StepUpPrompter = (opts: { retry: boolean }) => Promise<string | null>;

/**
 * What the handoff code in the URL fragment did (`completeLoginFromFragment`).
 *
 * `"second_factor"` leaves the attempt in `pendingSecondFactor` for the challenge screen to answer;
 * `"no_code"` is a landing with nothing to spend — the provider refused, or somebody typed the
 * address.
 */
export interface FragmentLogin {
  outcome: "signed_in" | "second_factor" | "failed" | "no_code";
  /** Why it failed, for the screen to show by `message_key` (repository rule 10). Only on `"failed"`. */
  error?: ApiErrorBody;
}

/**
 * The attempt's verifier is not in this browser, so the code cannot be spent at all: a link
 * forwarded to somebody else, a different browser, or a `sessionStorage` cleared in between.
 *
 * Reported as the service's own `auth.verifier_mismatch` rather than a new `ui.*` code, because that
 * is exactly the condition and its sentence is already in both catalogues — the `ui.*` list is M16
 * section 5's and is not a feature's to extend. No `request_id`, because nothing was sent.
 */
function verifierMissing(): ApiErrorBody {
  const code = "auth.verifier_mismatch";
  return { error: { code, message: code, message_key: `errors.${code}`, details: {}, request_id: "" } };
}

const STEP_UP_REQUIRED = "auth.step_up_required";
/**
 * M01's refusal to a session that must enrol in two-factor before it may do anything else: the
 * first admin mid-setup, and — since oaf-api#122 — a member of a workspace whose owner requires it.
 */
const FORBIDDEN = "auth.forbidden";
export const ENROLMENT_REQUIRED = "auth.two_factor_enrolment_required";
const SESSION_AUTH_CALLS = new Set(["switch", "logout", "logout-all"]);
const UNAUTHENTICATED = "auth.unauthenticated";

function b64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}


function defaultLocks(): LockManagerLike | null {
  const locks = typeof navigator !== "undefined" ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!locks) return null;
  return { request: <T,>(name: string, cb: () => Promise<T>) => locks.request(name, cb) as Promise<T> };
}

function defaultChannel(): ChannelLike | null {
  return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(SESSION_CHANNEL);
}

/** A refresh answer that says the server could not answer now, not that the session is over. */
function transientRefusal(status: number): boolean {
  return status >= 500 || status === 408 || status === 429;
}

export class SessionHolder {
  readonly baseUrl: string;
  #token: string | null = null;
  #state: SessionState = "signed_out";
  #listeners = new Set<(e: SessionEvent) => void>();
  #refreshing: Promise<boolean> | null = null;
  #loginAttempt = 0;
  /** The `attempt_id` of a login the service stopped for a second factor; see `pendingSecondFactor`. */
  #attempt: string | null = null;
  #stepUp: Promise<boolean> | null = null;
  /** How many step-ups have succeeded: a refusal for a call sent before the latest one is already answered. */
  #stepUps = 0;
  #enrolmentRequired = false;
  /**
   * Moves on when an enrolment refusal stops being about this session: at a sign-out, a switch and an
   * enrolment. A refusal still on its way from before then says nothing about now, and is not kept.
   */
  #standing = 0;
  /** The enrolment this browser has on screen, and whose it is; see `startEnrolment`. */
  #enrolment: { user: string; value: PendingEnrolment; at: number } | null = null;
  /** Lets `#enrolment` go when it reaches `ENROLMENT_KEPT_MS`, whether or not anybody asks for it. */
  #enrolmentExpiry: ReturnType<typeof setTimeout> | null = null;
  #prompter: StepUpPrompter | null = null;
  readonly #stepUpTimeoutMs: number;
  readonly #fetch: typeof fetch;
  readonly #locks: LockManagerLike | null;
  readonly #channel: ChannelLike | null;
  readonly #storage: Storage;
  readonly #hints: Storage | null;
  readonly #authPrefix: string;
  /** Client for refresh, step-up and login: no refresh or step-up retry, since they are the recovery. */
  readonly #auth;
  /** Client for switch and logout, which act with the session's bearer: retried like any call. */
  readonly #session;

  constructor(opts: SessionOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.#fetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.#locks = opts.locks === undefined ? defaultLocks() : opts.locks;
    this.#channel = opts.channel === undefined ? defaultChannel() : opts.channel;
    this.#storage = opts.storage ?? sessionStorage;
    this.#hints = opts.hintStorage === undefined ? (typeof localStorage === "undefined" ? null : localStorage) : opts.hintStorage;
    this.#stepUpTimeoutMs = opts.stepUpTimeoutMs ?? STEP_UP_TIMEOUT_MS;
    this.#authPrefix = `${new URL(this.baseUrl).pathname.replace(/\/+$/, "")}/v1/auth/`;
    this.#channel?.addEventListener("message", this.#onMessage);
    this.#auth = createClient<paths>({ baseUrl: this.baseUrl, fetch: (req: Request) => this.#send(req) });
    this.#session = createClient<paths>({ baseUrl: this.baseUrl, fetch: this.fetch });
  }

  get token(): string | null {
    return this.#token;
  }

  get state(): SessionState {
    return this.#state;
  }

  /**
   * Whether this session has been answered `auth.two_factor_enrolment_required`.
   *
   * **It is read from a refusal and not from the profile**, because nothing the session may read
   * says it. A member in this state is refused everything but their profile, the two enrolment
   * calls, refresh and logout — so the workspace setting that put them here is one of the things
   * they cannot read, and the only honest signal is the refusal itself.
   *
   * **A refused workspace switch does not set it.** That refusal is about the workspace being
   * switched to: the session is still in the one it was in, which goes on working.
   *
   * It is never unset by a later answer: a call that succeeds does not mean enrolment is no longer
   * wanted (reading the profile always succeeds). `enrolled()` is what clears it, once a code has
   * actually been confirmed, and a sign-out or a completed switch clears it with everything else.
   */
  get enrolmentRequired(): boolean {
    return this.#enrolmentRequired;
  }

  /** Two-factor has been enrolled on this session: whatever was refused for want of it may be retried. */
  enrolled(): void {
    this.#standing += 1;
    if (!this.#enrolmentRequired) return;
    this.#enrolmentRequired = false;
    this.#emit({ type: "enrolment" });
  }

  /**
   * One enrolment for every tab of this browser: `start` runs only when none of them has one.
   *
   * The server keeps one pending secret per person and a second start replaces it. The tabs share a
   * session, so a person who signs up in one, opens the emailed link in another and signs in had the
   * setup screen in all of them at once, each with its own secret, and only the last one worked:
   * the QR code in front of them was refused whatever they typed. So a tab asks the others first,
   * under a lock so that two asking together do not both start one. The secret travels as the access
   * token already does, to this origin's own tabs, and is never stored.
   */
  startEnrolment(user: string, start: () => Promise<PendingEnrolment>): Promise<PendingEnrolment> {
    const run = async () => {
      const kept = this.#keptEnrolment(user) ?? (await this.#askForEnrolment(user));
      if (kept) return kept;
      const standing = this.#standing;
      const value = await start();
      // Signed out or enrolled while it was on its way: it is nobody's to hand out.
      if (standing === this.#standing) {
        const at = Date.now();
        this.#holdEnrolment({ user, value, at });
        // Told to all, not only to whoever asks: a tab too busy to answer in time still shows the
        // secret this one just replaced.
        this.#channel?.postMessage({ type: "enrolment_started", user, enrolment: value, at } satisfies ChannelMessage);
      }
      return value;
    };
    return this.#locks ? this.#locks.request(ENROLMENT_LOCK, run) : run();
  }

  /** The secret this browser has on screen for `user`, or `null`. */
  pendingEnrolment(user: string): PendingEnrolment | null {
    return this.#keptEnrolment(user);
  }

  /**
   * The id of the setup this tab started for `user`, even after a reload or once the secret was let
   * go: enough to finish it with a code from the app, never enough to show the secret again.
   */
  pendingEnrolmentId(user: string): string | null {
    const held = this.#keptEnrolment(user);
    if (held) return held.enrollment_id;
    try {
      const kept = JSON.parse(this.#storage.getItem(ENROLMENT_ID_KEY) ?? "null") as { user?: unknown; id?: unknown } | null;
      return kept && kept.user === user && typeof kept.id === "string" ? kept.id : null;
    } catch {
      return null;
    }
  }

  /**
   * The pending enrolment was cancelled (`cancelTwoFactorEnrollment`), to start over: the secret is
   * dead, here and in the other tabs, so the next start asks the server for a new one instead of
   * being answered with it.
   */
  enrolmentDropped(user: string): void {
    if (this.#enrolment?.user === user) this.#releaseEnrolment();
    this.#forgetEnrolmentId(user);
    this.#channel?.postMessage({ type: "enrolment_dropped", user } satisfies ChannelMessage);
  }

  /** The code was confirmed: the secret is spent, here and in the other tabs. */
  enrolmentConfirmed(): void {
    this.#releaseEnrolment();
    this.#forgetEnrolmentId();
    this.#channel?.postMessage({ type: "enrolled" } satisfies ChannelMessage);
  }

  /**
   * The secret held for `user`, while it is younger than `ENROLMENT_KEPT_MS`. Past that it is let go
   * rather than only withheld, so the limit is how long the secret lives in this tab's memory and
   * not just how long it is handed out. Its age is the start's, carried from tab to tab, so passing
   * it on does not make it young again.
   */
  #keptEnrolment(user: string): PendingEnrolment | null {
    const held = this.#enrolment;
    if (held && Date.now() - held.at >= ENROLMENT_KEPT_MS) {
      this.#releaseEnrolment();
      return null;
    }
    return held && held.user === user ? held.value : null;
  }

  /**
   * Keeps `held` and sets it to be let go at `ENROLMENT_KEPT_MS` from its start. The check in
   * `#keptEnrolment` only runs when somebody asks; without the timer an idle tab would keep the
   * secret in memory for as long as it stays open.
   */
  #holdEnrolment(held: { user: string; value: PendingEnrolment; at: number }): void {
    this.#releaseEnrolment();
    this.#enrolment = held;
    try {
      this.#storage.setItem(ENROLMENT_ID_KEY, JSON.stringify({ user: held.user, id: held.value.enrollment_id }));
    } catch {
      // Storage full or refused: a reload then offers Start over, as before.
    }
    this.#enrolmentExpiry = setTimeout(() => this.#releaseEnrolment(), Math.max(0, held.at + ENROLMENT_KEPT_MS - Date.now()));
  }

  /** Forgets the kept setup id; with `user`, only when it is that person's. */
  #forgetEnrolmentId(user?: string): void {
    try {
      if (user !== undefined) {
        const kept = JSON.parse(this.#storage.getItem(ENROLMENT_ID_KEY) ?? "null") as { user?: unknown } | null;
        if (kept?.user !== user) return;
      }
      this.#storage.removeItem(ENROLMENT_ID_KEY);
    } catch {
      // Nothing kept to forget.
    }
  }

  #releaseEnrolment(): void {
    this.#enrolment = null;
    if (this.#enrolmentExpiry !== null) clearTimeout(this.#enrolmentExpiry);
    this.#enrolmentExpiry = null;
  }

  async #askForEnrolment(user: string): Promise<PendingEnrolment | null> {
    if (!this.#channel) return null;
    this.#channel.postMessage({ type: "enrolment_wanted", user } satisfies ChannelMessage);
    const until = Date.now() + ENROLMENT_ASK_MS;
    while (Date.now() < until) {
      await new Promise((done) => setTimeout(done, 10));
      const answered = this.#keptEnrolment(user);
      if (answered) return answered;
    }
    return null;
  }

  /**
   * The `attempt_id` of a login waiting on a second-factor code, or `null`.
   *
   * It lives here rather than being handed to whichever screen started the login, because **the
   * attempt belongs to the holder**: a password login and a provider login end in the same
   * challenge, answered by the same `completeSecondFactor`, and a remount of that screen must not
   * lose the attempt standing behind it.
   */
  get pendingSecondFactor(): string | null {
    return this.#attempt;
  }

  subscribe(listener: (e: SessionEvent) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Who answers `auth.step_up_required`: shows the code prompt, resolves with the code or `null` on cancel. */
  setStepUpPrompter(prompter: StepUpPrompter | null): void {
    this.#prompter = prompter;
  }

  dispose(): void {
    this.#releaseEnrolment();
    this.#channel?.removeEventListener("message", this.#onMessage);
    this.#channel?.close();
    this.#listeners.clear();
  }

  // ---- transport ---------------------------------------------------------------------------------

  #isAuthPath(url: string): boolean {
    return new URL(url).pathname.startsWith(this.#authPrefix);
  }

  /**
   * Ordinary calls and the auth calls that act with the session's bearer (switch, logout) are retried
   * after a refresh or a step-up. Refresh, step-up and login are not: they are the recovery itself.
   */
  #retryable(url: string): boolean {
    const path = new URL(url).pathname;
    if (!path.startsWith(this.#authPrefix)) return true;
    return SESSION_AUTH_CALLS.has(path.slice(this.#authPrefix.length));
  }

  /**
   * Adds the bearer from memory and, on `/v1/auth/*`, `X-OAF-Auth: 1` and the refresh cookie.
   *
   * **A refresh carries no bearer** (oaf-api#610). It is authenticated by the cookie alone, and
   * the bearer it would carry is the one that just expired: an expired bearer on the refresh is what
   * the live sign-outs fifteen minutes after sign-in had in common.
   */
  #decorate(request: Request, token: string | null): Request {
    const headers = new Headers(request.headers);
    const auth = this.#isAuthPath(request.url);
    if (token && new URL(request.url).pathname !== `${this.#authPrefix}refresh`) headers.set("Authorization", `Bearer ${token}`);
    if (auth) headers.set("X-OAF-Auth", "1");
    return new Request(request, { headers, credentials: auth ? "include" : "omit" });
  }

  async #send(request: Request, token = this.#token): Promise<Response> {
    try {
      return await this.#fetch(this.#decorate(request, token));
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      throw new NetworkUnreachableError(err);
    }
  }

  /**
   * A transport that presents `credential` in place of the session's token: an approval link's
   * (M13, ruling R16; `approvalLink.ts`). No refresh, no step-up, no cookie and no referrer: a link
   * is its own credential, so a refusal is the link's answer and not a session to recover.
   */
  withCredential(credential: string): (input: Request) => Promise<Response> {
    return (input) => this.#send(new Request(input, { credentials: "omit", referrerPolicy: "no-referrer" }), credential);
  }

  /**
   * The `fetch` the generated client uses. A call answered `auth.unauthenticated` refreshes and is
   * retried; a call answered `auth.step_up_required` asks the person for a code, steps up and is
   * retried. Each recovery runs at most once per call, in whichever order the server asks for them.
   */
  readonly fetch = async (input: Request): Promise<Response> => {
    const original = input.clone();
    let request = input;
    let refreshed = false;
    let steppedUp = false;
    const standing = this.#standing;
    for (;;) {
      const used = this.#token;
      const stepUpsAtSend = this.#stepUps;
      const response = await this.#send(request, used);
      if (response.ok || !this.#retryable(input.url)) return response;
      const code = await errorCodeOf(response);
      if (code === ENROLMENT_REQUIRED && standing === this.#standing && !this.#isAuthPath(input.url)) this.#noteEnrolmentRequired();
      // The role may have been changed since this page read it (OpenAgenticFramework#153).
      if (code === FORBIDDEN) this.#emit({ type: "forbidden" });
      let recovered = false;
      if (code === UNAUTHENTICATED && response.status === 401 && used !== null && !refreshed) {
        refreshed = true;
        recovered = await this.refresh(used);
      } else if (code === STEP_UP_REQUIRED && !steppedUp) {
        steppedUp = true;
        // Sent before a step-up that has since succeeded (its refusal was slow to come back): retry, as the
        // calls that waited on that step-up do, rather than ask the person for a second code.
        recovered = this.#stepUps !== stepUpsAtSend || (await this.#stepUpOnce());
      }
      if (!recovered) return response;
      request = original.clone();
    }
  };

  // ---- state -------------------------------------------------------------------------------------

  #emit(event: Omit<SessionEvent, "state">): void {
    for (const l of this.#listeners) l({ ...event, state: this.#state });
  }

  #noteEnrolmentRequired(): void {
    if (this.#enrolmentRequired) return;
    this.#enrolmentRequired = true;
    this.#emit({ type: "enrolment" });
  }

  #setState(state: SessionState, notice?: SessionEvent["notice"]): void {
    this.#state = state;
    this.#emit({ type: "state", notice });
  }

  #setToken(token: string, broadcast: boolean): void {
    this.#token = token;
    this.#setHint(true);
    if (broadcast) this.#channel?.postMessage({ type: "token", token } satisfies ChannelMessage);
    this.#emit({ type: "token" });
  }

  #signOut(notice?: SessionEvent["notice"], broadcast = false): void {
    this.#token = null;
    this.#attempt = null;
    // The refusal belonged to the session that is ending. Keeping it would meet the next person to
    // sign in on this page with an enrolment screen their own session never asked for.
    this.#enrolmentRequired = false;
    this.#releaseEnrolment();
    this.#forgetEnrolmentId();
    this.#standing += 1;
    this.#setHint(false);
    if (broadcast) this.#channel?.postMessage({ type: "signed_out" } satisfies ChannelMessage);
    this.#setState("signed_out", notice);
  }

  #onMessage = (event: MessageEvent): void => {
    const msg = event.data as ChannelMessage;
    if (msg?.type === "token" && typeof msg.token === "string") {
      this.#setToken(msg.token, false);
      if (this.#state === "signed_out" || this.#state === "refreshing") this.#setState("signed_in");
    } else if (msg?.type === "signed_out" && this.#state !== "signed_out") {
      this.#signOut();
    } else if (msg?.type === "enrolment_wanted") {
      const value = this.#keptEnrolment(msg.user);
      if (value && this.#enrolment) {
        this.#channel?.postMessage({ type: "enrolment_held", user: msg.user, enrolment: value, at: this.#enrolment.at } satisfies ChannelMessage);
      }
    } else if (msg?.type === "enrolment_held" || msg?.type === "enrolment_started") {
      // A signed-out tab keeps no secret. An answer to an ask never replaces one already held: it
      // may come from a slow tab, after the ask gave up and a new one was started.
      if (this.#token === null || (msg.type === "enrolment_held" && this.#keptEnrolment(msg.user))) return;
      // The start's own time, never later than now: an answer cannot extend a secret's life.
      const now = Date.now();
      const at = typeof msg.at === "number" && msg.at <= now ? msg.at : now;
      if (now - at >= ENROLMENT_KEPT_MS) return;
      this.#holdEnrolment({ user: msg.user, value: msg.enrolment, at });
      if (msg.type === "enrolment_started") this.#emit({ type: "enrolment_replaced" });
    } else if (msg?.type === "enrolment_dropped") {
      if (this.#enrolment?.user === msg.user) this.#releaseEnrolment();
      this.#forgetEnrolmentId(msg.user);
    } else if (msg?.type === "enrolled") {
      this.#releaseEnrolment();
      this.#forgetEnrolmentId();
      if (this.#state === "signed_out") return;
      this.#standing += 1;
      const wasRequired = this.#enrolmentRequired;
      this.#enrolmentRequired = false;
      this.#emit({ type: "enrolled", wasRequired });
    }
  };

  // ---- refresh -----------------------------------------------------------------------------------

  /**
   * On start: pick up the session from the refresh cookie. A missing cookie is a quiet sign-out.
   *
   * **Not asked at all when this browser's last word was a sign-out** (`SESSION_HINT_KEY` is `"0"`,
   * oaf-ui#143): the answer is known to be a 401, which the browser logs on every public page. With
   * no hint (a browser that has never been asked, or one from before the hint existed) it is asked
   * once, and the answer becomes the hint, so nobody loses a session they had.
   */
  async resume(): Promise<boolean> {
    if (this.#hint() === "0") return false;
    return this.refresh(null, { quiet: true });
  }

  #hint(): string | null {
    try {
      return this.#hints?.getItem(SESSION_HINT_KEY) ?? null;
    } catch {
      return null;
    }
  }

  /** Storage can be refused (a locked-down browser): the hint is then only missing, never an error. */
  #setHint(held: boolean): void {
    try {
      this.#hints?.setItem(SESSION_HINT_KEY, held ? "1" : "0");
    } catch {
      // Without it every start asks once, as before the hint.
    }
  }

  /**
   * Mints a new access token from the refresh cookie, once for every caller holding `stale`. Another
   * tab's refresh is seen through the shared token, and this tab then skips its own.
   */
  refresh(stale: string | null = this.#token, opts: { quiet?: boolean } = {}): Promise<boolean> {
    if (this.#token !== null && this.#token !== stale) return Promise.resolve(true);
    if (!this.#refreshing) {
      const run = async () => {
        // Let a token another tab broadcast just before releasing the lock arrive first.
        await new Promise((r) => setTimeout(r, 0));
        if (this.#token !== null && this.#token !== stale) return true;
        return this.#refreshNow(opts.quiet ?? false);
      };
      this.#refreshing = (this.#locks ? this.#locks.request(REFRESH_LOCK, run) : run()).finally(() => {
        this.#refreshing = null;
      });
    }
    return this.#refreshing;
  }

  async #refreshNow(quiet: boolean): Promise<boolean> {
    const previous = this.#state;
    this.#setState("refreshing");
    let result;
    try {
      result = await this.#auth.POST("/v1/auth/refresh");
    } catch (err) {
      this.#setState(previous);
      if (quiet) return false;
      throw err;
    }
    if (result.data) {
      this.#setToken(result.data.access_token, true);
      this.#setState("signed_in");
      return true;
    }
    // A server that is busy or being deployed (a 5xx, 408 or 429) has not said the session ended: the
    // hint stays, so the next start asks again instead of showing sign-in over a valid cookie.
    if (transientRefusal(result.response.status)) {
      this.#setState(previous);
      if (quiet) return false;
      // The cause is the answer itself: the service was reached, so the page is not offline (`reportingReads`).
      throw new NetworkUnreachableError(result.response);
    }
    this.#signOut(quiet || previous === "signed_out" ? undefined : "ui.session_expired");
    return false;
  }

  // ---- step-up -----------------------------------------------------------------------------------

  #stepUpOnce(): Promise<boolean> {
    if (!this.#stepUp) {
      this.#stepUp = this.#doStepUp().finally(() => {
        this.#stepUp = null;
      });
    }
    return this.#stepUp;
  }

  async #doStepUp(): Promise<boolean> {
    if (!this.#prompter) return false;
    const previous = this.#state;
    this.#setState("step_up");
    try {
      for (let retry = false; ; retry = true) {
        const code = await this.#prompter({ retry });
        if (code === null) return false;
        const checked = await this.#checkCode(code);
        // No answer in time: the call fails as one the service did not answer, whose message says so and what to
        // do next ("cannot be reached... try again"), not as the bare refusal that asked for the code.
        if (checked === null) throw new NetworkUnreachableError(new Error("step-up check timed out"));
        const { response, error } = checked;
        if (response.ok) {
          this.#stepUps += 1;
          return true;
        }
        // The client has read the refusal's body already (`error`); reading the response again finds
        // it spent, which ended the step-up on a mistyped code instead of asking for it again.
        if (!isApiErrorBody(error) || error.error.code !== "auth.second_factor_invalid") return false;
      }
    } finally {
      this.#setState(previous === "step_up" ? "signed_in" : previous);
    }
  }

  /** `stepUp` with a deadline: `null` when the answer did not come in time (the request is aborted). */
  async #checkCode(code: string) {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        abort.abort();
        resolve(null);
      }, this.#stepUpTimeoutMs);
    });
    const answer = this.#auth.POST("/v1/auth/step-up", { body: { code }, signal: abort.signal }).catch((thrown: unknown) => {
      // Aborted by the deadline: answered by `late`. Anything else (the network) goes up as before.
      if (abort.signal.aborted) return null;
      throw thrown;
    });
    try {
      return await Promise.race([answer, late]);
    } finally {
      clearTimeout(timer);
    }
  }

  // ---- switch, logout ----------------------------------------------------------------------------

  /** Mints a token for another membership; the caller then reloads everything workspace-scoped. */
  async switchTenant(membershipId: string): Promise<void> {
    this.#setState("switching");
    try {
      const { data, error } = await this.#session.POST("/v1/auth/switch", { body: { membership_id: membershipId } });
      if (!data) throw error;
      this.#standing += 1;
      this.#enrolmentRequired = false;
      this.#setToken(data.access_token, false);
    } finally {
      this.#setState(this.#token ? "signed_in" : "signed_out");
    }
    this.#emit({ type: "switched" });
  }

  async logout(opts: { everywhere?: boolean } = {}): Promise<void> {
    try {
      await this.#session.POST(opts.everywhere ? "/v1/auth/logout-all" : "/v1/auth/logout");
    } finally {
      this.#signOut(undefined, true);
    }
  }

  // ---- password login ----------------------------------------------------------------------------

  /**
   * Signs in with an email and a password (`loginWithPassword`). The access token is adopted into
   * memory and shared with the other tabs, exactly as a refresh or a handoff login does; the
   * refresh cookie is the server's to set.
   *
   * **`"second_factor"` is an attempt and not a session**, so nothing is adopted and the holder
   * stays signed out: the answer carries an `attempt_id` and no token, and a screen that treated it
   * as a sign-in would show a signed-in shell with no credential behind it. The attempt is left in
   * `pendingSecondFactor` and the caller sends the person to the challenge screen, which finishes
   * it with `completeSecondFactor`.
   *
   * It throws the API's own error body — `auth.invalid_credentials` for a wrong email or password —
   * so the caller shows it by `message_key` like any other refusal. This call is **not** retried
   * after a refresh or a step-up (it is not in `SESSION_AUTH_CALLS`): a login is the recovery, and
   * retrying it would spend a second attempt against whatever rate limit guards it.
   *
   * **`"superseded"` is returned when another sign-in started while this one was in flight**, and
   * the token this attempt won is **discarded rather than adopted**. Two attempts can overlap
   * without a double click: signing in, following *forgot your password*, coming back and
   * submitting again remounts the form — which resets its own `busy` flag — while the first request
   * is still running against this same holder. Last-answer-wins would then let the earlier attempt
   * replace the newer session's token, with the two belonging to different people if the second
   * sign-in used another address.
   *
   * **What this does not fix**, said plainly because the comment here used to imply otherwise: the
   * refresh **cookie** is set by whichever response the browser processes last, and nothing on this
   * side can order that. So after two overlapping logins the cookie may belong to the earlier
   * attempt while the token in memory belongs to the later one, and a refresh would then adopt the
   * earlier identity. What is guaranteed here is only that the token held in memory is the newest
   * attempt's. Ordering the cookie needs the server (an attempt id on the refresh exchange, or a
   * single-flight login), and that is oaf-api's to offer.
   */
  async signInWithPassword(email: string, password: string): Promise<"signed_in" | "second_factor" | "superseded"> {
    const attempt = ++this.#loginAttempt;
    // A new login ends whatever challenge was open: the attempt behind it belongs to credentials
    // nobody is presenting any more.
    this.#attempt = null;
    this.#setState("signing_in");
    try {
      let data, error;
      try {
        ({ data, error } = await this.#auth.POST("/v1/auth/login/password", { body: { email, password } }));
      } catch (thrown) {
        // A superseded attempt reports the same way whether it was refused, threw, or succeeded:
        // nobody is waiting on it, and a rejection from it would surface as the live attempt's
        // failure. Checking only after a returned answer left the thrown path rejecting.
        if (attempt !== this.#loginAttempt) return "superseded";
        throw thrown;
      }
      if (attempt !== this.#loginAttempt) return "superseded";
      if (!data) throw error;
      if ("access_token" in data) {
        this.#setToken(data.access_token, true);
        this.#setState("signed_in");
        return "signed_in";
      }
      this.#attempt = data.attempt_id;
      return "second_factor";
    } finally {
      // A finished attempt that did not sign in leaves the state as the newest attempt wants it:
      // `signing_in` still standing means no later attempt has taken over, so it is this one's to
      // put back. A superseded attempt must not touch it.
      if (this.#state === "signing_in" && attempt === this.#loginAttempt) this.#setState("signed_out");
    }
  }

  // ---- redirect login ----------------------------------------------------------------------------

  /**
   * Starts a redirect login: keeps a fresh verifier in `sessionStorage`, sends only its hash, as
   * lower-case hex (`hashlib.sha256(verifier.encode()).hexdigest()`, ADR 0009 point 4). The
   * verifier itself stays base64url.
   */
  async beginRedirectLogin(provider: "google" | "microsoft" | "oidc"): Promise<string> {
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    this.#storage.setItem(VERIFIER_KEY, verifier);
    this.#attempt = null;
    this.#setState("signing_in");
    try {
      const { data, error } = await this.#auth.POST("/v1/auth/login/start", {
        body: { provider, verifier_hash: sha256Hex(verifier) },
      });
      if (!data) throw error;
      return data.redirect_url;
    } catch (err) {
      this.#storage.removeItem(VERIFIER_KEY);
      this.#setState("signed_out");
      throw err;
    }
  }

  /**
   * Signs in through a handoff code the caller obtains, with the verifier never leaving this object.
   *
   * `createFirstAdmin` and `recoverOperatorAccess` (M17 section 3) answer a one-time handoff code
   * rather than setting a cookie, exactly as a redirect login does — ADR 0009 point 4 — so the
   * exchange is `POST /v1/auth/login/complete` either way. What differs is that there is **no
   * redirect**: the call that issues the code and the call that spends it happen in one go, in this
   * page. So the verifier is held in a local here and **never written to `sessionStorage`**, which
   * only exists for the redirect case where the page is replaced mid-attempt (M16 section 1).
   *
   * `issue` is handed the verifier's hash and returns the handoff code. It is the caller's own
   * operation, so its refusal (`setup.token_invalid`, `auth.setup_already_done`, …) is thrown from
   * here unchanged for the screen to show by `message_key`.
   */
  async signInWithHandoff(issue: (verifierHash: string) => Promise<string>): Promise<void> {
    const attempt = ++this.#loginAttempt;
    this.#attempt = null;
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
    this.#setState("signing_in");
    try {
      const code = await issue(sha256Hex(verifier));
      const { data, error } = await this.#auth.POST("/v1/auth/login/complete", { body: { code, verifier } });
      if (!data) throw error;
      // A second attempt started while this one was in flight owns the holder; see
      // `signInWithPassword`. This token is discarded rather than allowed to replace a newer one.
      if (attempt !== this.#loginAttempt) return;
      if (!("access_token" in data)) {
        // The first admin has no second factor yet, so this cannot happen for setup; a recovery
        // login after re-enrolment could. Either way it is not a session, so nothing is adopted.
        throw new Error("auth.second_factor_required");
      }
      this.#setToken(data.access_token, true);
      this.#setState("signed_in");
    } finally {
      if (this.#state === "signing_in" && attempt === this.#loginAttempt) this.#setState("signed_out");
    }
  }

  /**
   * Finishes a redirect login from the handoff code in the URL **fragment** (never the query), as
   * `handleProviderCallback` leaves it on `/auth/callback`. The fragment is removed from the address
   * bar at once; the verifier is deleted whatever the outcome.
   *
   * **The code is read and the verifier taken before the first `await`**, so a second caller in the
   * same tick — StrictMode's duplicated mount is the one that happens — finds an empty fragment and
   * answers `"no_code"` rather than spending the code twice or racing this call for the verifier.
   *
   * A refusal comes back as the body rather than as a thrown error: the caller shows it by
   * `message_key` on the sign-in screen, which is the only screen that can do anything about it.
   */
  async completeLoginFromFragment(
    location: LocationLike = window.location,
    history: HistoryLike = window.history,
  ): Promise<FragmentLogin> {
    const code = new URLSearchParams(location.hash.replace(/^#/, "")).get("code");
    if (!code) {
      // Back on our origin without a code (refused, cancelled or abandoned): the attempt has ended.
      this.#storage.removeItem(VERIFIER_KEY);
      return { outcome: "no_code" };
    }
    history.replaceState(null, "", `${window.location.pathname}${location.search}`);
    const verifier = this.#storage.getItem(VERIFIER_KEY);
    this.#storage.removeItem(VERIFIER_KEY);
    this.#attempt = null;
    try {
      // Nothing is sent without a verifier: a code this browser cannot prove is not spent, so the
      // browser that started the attempt can still finish it.
      if (!verifier) return { outcome: "failed", error: verifierMissing() };
      this.#setState("signing_in");
      const { data, error } = await this.#auth.POST("/v1/auth/login/complete", { body: { code, verifier } });
      if (!data) return { outcome: "failed", error: asErrorBody(error) };
      if ("access_token" in data) {
        this.#setToken(data.access_token, true);
        this.#setState("signed_in");
        return { outcome: "signed_in" };
      }
      this.#attempt = data.attempt_id;
      return { outcome: "second_factor" };
    } catch (thrown) {
      return { outcome: "failed", error: asErrorBody(thrown) };
    } finally {
      if (this.#state === "signing_in") this.#setState("signed_out");
    }
  }

  /**
   * Answers the second-factor challenge of a login that stopped for one (`completeSecondFactor`).
   *
   * The attempt is the holder's (`pendingSecondFactor`), so this one call finishes a password login
   * and a provider login alike. A refusal is thrown as the service's own body for the screen to show
   * by `message_key`, and **a wrong code leaves the attempt standing**: the person gets another go at
   * the code they already have rather than being sent back to type a password or visit the provider
   * again. Expiring the attempt is the service's, which says so with `auth.handoff_invalid`.
   */
  async completeSecondFactor(code: string): Promise<void> {
    const attemptId = this.#attempt;
    if (attemptId === null) throw new Error("no second-factor attempt is pending");
    const login = this.#loginAttempt;
    this.#setState("signing_in");
    try {
      const { data, error } = await this.#auth.POST("/v1/auth/login/second-factor", {
        body: { attempt_id: attemptId, code },
      });
      if (!data) throw error;
      // A login started while this challenge was open owns the holder, and this token is discarded
      // rather than allowed to replace a newer session's; see `signInWithPassword`.
      if (login !== this.#loginAttempt) return;
      this.#attempt = null;
      this.#setToken(data.access_token, true);
      this.#setState("signed_in");
    } finally {
      if (this.#state === "signing_in" && login === this.#loginAttempt) this.#setState("signed_out");
    }
  }
}
