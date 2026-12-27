// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Runs since a moment, set by the address** (`/runs?since=<ISO time>`): Home's "See runs since ..." opens the
 * Runs list on the runs started since the person's last visit. The list sends it as `started_after` (start
 * time, exclusive, the same bound Home counted with), shows it as its Started filter, and removing it takes
 * `since` out of the address, so a reload or Back does not bring it back unasked.
 *
 * A value that does not parse, or one in the future, is ignored: the list then shows every run, as a plain
 * `/runs` does.
 */
import { useSyncExternalStore } from "react";

export const SINCE_PARAM = "since";
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** The address that opens the Runs list since `at`. */
export function runsSincePath(at: string): string {
  return `/runs?${new URLSearchParams({ [SINCE_PARAM]: at }).toString()}`;
}

/** `since` from a query string, as an ISO time, or undefined when it is absent, unreadable or ahead of `now`. */
export function sinceOf(search: string, now = Date.now()): string | undefined {
  const raw = new URLSearchParams(search).get(SINCE_PARAM);
  // Only an ISO date-time: `Date.parse` alone also reads "1" as 1 Jan 2001.
  if (!raw || !ISO_TIME.test(raw)) return undefined;
  const at = Date.parse(raw);
  if (!Number.isFinite(at) || at > now) return undefined;
  return new Date(at).toISOString();
}

const read = () => window.location.search;
const subscribe = (changed: () => void) => {
  window.addEventListener("popstate", changed);
  return () => window.removeEventListener("popstate", changed);
};

/** The address's `since`, followed through Back and Forward. */
export function useSinceParam(): string | undefined {
  return sinceOf(useSyncExternalStore(subscribe, read, read));
}

/** Takes `since` out of the address, in place (no new history entry), keeping every other part. */
export function dropSinceParam(): void {
  const params = new URLSearchParams(window.location.search);
  if (!params.has(SINCE_PARAM)) return;
  params.delete(SINCE_PARAM);
  const query = params.toString();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
}

/** The moment in words: the time alone when it is today, else the date and the time ("Since 9:41 AM"). */
export function sinceWords(at: string, language: string, now = new Date()): string {
  const date = new Date(at);
  const today = date.toDateString() === now.toDateString();
  return new Intl.DateTimeFormat(language, today ? { timeStyle: "short" } : { dateStyle: "medium", timeStyle: "short" }).format(date);
}

/**
 * The words of Home's link: which sentence ("time" for today, "time_one" for one o'clock, which Spanish says
 * "la 1:05" and not "las 1:05", "date" before today) and the moment to put in it.
 */
export function sinceLinkWords(at: string, language: string, now = new Date()): { kind: "time" | "time_one" | "date"; when: string } {
  const date = new Date(at);
  const when = sinceWords(at, language, now);
  if (date.toDateString() !== now.toDateString()) return { kind: "date", when };
  const cycle = new Intl.DateTimeFormat(language, { timeStyle: "short" }).resolvedOptions().hourCycle;
  const twelve = cycle === "h12" || cycle === "h11";
  const one = twelve ? date.getHours() % 12 === 1 : date.getHours() === 1;
  return { kind: one ? "time_one" : "time", when };
}
