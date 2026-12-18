// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The run picker** (canvas design note, section 3): which run the canvas of a workflow or agent draws.
 * Presentational: the page reads the runs and keeps the choice (and the address).
 *
 * - A labelled listbox, the DS `Select` (Radix): "Run: <status word> · <relative time>" on the trigger;
 *   the options are the recent runs, each with its status badge (icon and the run's own word,
 *   `runs.status.*`), when it started and what it ran ("v4" or "Test"), then "No run (design)".
 * - "All runs" is a button beside it, not an option: it goes somewhere rather than choosing.
 * - Keyboard and screen reader are Radix's (arrows, typeahead, Enter, Esc, focus back to the trigger). The
 *   trigger's name is the picker's label followed by what it shows, so the choice is read with the name.
 */
import { CheckCircle2, Clock, Hand, LoaderCircle, OctagonX, TimerOff, XCircle, type LucideIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { RunStatus } from "../../api/runs";
import { useT } from "../../i18n";
import { Button } from "../components/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "../components/select";
import { cn } from "../cn";
import { StatusBadge, type RunNodeState } from "./StatusBadge";

export interface RunPickerItem {
  id: string;
  status: RunStatus;
  /** ISO time it started; `null` before it starts. */
  startedAt: string | null;
  /** The published version it ran; `null` for a test of the draft or an agent run with no version. */
  version: number | null;
  test: boolean;
}

export interface RunPickerLabels {
  /** The picker's name ("Run on the canvas"). */
  picker: string;
  /** The heading of the runs in the list ("Recent runs"). */
  recent: string;
  /** The option that draws no run ("No run (design)"). */
  none: string;
  /** The trigger with no run drawn ("Run: none"). */
  noneShown: string;
  /** The trigger with a run drawn: "Run: {status} · {when}". */
  shown(status: string, when: string): string;
  /** A run's version: "v{version}". */
  version(version: number): string;
  /** A test run: "Test". */
  test: string;
  /** A run not started yet: "not started". */
  notStarted: string;
  /** The button to every run ("All runs"). */
  allRuns: string;
  /** While the list is read ("Reading runs…"). */
  loading?: string;
}

/** The run statuses on the six-state badge, as the run screens map them (`m09/runStatus`). */
const STATE: Record<RunStatus, RunNodeState> = {
  queued: "waiting",
  starting: "waiting",
  running: "running",
  waiting: "waiting_for_person",
  succeeded: "done",
  failed: "failed",
  cancelled: "skipped",
  timed_out: "failed",
};
const ICON: Record<RunStatus, LucideIcon> = {
  queued: Clock,
  starting: LoaderCircle,
  running: LoaderCircle,
  waiting: Hand,
  succeeded: CheckCircle2,
  failed: XCircle,
  cancelled: OctagonX,
  timed_out: TimerOff,
};

const NONE = "__none__";
/** The select's own value while a refused run is named (`refused`): any choice, "No run" too, is a change. */
const REFUSED = "__refused__";

/**
 * "3 min ago", "2 hr ago": the largest unit that fits, in the language on screen. A time a little after
 * `now` (a run started since the clock was last read) reads as now, never as the future.
 */
export function relativeTime(iso: string, now: number, language: string): string {
  const seconds = Math.min(0, Math.round((Date.parse(iso) - now) / 1000));
  const format = new Intl.RelativeTimeFormat(language, { numeric: "auto", style: "short" });
  const abs = Math.abs(seconds);
  if (abs < 60) return format.format(seconds, "second");
  if (abs < 3600) return format.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return format.format(Math.round(seconds / 3600), "hour");
  return format.format(Math.round(seconds / 86_400), "day");
}

/** How often the relative times are read again. */
const CLOCK_MS = 30_000;

/** Now, read again every `CLOCK_MS` while `on`. */
function useClock(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(id);
  }, [on]);
  return now;
}

export interface RunPickerProps {
  runs: readonly RunPickerItem[];
  /** The run drawn, or `null` for none. */
  value: string | null;
  /**
   * A run was named that is not drawn (another's, unknown, or not read): the picker says "No run", and
   * choosing "No run" is still a choice the page hears, so it can put the refusal away.
   */
  refused?: boolean;
  onChange(runId: string | null): void;
  /** "All runs": the page opens its Runs. Left out, the button is not shown. */
  onAllRuns?(): void;
  labels: RunPickerLabels;
  /** The list is being read for the first time. */
  loading?: boolean;
  /** Now, for the relative times (a test passes a fixed one). */
  now?: number;
  className?: string;
}

export function RunPicker({ runs, value, refused = false, onChange, onAllRuns, labels, loading = false, now, className }: RunPickerProps) {
  const t = useT();
  const { i18n } = useTranslation();
  const id = useId();
  const clock = useClock(now === undefined);
  const at = now ?? clock;
  const when = (run: RunPickerItem) => (run.startedAt ? relativeTime(run.startedAt, at, i18n.language) : labels.notStarted);
  const what = (run: RunPickerItem) => (run.test ? labels.test : run.version !== null ? labels.version(run.version) : null);
  const shown = value === null ? undefined : runs.find((r) => r.id === value);
  const triggerText = shown ? labels.shown(t(`runs.status.${shown.status}`), when(shown)) : value === null ? labels.noneShown : labels.loading ?? labels.noneShown;

  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-2", className)} data-testid="run-picker">
      <span id={`${id}-label`} className="sr-only">
        {labels.picker}
      </span>
      <Select value={value ?? (refused ? REFUSED : NONE)} onValueChange={(next) => onChange(next === NONE ? null : next)}>
        <SelectTrigger
          aria-labelledby={`${id}-label ${id}-value`}
          className="w-auto min-w-0 max-w-full basis-full tablet:basis-auto tablet:flex-none"
          data-testid="run-picker-trigger"
          data-run={value ?? undefined}
        >
          <SelectValue id={`${id}-value`}>{triggerText}</SelectValue>
        </SelectTrigger>
        <SelectContent aria-label={labels.picker}>
          <SelectGroup>
            <SelectLabel>{labels.recent}</SelectLabel>
            {loading && runs.length === 0 && labels.loading && <p className="px-2 py-2 text-sm text-fg-muted">{labels.loading}</p>}
            {runs.map((run) => {
              const extra = what(run);
              return (
                <SelectItem key={run.id} value={run.id} data-run={run.id}>
                  <span className="inline-flex flex-wrap items-center gap-inline-sm">
                    <StatusBadge state={STATE[run.status]} icon={ICON[run.status]} label={t(`runs.status.${run.status}`)} />
                    <span className="text-fg-muted">
                      {when(run)}
                      {extra ? ` · ${extra}` : ""}
                    </span>
                  </span>
                </SelectItem>
              );
            })}
          </SelectGroup>
          <SelectItem value={NONE} data-run="none">
            {labels.none}
          </SelectItem>
        </SelectContent>
      </Select>
      {onAllRuns && (
        <Button type="button" size="sm" variant="ghost" onClick={onAllRuns} data-testid="run-picker-all">
          {labels.allRuns}
        </Button>
      )}
    </div>
  );
}
