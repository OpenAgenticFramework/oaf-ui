// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Whether the page can reach the service (feedback states, offline A): the browser's own online and
 * offline events, plus what the API layer learns from its reads. A read that could not reach the
 * service at all (`NetworkUnreachableError`) calls `reportReadFailure`; the next read that got an
 * answer, any answer, calls `reportReadSuccess`. The browser going back online clears a reported failure
 * until a read says otherwise.
 *
 * No React here, so `src/api/*` can report without importing the design system; `useNetworkStatus`
 * (src/ds/patterns) is the hook over it.
 */

type Listener = () => void;

const listeners = new Set<Listener>();
let readFailing = false;
let watching = false;

function emit(): void {
  for (const listener of listeners) listener();
}

function browserOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

function onBrowserOnline(): void {
  readFailing = false;
  emit();
}

function watchBrowser(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  window.addEventListener("online", onBrowserOnline);
  window.addEventListener("offline", emit);
}

/** The service could not be reached by a read (no answer at all, not a refusal). */
export function reportReadFailure(): void {
  if (readFailing) return;
  readFailing = true;
  emit();
}

/** A read got an answer from the service. */
export function reportReadSuccess(): void {
  if (!readFailing) return;
  readFailing = false;
  emit();
}

/** True unless the browser says it is offline or the last read could not reach the service. */
export function isOnline(): boolean {
  return browserOnline() && !readFailing;
}

/** Hear every change; returns the way to stop. */
export function subscribeNetworkStatus(listener: Listener): () => void {
  watchBrowser();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const readAgainListeners = new Set<Listener>();

/**
 * The person asked to read again (the offline notice's Try now): a page whose read failed tries again,
 * not only the reads still on screen.
 */
export function requestReadAgain(): void {
  for (const listener of readAgainListeners) listener();
}

/** Hear every `requestReadAgain`; returns the way to stop. */
export function subscribeReadAgain(listener: Listener): () => void {
  readAgainListeners.add(listener);
  return () => {
    readAgainListeners.delete(listener);
  };
}

/** For tests: forget reported failures. */
export function resetNetworkStatus(): void {
  readFailing = false;
  emit();
}
