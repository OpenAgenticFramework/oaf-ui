// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A published version, opened to be read** (test pass, WF-6; decision 20: no modal, it opens in the page).
 * The Versions tab's "View" opens a version in place of the current graph:
 *
 * - `OlderVersionStage`: on the stage, in place of the editable graph, **the version's graph as it was**
 *   (`getWorkflowVersion`), read-only (no edit controls, no Add step), under one banner that says which version it
 *   is (its number, "Older version" or "Live version", the date it was published and by whom) and holds the
 *   way back to the current version. The canvas and "View as list" are the page's own, drawn from the frozen
 *   steps and connections. The data still flows along the edges in the direction of the flow.
 * - `OlderVersionPanel`: in the Versions tab, above the list, **the version's settings** as they were, read-only,
 *   and the step opened on the canvas with its own settings, read-only.
 *
 * Nothing here touches the draft or the edit lock, and the Versions list keeps its own actions ("Make this
 * version live", "Move to the current release").
 */
import { History, Radio, Undo2 } from "lucide-react";
import { useMemo, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody } from "../../api/errors";
import { Button } from "../../ds/components/button";
import { Canvas, CanvasOutline, indexKinds, kindOf, type CanvasHandle, type NodeKind } from "../../ds/canvas";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { LoadingLabel, Skeleton } from "../../ds/patterns/Loading";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/versions.json";
import { pinnedGraphOf } from "../m09/recentRuns";
import { useMemberNames } from "../m06/catalogue";
import { NodePanel } from "./NodePanel";
import type { DraftSync } from "./samples";
import { useWorkflowVersion } from "./versionView";
import { WorkflowSettingsPanel } from "./WorkflowSettingsPanel";
import type { Workflow } from "./workflows";

addCatalogue(words);

type Owner = Pick<Workflow, "id" | "name" | "state" | "published_version">;

/** The live version, while one is live: only then is a version "the live one" and the others "older". */
function liveOf(workflow: Pick<Workflow, "state" | "published_version">): number | null {
  return workflow.state === "published" ? (workflow.published_version ?? null) : null;
}

/** The version's graph as the run page draws it, once read. */
function useFrozenGraph(frozen: { nodes: unknown; edges: unknown } | undefined): WorkflowGraph | null {
  return useMemo(() => (frozen ? pinnedGraphOf(frozen as Parameters<typeof pinnedGraphOf>[0]) : null), [frozen]);
}

export interface OlderVersionStageProps {
  workflow: Owner;
  version: number;
  kinds: readonly NodeKind[];
  /** The list view ("View as list", and the first view on a phone). */
  listView: boolean;
  canvasRef?: Ref<CanvasHandle>;
  /** The step opened on the canvas or the list. */
  onOpenStep(id: string): void;
  selected: string | null;
  /** The way back to the current version. */
  onBack(): void;
}

export function OlderVersionStage({ workflow, version, kinds, listView, canvasRef, onOpenStep, selected, onBack }: OlderVersionStageProps) {
  const t = useT();
  const { i18n } = useTranslation();
  const read = useWorkflowVersion(workflow.id, version);
  const names = useMemberNames(true);
  const graph = useFrozenGraph(read.data?.frozen);
  const isLive = liveOf(workflow) === version;
  const published = read.data;
  const shared = useMemo(
    () =>
      graph
        ? {
            graph,
            kinds,
            mode: "readonly" as const,
            onOpen: (target: { type: string; id?: string }) => {
              if (target.type === "node" && target.id) onOpenStep(target.id);
            },
            label: t("versions.canvas_label", { name: workflow.name, version }),
          }
        : null,
    // `onOpenStep` is the page's own setter: a new function each render must not redraw the graph.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graph, kinds, workflow.name, version, t],
  );
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const by = published ? (names.data?.get(published.published_by) ?? t("versions.a_member")) : null;

  return (
    <>
      <div className="oaf-wf-page__verline" role="group" aria-label={t("versions.reading")} data-testid="version-banner" data-version={version} data-older={isLive ? "false" : "true"}>
        {/* The marks say what the service has confirmed: a version it does not have gets only the error and the way back. */}
        {!read.isError && (
          <>
            {/* The live version is the one runs use: the success tone and its own icon, never colour alone. */}
            <Badge icon={isLive ? Radio : History} tone={isLive ? "ok" : "neutral"} data-testid="version-badge">
              {isLive ? t("versions.live_version") : t("versions.older_version")}
            </Badge>
            <span className="font-medium text-fg" data-testid="version-number">
              {t("versions.version_n", { version })}
            </span>
            {published && by && (
              <span data-testid="version-published">
                {t("versions.published_line", { by, date: date.format(new Date(published.published_at)) })}
              </span>
            )}
            <span data-testid="version-read-only">{t("versions.read_only_line")}</span>
          </>
        )}
        <Button size="sm" variant="secondary" onClick={onBack} data-testid="version-back">
          <Undo2 aria-hidden />
          {t("versions.back_to_current")}
        </Button>
      </div>
      {read.isError && (
        <div className="oaf-wf-page__list">
          <ApiErrorMessage error={asErrorBody(read.error)} />
        </div>
      )}
      {read.isPending && !read.isError && (
        <div className="oaf-wf-page__list grid gap-2" aria-busy="true" data-testid="version-loading">
          <LoadingLabel thing={t("versions.version_n", { version })} />
          <Skeleton className="h-48 w-full" />
        </div>
      )}
      {shared &&
        (listView ? (
          <div className="oaf-wf-page__list" data-testid="version-list">
            <CanvasOutline {...shared} />
          </div>
        ) : (
          <div className="oaf-wf-page__canvas" data-testid="version-canvas">
            <Canvas {...shared} onNodeClick={onOpenStep} selected={selected} ref={canvasRef} />
          </div>
        ))}
    </>
  );
}

export interface OlderVersionPanelProps {
  workflow: Owner;
  version: number;
  kinds: readonly NodeKind[];
  /** The step opened on the canvas, read in the panel with its settings. */
  step: string | null;
  onCloseStep(): void;
}

/** In the Versions tab, above the list: the version's settings, and the step opened, both read-only. */
export function OlderVersionPanel({ workflow, version, kinds, step, onCloseStep }: OlderVersionPanelProps) {
  const t = useT();
  const read = useWorkflowVersion(workflow.id, version);
  const frozen = read.data?.frozen;
  const index = useMemo(() => indexKinds(kinds), [kinds]);
  const node = step && frozen ? frozen.nodes.find((n) => n.id === step) : undefined;
  if (!frozen) return null;
  return (
    <div className="grid gap-4 border-b border-border pb-4" data-testid="version-details">
      <h2 className="text-base font-semibold">{t("versions.reading_n", { version })}</h2>
      {node && (
        <div className="oaf-wf-bare">
          <NodePanel
            node={node as never}
            kind={kindOf(index, node as never)}
            problems={[]}
            editable={false}
            onChange={() => undefined}
            onClose={onCloseStep}
          />
        </div>
      )}
      <div className="oaf-wf-bare">
        <WorkflowSettingsPanel workflow={{ id: workflow.id, settings: frozen.settings }} editable={false} sync={NO_SYNC} readOnlyNote={t("versions.settings_read_only", { version })} />
      </div>
    </div>
  );
}

/** Nothing is written from a version being read, so there is nothing to flush or read back. */
const NO_SYNC: DraftSync = { flush: async () => null, refresh: async () => undefined };
