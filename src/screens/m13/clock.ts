// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The time a page that stays open measures its periods from, moved on at each UTC midnight.
 *
 * The usage screen's "this month" and its soft-limit banner are both "since the start of the
 * current UTC period". Read once at mount, a tab left open over midnight keeps totalling yesterday
 * (or last month) and keeps a banner up for a period that is over. So the clock moves at the next
 * UTC midnight (a month boundary is always one), and again whenever the page is shown or focused
 * on a different UTC day than it last measured: a background tab's timer can fire late or not at
 * all, and the person coming back is the moment it matters.
 *
 * It moves **only** when the UTC day changes, so the queries keyed on it are not read again on
 * every focus.
 */
import { useEffect, useState } from "react";

const DAY_MS = 86_400_000;

export function utcDay(at: Date): string {
  return at.toISOString().slice(0, 10);
}

/** Milliseconds from `at` to the next UTC midnight. */
export function untilNextUtcDay(at: Date): number {
  const next = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) + DAY_MS;
  return next - at.getTime();
}

export function useUtcClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const catchUp = () => {
      const current = new Date();
      if (utcDay(current) !== utcDay(now)) setNow(current);
    };
    // A little past midnight, so the new day is the one read when it fires.
    const timer = window.setTimeout(() => setNow(new Date()), untilNextUtcDay(new Date()) + 1_000);
    document.addEventListener("visibilitychange", catchUp);
    window.addEventListener("focus", catchUp);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", catchUp);
      window.removeEventListener("focus", catchUp);
    };
  }, [now]);
  return now;
}
