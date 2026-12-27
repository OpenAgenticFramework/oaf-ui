// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, onTestFinished, test } from "vitest";
import { dropSinceParam, runsSincePath, sinceLinkWords, sinceOf, sinceWords } from "./runsSince";

const NOW = Date.parse("2026-12-27T12:00:00Z");

test("runsSincePath puts the moment in the address, encoded", () => {
  expect(runsSincePath("2026-12-27T09:41:00.000Z")).toBe("/runs?since=2026-12-27T09%3A41%3A00.000Z");
});

test("sinceOf reads an ISO time back, and ignores what is absent, unreadable or ahead of now", () => {
  expect(sinceOf("?since=2026-12-27T09%3A41%3A00.000Z", NOW)).toBe("2026-12-27T09:41:00.000Z");
  expect(sinceOf(runsSincePath("2026-12-27T09:41:00.000Z").slice("/runs".length), NOW)).toBe("2026-12-27T09:41:00.000Z");
  expect(sinceOf("", NOW)).toBeUndefined();
  expect(sinceOf("?since=", NOW)).toBeUndefined();
  expect(sinceOf("?since=yesterday", NOW)).toBeUndefined();
  // Numbers that Date.parse would read as a year are not times.
  expect(sinceOf("?since=1", NOW)).toBeUndefined();
  expect(sinceOf("?since=0", NOW)).toBeUndefined();
  expect(sinceOf("?since=2026", NOW)).toBeUndefined();
  expect(sinceOf("?since=2026-12-28T00%3A00%3A00Z", NOW)).toBeUndefined();
});

test("dropSinceParam keeps the rest of the address and adds no history entry", () => {
  window.history.replaceState(null, "", "/runs?since=2026-12-27T09%3A41%3A00Z&x=1#top");
  onTestFinished(() => window.history.replaceState(null, "", "/"));
  const entries = window.history.length;
  dropSinceParam();
  expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe("/runs?x=1#top");
  expect(window.history.length).toBe(entries);
});

test("sinceWords says the time alone for today, and the date too before it", () => {
  const today = new Date(NOW);
  expect(sinceWords(new Date(NOW - 3_600_000).toISOString(), "en", today)).not.toMatch(/2026/);
  expect(sinceWords(new Date(NOW - 3 * 86_400_000).toISOString(), "en", today)).toMatch(/2026/);
});

test("sinceLinkWords picks the sentence: today, one o'clock (la, not las), or an earlier day", () => {
  const now = new Date(2026, 11, 27, 15, 0);
  expect(sinceLinkWords(new Date(2026, 11, 27, 11, 29).toISOString(), "es", now)).toMatchObject({ kind: "time" });
  // A 24-hour clock ("es": 1:05, 13:05) has one o'clock only at 1; a 12-hour one ("es-CL": 1:05 p. m.) also at 13.
  expect(sinceLinkWords(new Date(2026, 11, 27, 1, 5).toISOString(), "es", now)).toMatchObject({ kind: "time_one" });
  expect(sinceLinkWords(new Date(2026, 11, 27, 13, 5).toISOString(), "es", now)).toMatchObject({ kind: "time" });
  expect(sinceLinkWords(new Date(2026, 11, 27, 13, 5).toISOString(), "es-CL", now)).toMatchObject({ kind: "time_one" });
  expect(sinceLinkWords(new Date(2026, 11, 27, 13, 5).toISOString(), "en-US", now)).toMatchObject({ kind: "time_one" });
  const earlier = sinceLinkWords(new Date(2026, 11, 26, 11, 29).toISOString(), "es", now);
  expect(earlier.kind).toBe("date");
  expect(earlier.when).toMatch(/2026/);
});
