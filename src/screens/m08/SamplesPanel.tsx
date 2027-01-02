// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Pinned samples of a step** (Phase 4 Task 6b): a step's output kept from a past run, so its mapping
 * can be built and checked against real fields without running the workflow again.
 *
 * - **Pin from the last run** (`pinSampleData` with the run and the step). A summary-only run keeps
 *   no data (P4S-14), so nothing is offered for it, and the panel says why; a step that produced
 *   nothing in that run has nothing to pin either.
 * - **Unpin** (`unpinSampleData`) and **Make a test** (`createWorkflowTestFromSample`): one click,
 *   the source run's input becomes the test's input and the sample's items its exact-fields
 *   assertions on this step (the service builds it). Making a test writes the draft, so it is offered
 *   only while this person holds the edit lock.
 *
 * Pinning and unpinning are `workflow.edit` (the service decides every call). Every write goes through
 * the editor's `sync`: a pending draft save first, the workflow read again after (making a test moves
 * the draft revision, and the next draft save must name the new one). A refusal, or a request that
 * never got an answer, is shown in the panel.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, FlaskConical, Pin, PinOff } from "lucide-react";
import { useId, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { Button } from "../../ds/components/button";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { dataKept, nodeOutputItems, samplesKey, useLastRun, useSamples, workflowTestsKey, type DraftSync, type PinnedSample } from "./samples";
import { workflowKey } from "./workflows";

addCatalogue(workflowsScreenWords);

export function SamplesPanel({
  workflowId,
  nodeId,
  canPin,
  canMakeTest,
  sync: given,
}: {
  workflowId: string;
  nodeId: string;
  canPin: boolean;
  canMakeTest: boolean;
  sync?: DraftSync;
}) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const queryClient = useQueryClient();
  const samples = useSamples(workflowId);
  const lastRun = useLastRun(workflowId);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const sync: DraftSync = given ?? { flush: async () => 0, refresh: () => queryClient.invalidateQueries({ queryKey: workflowKey(workflowId) }) };
  /** Runs `write` after the pending save; reads the workflow again after it; shows what went wrong. */
  const guarded = async (write: () => Promise<void>) => {
    setError(null);
    try {
      if ((await sync.flush()) === null) return; // the draft's own status says why the save was refused
      await write();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      await sync.refresh().catch(() => undefined);
    }
  };
  const mine = (samples.data ?? []).filter((s) => s.node_id === nodeId);
  const last = lastRun.data?.last ?? null;
  const run = last?.run ?? null;
  const kept = run !== null && dataKept(run);
  const output = last && kept ? nodeOutputItems(last.steps, nodeId) : null;

  const pin = useMutation({
    mutationFn: () =>
      guarded(async () => {
        const { data, error: refused } = await client.POST("/v1/workflows/{workflow_id}/samples", { params: { path: { workflow_id: workflowId } }, body: { run_id: run!.id, node_id: nodeId } });
        if (!data) throw refused;
        await queryClient.invalidateQueries({ queryKey: samplesKey(workflowId) });
      }),
  });
  const unpin = (sample: PinnedSample) =>
    guarded(async () => {
      const { error: refused, response } = await client.DELETE("/v1/workflows/{workflow_id}/samples/{sample_id}", { params: { path: { workflow_id: workflowId, sample_id: sample.id } } });
      if (!response.ok) throw refused;
      await queryClient.invalidateQueries({ queryKey: samplesKey(workflowId) });
    });
  const makeTest = (sample: PinnedSample) => {
    setMade(null);
    return guarded(async () => {
      const { data, error: refused } = await client.POST("/v1/workflows/{workflow_id}/samples/{sample_id}/to-test", {
        params: { path: { workflow_id: workflowId, sample_id: sample.id } },
        body: {},
      });
      if (!data) throw refused;
      setMade(data.name);
      await queryClient.invalidateQueries({ queryKey: workflowTestsKey(workflowId) });
    });
  };

  return (
    <section aria-labelledby={`${id}-title`} className="grid content-start gap-3 rounded-lg border border-border bg-surface p-4" data-testid="samples-panel">
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t("workflows.samples.title", { step: nodeId })}
      </h2>
      <p className="text-sm text-fg-muted">{t("workflows.samples.intro")}</p>
      {samples.isError && <ApiErrorMessage error={asErrorBody(samples.error)} />}
      {lastRun.isError && <ApiErrorMessage error={asErrorBody(lastRun.error)} />}
      {error && <ApiErrorMessage error={error} />}
      {made && (
        <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-fg" data-tone="success">
          <DrawIcon icon={CircleCheck} className="size-4 shrink-0 text-success" />
          {t("workflows.samples.test_made", { name: made })}
        </p>
      )}

      {lastRun.isSuccess && (
        <div className="grid gap-2" data-testid="pin-from-run">
          {run === null ? (
            <p className="text-sm text-fg-muted">{t(lastRun.data.notFoundYet ? "workflows.samples.run_not_found_yet" : "workflows.samples.no_run")}</p>
          ) : !kept ? (
            <p className="text-sm text-fg-muted">{t("workflows.samples.summary_only")}</p>
          ) : output === null ? (
            <p className="text-sm text-fg-muted">{t("workflows.samples.no_output", { step: nodeId })}</p>
          ) : canPin ? (
            <Button variant="secondary" size="sm" className="w-fit" onClick={() => pin.mutate()} busy={pin.isPending} busyLabel={t("ds.busy.saving")}>
              <Pin aria-hidden />
              {t("workflows.samples.pin", { count: output.length })}
            </Button>
          ) : null}
        </div>
      )}

      {samples.isSuccess && mine.length === 0 && <p className="text-sm text-fg-muted">{t("workflows.samples.empty")}</p>}
      {mine.length > 0 && (
        <ul className="grid gap-2" aria-label={t("workflows.samples.list", { step: nodeId })}>
          {mine.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2 text-sm" data-testid="pinned-sample">
              <span className="min-w-0 flex-1">
                {t("workflows.samples.row", { count: s.item_count, run: s.source_run_id })}
                {s.items === null && <span className="block text-xs text-fg-muted">{t("workflows.samples.in_file")}</span>}
              </span>
              {canMakeTest && (
                <Button variant="secondary" size="sm" onClick={() => void makeTest(s)}>
                  <FlaskConical aria-hidden />
                  {t("workflows.samples.make_test")}
                </Button>
              )}
              {canPin && (
                <Button variant="ghost" size="sm" aria-label={t("workflows.samples.unpin_named", { run: s.source_run_id })} onClick={() => void unpin(s)}>
                  <PinOff aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
