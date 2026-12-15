// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The runs list's two columns of time (mockup V1, `runs.html`), from what the row already has:
 *
 * - **Started**: "Today 10:41 AM", "Yesterday 4:12 PM", "Mon, Dec 7 9:00 AM" (and the year when it is
 *   not this one), in the reader's language and on their clock.
 * - **Took**: how long a run that has ended took, "18 s", "2 min 55 s", "1 h 4 min"; `null` for a run
 *   that has not ended (or never started), which the row shows as a dash.
 */
import type { RunSummary } from "../../api/runs";

type Translate = (key: string, values?: Record<string, unknown>) => string;

/** Whole seconds between a run's start and its end, or `null` while either is missing. */
export function runSeconds(run: Pick<RunSummary, "started_at" | "ended_at">): number | null {
  if (!run.started_at || !run.ended_at) return null;
  const ms = Date.parse(run.ended_at) - Date.parse(run.started_at);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 1000)) : null;
}

/** "18 s", "5 min", "2 min 55 s", "1 h", "1 h 4 min": the two largest units, the smaller left out when it is zero. */
export function durationWords(seconds: number, t: Translate): string {
  if (seconds < 60) return t("runs.list_v1.seconds", { s: seconds });
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s === 0 ? t("runs.list_v1.minutes", { m }) : t("runs.list_v1.minutes_seconds", { m, s });
  }
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return m === 0 ? t("runs.list_v1.hours", { h }) : t("runs.list_v1.hours_minutes", { h, m });
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** "Today 10:41 AM", "Yesterday 4:12 PM", "Mon, Dec 7 9:00 AM", "Mon, Dec 7, 2025 9:00 AM". */
export function startedWords(at: string, language: string, t: Translate, now = new Date()): string {
  const when = new Date(at);
  const time = new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit" }).format(when);
  if (sameDay(when, now)) return t("runs.list_v1.today_at", { time });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(when, yesterday)) return t("runs.list_v1.yesterday_at", { time });
  const day = new Intl.DateTimeFormat(language, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: when.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(when);
  return `${day} ${time}`;
}
