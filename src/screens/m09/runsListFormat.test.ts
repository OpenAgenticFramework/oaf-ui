// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsListWords from "../../i18n/lazy/runsList.json";
import { durationWords, runSeconds, startedWords } from "./runsListFormat";

addCatalogue(runsListWords);
const en = (key: string, values?: Record<string, unknown>) => translate("en", key, values);
const es = (key: string, values?: Record<string, unknown>) => translate("es", key, values);

test("a_duration_is_its_two_largest_units_as_the_mockup_writes_them", () => {
  expect([0, 18, 60, 175, 300, 3600, 3840].map((s) => durationWords(s, en))).toEqual(["0 s", "18 s", "1 min", "2 min 55 s", "5 min", "1 h", "1 h 4 min"]);
});

test("a_run_that_has_not_ended_has_no_duration", () => {
  expect(runSeconds({ started_at: "2026-12-12T10:32:00Z", ended_at: "2026-12-12T10:32:18Z" })).toBe(18);
  expect(runSeconds({ started_at: "2026-12-12T10:32:00Z", ended_at: null })).toBeNull();
  expect(runSeconds({ started_at: null, ended_at: null })).toBeNull();
});

test("started_is_today_yesterday_or_the_day_in_the_readers_language", () => {
  const now = new Date(2026, 11, 12, 11, 0);
  expect(startedWords(new Date(2026, 11, 12, 10, 41).toISOString(), "en", en, now)).toBe("Today 10:41 AM");
  expect(startedWords(new Date(2026, 11, 11, 16, 12).toISOString(), "en", en, now)).toBe("Yesterday 4:12 PM");
  expect(startedWords(new Date(2026, 11, 7, 9, 0).toISOString(), "en", en, now)).toBe("Mon, Dec 7 9:00 AM");
  expect(startedWords(new Date(2025, 11, 7, 9, 0).toISOString(), "en", en, now)).toBe("Sun, Dec 7, 2025 9:00 AM");
  expect(startedWords(new Date(2026, 11, 12, 10, 41).toISOString(), "es", es, now)).toMatch(/^Hoy 10:41/);
});
