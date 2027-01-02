// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **This run's usage, and the total of its run tree** (design 6.6; M09: a tree's total is the sum
 * over the run and its children, computed, never stored on a run).
 *
 * The numbers are the tokens the engines reported (`run.engine.finished`'s `usage`, M07 `Usage`), or,
 * for a run whose engine never finished (its box stopped), the sum of its model calls' own counts, said
 * as such (`usageOf`, oaf-ui#144 N3); an ended run with neither says "Not reported", not "yet". The
 * usage of record is the provider broker's (ADR 0001 rule 7), which oaf-api does not serve per run yet
 * (M04 `get_run_spend` has no public route); the panel says the figures are the engines' own, and a
 * run whose engine did not know its tokens is counted and named rather than read as zero.
 *
 * The tree is walked with `listRuns?parent_run_id=`, breadth first, following each list's cursor, up
 * to `MAX_TREE` runs: a total that stopped early says so instead of passing for complete. While this
 * run or any run under it has not ended, the total is read again at the run view's pace. Each run's events are read in
 * full (`readWholeRun`); an ended child's usage is read once and kept by its id (only once every page was read: a read
 * that failed or was dropped keeps nothing), so a poll pages only the runs still live (review #287 P2-1). The query's
 * abort signal goes with every request, so a poll that is dropped stops reading.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId } from "react";
import { useApi } from "../../api/react";
import { readWholeRun } from "../../api/runEvents";
import { isRunOver, type RunEvent, type RunSummary } from "../../api/runs";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { addTokens, usageOf, type Tokens } from "./trace";

addCatalogue(runsScreenWords);

/** The most runs a tree total reads. */
export const MAX_TREE = 50;
/** One page of `listRuns?parent_run_id=` (the kernel allows 1..200). */
export const CHILD_PAGE = 50;

interface Total {
  input: number;
  output: number;
  cached: number;
  /** Runs whose engine reported `unknown`, or reported nothing yet. */
  unknown: number;
  runs: number;
  /** Runs in the tree that have not ended: while any has, the total keeps refreshing. */
  running: number;
  truncated: boolean;
}

export function UsageTotals({
  runId,
  events,
  over,
  pollMs,
  maxTree = MAX_TREE,
  pageSize = CHILD_PAGE,
}: {
  runId: string;
  events: readonly RunEvent[];
  over: boolean;
  pollMs: number;
  maxTree?: number;
  pageSize?: number;
}) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const queryClient = useQueryClient();
  const usage = usageOf(events);
  const own = usage?.tokens ?? null;
  const tree = useQuery<Total>({
    queryKey: ["run-tree-usage", runId],
    retry: false,
    // A moving total while anything in the tree is still running, at the run view's own pace; it
    // stops once this run and every run under it have ended (or a read was refused).
    refetchInterval: (query) => (query.state.status !== "error" && (!over || (query.state.data?.running ?? 0) > 0) ? pollMs : false),
    queryFn: async ({ signal }): Promise<Total> => {
      // An ended child's usage, kept by its id once every page was read. It is read under its own query and signal;
      // when this poll is dropped, that read is cancelled too, and a cancelled or failed read keeps nothing.
      const endedUsage = async (childId: string, read: (stop: AbortSignal) => Promise<Tokens | null>) => {
        const queryKey = ["run-ended-usage", childId];
        const cancel = () => void queryClient.cancelQueries({ queryKey });
        signal.addEventListener("abort", cancel, { once: true });
        try {
          return await queryClient.fetchQuery<Tokens | null>({ queryKey, staleTime: Infinity, retry: false, queryFn: ({ signal: own }) => read(own) });
        } finally {
          signal.removeEventListener("abort", cancel);
        }
      };
      const total: Total = { input: 0, output: 0, cached: 0, unknown: 0, runs: 0, running: 0, truncated: false };
      // Every child of `parent`, following `next_cursor`, but never more than the budget left: a page
      // beyond it marks the total truncated instead of being read.
      const children = async (parent: string, budget: number): Promise<RunSummary[]> => {
        const found: RunSummary[] = [];
        let cursor: string | undefined;
        do {
          const { data, error } = await client.GET("/v1/runs", { params: { query: { parent_run_id: parent, limit: pageSize, cursor } }, signal });
          if (!data) throw error;
          found.push(...data.items);
          cursor = data.next_cursor ?? undefined;
          // Over budget with more pages to come: stop reading, and say the total is partial.
          if (found.length >= budget && cursor !== undefined) {
            total.truncated = true;
            break;
          }
        } while (cursor !== undefined);
        if (found.length > budget) total.truncated = true;
        return found.slice(0, Math.max(budget, 0));
      };
      const queue: RunSummary[] = await children(runId, maxTree);
      while (queue.length > 0) {
        const child = queue.shift()!;
        total.runs += 1;
        if (!isRunOver(child)) total.running += 1;
        // Every page of the child: its engine's total comes last (review #286 P2). An ended child's never changes, so
        // it is read once and kept; a live one is read again on each poll (review #287 P2-1).
        const read = async (stop: AbortSignal): Promise<Tokens | null> => usageOf(await readWholeRun(client, child.id, stop))?.tokens ?? null;
        const tokens = isRunOver(child) ? await endedUsage(child.id, read) : await read(signal);
        if (tokens === null || tokens === "unknown") total.unknown += 1;
        else addTokens(total, tokens);
        queue.push(...(await children(child.id, maxTree - total.runs - queue.length)));
      }
      return total;
    },
  });

  const ownKnown = own !== null && own !== "unknown";
  const sum = tree.data
    ? {
        input: tree.data.input + (ownKnown ? own.input : 0),
        output: tree.data.output + (ownKnown ? own.output : 0),
        unknown: tree.data.unknown + (ownKnown ? 0 : 1),
      }
    : null;

  return (
    <section aria-labelledby={`${id}-usage`} className="grid gap-2" data-testid="run-usage">
      <h3 id={`${id}-usage`} className="text-sm font-semibold text-fg">
        {t("runs.trace.usage")}
      </h3>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
        <dt className="text-fg-muted">{t("runs.trace.usage_this_run")}</dt>
        <dd data-testid="run-usage-own">
          {own === null
            ? t(over ? "runs.trace.usage_none" : "runs.trace.usage_not_yet")
            : own === "unknown"
              ? t("runs.trace.usage_unknown")
              : t(usage?.from === "calls" ? "runs.trace.tokens_from_calls" : "runs.trace.tokens", { input: own.input, output: own.output })}
        </dd>
        {tree.data && tree.data.runs > 0 && sum && (
          <>
            <dt className="text-fg-muted">{t("runs.trace.usage_tree", { count: tree.data.runs + 1 })}</dt>
            <dd data-testid="run-usage-tree">
              {t("runs.trace.tokens", { input: sum.input, output: sum.output })}
              {sum.unknown > 0 && <span className="text-fg-muted"> {t("runs.trace.usage_some_unknown", { count: sum.unknown })}</span>}
              {tree.data.truncated && (
                <span className="text-fg-muted" data-testid="run-usage-truncated">
                  {" "}
                  {t("runs.trace.usage_truncated", { max: maxTree })}
                </span>
              )}
              {tree.data.running > 0 && <span className="text-fg-muted"> {t("runs.trace.usage_still_running", { count: tree.data.running })}</span>}
            </dd>
          </>
        )}
      </dl>
      <p className="text-xs text-fg-muted">{t("runs.trace.usage_note")}</p>
    </section>
  );
}
