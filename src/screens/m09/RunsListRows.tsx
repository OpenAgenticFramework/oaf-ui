// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The runs list's rows (`RunsList.tsx`), loaded with the first page of runs rather than with the app:
 * one row per run with its type, title, who started it, when, how long (counting up while it works)
 * and its status, and what changed since the last read of the same page (F-024).
 */
import { ArrowUpRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { isRunOver, type RunStatus, type RunSummary } from "../../api/runs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowLink } from "../../ds/components/table";
import { useT, type Translate } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { Link } from "../../shell/router";
import { OPEN_ACTION_REFRESH_MS, useWaitOn, WaitAwareBadge } from "./conversationRun";
import { readableName, useReadable } from "./readable";
import { durationWords, runSeconds, startedWords } from "./runsListFormat";
import { definitionHref, RunTypeLabel, runTypeOf } from "./runsListType";
import { StartedBy, starterOf, useActorNames } from "./runsListWho";
import { RunTitle } from "./runTitle";
import { useInView } from "./useInView";

addCatalogue(runsScreenWords);

/**
 * A row's status. A waiting run asks the service whether it waits on a pending action, its own or one
 * of its waiting steps' (one cached read per run): with none, an assistant run reads as an idle
 * conversation (OpenAgenticFramework#594) and any other as working, waiting for a step (oaf-ui#142,
 * A2), rather than as work waiting on a person. Every other run is M09's status as it stands.
 */
function RowStatus({ run, pollMs }: { run: RunSummary; pollMs: number }) {
  // Asked again only while the row is in view, each wait longer than the last (oaf-ui#156): a page of
  // waiting rows does not ask for all of them every 10 s.
  const { ref, inView } = useInView<HTMLSpanElement>();
  const waitOn = useWaitOn(run, [], { spaced: { inView, baseMs: pollMs } });
  return (
    <span ref={ref} className="inline-flex">
      <WaitAwareBadge status={run.status} waitOn={waitOn} />
    </span>
  );
}

/**
 * The rows. `boxed` (the runs page) draws them in one bordered box from 600 px, as the mockup's list;
 * the agent page's tab sits in a panel already. The column names are for assistive tech only: the
 * mockup draws none, and each value says what it is.
 */
export default function RunRows({ items, language, boxed, pollMs = OPEN_ACTION_REFRESH_MS }: { items: RunSummary[]; language: string; boxed: boolean; pollMs?: number }) {
  const t = useT();
  // A working run's duration counts up (F-024): the clock ticks each second while one is on the page.
  const ticking = items.some((run) => run.started_at !== null && run.ended_at === null && (run.status === "running" || run.status === "starting"));
  const nowMs = useNow(ticking);
  const now = new Date(nowMs);
  // Who started each run: on the row itself (`runsListWho.tsx`); names read once for the page.
  const names = useActorNames(items.map(starterOf));
  const readable = useReadable();
  const { fresh, said } = useRowChanges(items, (run) => readableName(readable, run.definition) ?? t(`runs.list_v1.type.${runTypeOf(run)}`), t);
  const table = (
    <Table stack aria-label={t("runs.list.title")} className="[&>tbody>tr:last-child]:border-b-0">
      <TableHeader className="text-caption">
        <TableRow className="hover:bg-transparent">
          <TableHead>{t("runs.list_v1.type_col")}</TableHead>
          <TableHead>{t("runs.list.run")}</TableHead>
          <TableHead>{t("runs.list_v1.started_by_col")}</TableHead>
          <TableHead>{t("runs.list.started")}</TableHead>
          <TableHead className="text-end max-desktop:!hidden">{t("runs.list_v1.duration")}</TableHead>
          <TableHead className="text-end">{t("runs.list.status")}</TableHead>
          <TableHead>
            <span className="sr-only">{t("runs.list_v1.open_col")}</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((run) => {
          const seconds = runSeconds(run);
          const type = runTypeOf(run);
          const href = definitionHref(run);
          const name = readableName(readable, run.definition);
          return (
            // A run that has just come onto the page arrives (fade and rise, once); nothing under reduced motion.
            // The whole row (a card on a phone) opens the run: `rowLink`, the title's link stretched over it (runs-1).
            <TableRow rowLink key={run.id} data-run-id={run.id} data-fresh={fresh.has(run.id) || undefined} className={fresh.has(run.id) ? "fb-enter" : undefined}>
              {/* A column of its own; on a card the run and its status lead and the type is the first line under them. */}
              <TableCell label={t("runs.list_v1.type_col")} className="@min-[600px]:whitespace-nowrap">
                <RunTypeLabel type={type} />
              </TableCell>
              {/* From 600 px of the table's own box the title takes what the other columns leave, as the
                  mockup's minmax(0, 1fr); a card keeps the stacked layout's own widths. */}
              <TableCell slot="title" className="@min-[600px]:w-full">
                <div className="grid">
                  {/* The row's way in is a real link, so it opens from the keyboard and in a new tab. Its
                      words are the run's title; the id is the line below, plain text to copy (raised above
                      the stretched link so it can be selected). */}
                  <TableRowLink href={`/runs/${encodeURIComponent(run.id)}`}>
                    <RunTitle run={run} />
                  </TableRowLink>
                  <span data-testid="run-id" data-row-raised="" className="w-fit select-all font-mono text-caption text-fg-muted">
                    {run.id}
                  </span>
                </div>
              </TableCell>
              <TableCell label={t("runs.list_v1.started_by_col")}>
                <StartedBy starter={starterOf(run)} names={names} />
              </TableCell>
              {/* No label on a card: "Today 10:41 AM" says what it is (the header names it for assistive tech). On a card it shares its line with the status.
                  It wraps on a card (text at 200 % on a 320 px phone, oaf-ui#402); a table row keeps it on one line. */}
              <TableCell slot="when" className="@min-[600px]:whitespace-nowrap">
                {run.started_at ? (
                  <time dateTime={run.started_at} className="text-fg-muted">
                    {startedWords(run.started_at, language, t, now)}
                  </time>
                ) : (
                  <span className="text-fg-muted">{t("runs.list.not_started")}</span>
                )}
              </TableCell>
              <TableCell label={t("runs.list_v1.duration")} className="whitespace-nowrap text-end tabular-nums text-fg-muted max-desktop:!hidden" data-testid="run-duration">
                {seconds !== null ? (
                  durationWords(seconds, t)
                ) : liveSeconds(run, nowMs) !== null ? (
                  // Still going: how long so far, counting up.
                  <span data-testid="run-duration-live">{durationWords(liveSeconds(run, nowMs)!, t)}</span>
                ) : (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="sr-only">{t("runs.list_v1.duration_running")}</span>
                  </>
                )}
              </TableCell>
              <TableCell slot="status" className="whitespace-nowrap text-end">
                <RowStatus run={run} pollMs={pollMs} />
              </TableCell>
              {/* The way back to what ran: the agent's page, the workflow's canvas. Assistant and system runs
                  are of neither, so their cell is empty. */}
              <TableCell slot="actions" className="text-end @min-[600px]:whitespace-nowrap">
                {href && (
                  <Link
                    href={href}
                    data-testid="run-definition-link"
                    aria-label={name ? t(`runs.list_v1.open_${type}_named`, { name }) : undefined}
                    title={name ? t(`runs.list_v1.open_${type}_named`, { name }) : t(`runs.list_v1.open_${type}`)}
                    className="hit-target inline-flex items-center justify-center gap-inline-xs text-accent underline-offset-4 hover:underline @min-[600px]:max-desktop:size-control-md"
                  >
                    {/* A table too narrow for the word keeps the arrow, and the link its name. */}
                    <span className="@min-[600px]:max-desktop:sr-only">{t(`runs.list_v1.open_${type}`)}</span>
                    <ArrowUpRight aria-hidden className="size-icon-sm" />
                  </Link>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
  const updates = (
    <p role="status" className="sr-only" data-testid="runs-updated">
      {said}
    </p>
  );
  return (
    <>
      {updates}
      {boxed ? <div className="tablet:rounded-lg tablet:border tablet:border-border tablet:bg-surface tablet:px-inset-sm">{table}</div> : table}
    </>
  );
}

/** Epoch ms, re-read every second while `enabled`. */
function useNow(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [enabled]);
  return now;
}

/** Whole seconds a working run has run so far; `null` for any other run (it has a duration, or none yet). */
export function liveSeconds(run: Pick<RunSummary, "started_at" | "ended_at" | "status">, nowMs: number): number | null {
  if (!run.started_at || run.ended_at || (run.status !== "running" && run.status !== "starting")) return null;
  const ms = nowMs - Date.parse(run.started_at);
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
}

/**
 * What changed on the page since the last read of the same page (F-024, "updated" cue): the runs that
 * came onto it (`fresh`, they arrive once) and, for a screen reader, the runs that ended since, said
 * once: "Daily news: Done", or how many when several ended together. A page read for the first time, or
 * another page (nothing in common with the last), changes nothing and says nothing.
 */
export function useRowChanges(items: readonly RunSummary[], nameOf: (run: RunSummary) => string, t: Translate): { fresh: ReadonlySet<string>; said: string } {
  const last = useRef<Map<string, RunStatus> | null>(null);
  const [changes, setChanges] = useState<{ fresh: ReadonlySet<string>; said: string }>({ fresh: new Set(), said: "" });
  const key = items.map((run) => `${run.id}:${run.status}`).join(",");
  useEffect(() => {
    const before = last.current;
    last.current = new Map(items.map((run) => [run.id, run.status]));
    if (before === null || !items.some((run) => before.has(run.id))) return;
    const fresh = new Set(items.filter((run) => !before.has(run.id)).map((run) => run.id));
    const ended = items.filter((run) => before.has(run.id) && before.get(run.id) !== run.status && isRunOver(run));
    const said =
      ended.length === 1
        ? t("runs.list_v1.updated_one", { name: nameOf(ended[0]), status: t(`runs.status.${ended[0].status}`) })
        : ended.length > 1
          ? t("runs.list_v1.updated_many", { count: ended.length })
          : "";
    if (fresh.size > 0 || said) setChanges((prev) => ({ fresh: fresh.size > 0 ? fresh : prev.fresh, said: said || prev.said }));
    // `key` stands for the items' ids and statuses; `nameOf` and `t` are read at the moment of the change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return changes;
}
