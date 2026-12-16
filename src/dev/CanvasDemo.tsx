// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `?canvas` (edit), `?canvas=readonly`, `?canvas=run`, `?canvas=empty`, `?canvas=duplicates` (two steps
 * named `triage`), `?canvas=click` (edit, as the workflow page hosts it: one click on a step or a
 * connection opens it through `onNodeClick` / `onEdgeClick`, and the opened step stays `selected`): the canvas and its outline over
 * one in-memory draft, as the workflow editor will host them. The graph the host holds is printed
 * below; what reached the source is `window.__oafDraft.saves`.
 */
import { useEffect, useMemo, useState } from "react";
import { Canvas, CanvasOutline, OutlineDisclosure, InMemoryDraft, useWorkflowDraft, type CanvasMode, type CanvasTarget, type WorkflowGraph } from "../ds/canvas";
import { CATALOGUE_V1, sampleDraft } from "../ds/canvas/fixtures";
import type { RunNodeState } from "../ds/patterns/StatusBadge";
import { useT } from "../i18n";

const RUN_STATES: Record<string, RunNodeState> = {
  webhook: "done",
  triage: "done",
  urgent: "running",
  approve: "waiting_for_person",
  reply: "skipped",
};

function startingGraph(variant: string): WorkflowGraph {
  if (variant === "empty") return { nodes: [], edges: [] };
  const g = sampleDraft();
  if (variant === "duplicates") g.nodes.push({ ...g.nodes[1], position: { x: 280, y: 160 } });
  return g;
}

export function CanvasDemo({ variant }: { variant: string }) {
  const mode: CanvasMode = variant === "readonly" ? "readonly" : variant === "run" ? "run" : "edit";
  const oneClick = variant === "click";
  const t = useT();
  const source = useMemo(() => new InMemoryDraft({ graph: startingGraph(variant), kinds: CATALOGUE_V1 }), [variant]);
  useEffect(() => {
    (window as unknown as { __oafDraft: InMemoryDraft }).__oafDraft = source;
  }, [source]);
  const draft = useWorkflowDraft(source, { saveDelayMs: 50 });
  const [opened, setOpened] = useState<CanvasTarget | null>(null);
  if (!draft.graph) return <p>{t("dev.canvas.loading")}</p>;
  const graph: WorkflowGraph = draft.graph;
  const shared = {
    graph,
    kinds: draft.kinds,
    mode,
    // Passed in every mode on purpose: the canvas and outline, not the host, must refuse edits
    // outside edit mode.
    onChange: draft.change,
    problems: draft.problems,
    states: mode === "run" ? RUN_STATES : undefined,
    onOpen: setOpened,
    label: t("dev.canvas.sample_name"),
  };
  const clicks = oneClick
    ? {
        onNodeClick: (id: string) => setOpened({ type: "node", id }),
        onEdgeClick: (index: number) => setOpened({ type: "edge", index }),
        selected: opened?.type === "node" ? opened.id : null,
      }
    : {};
  return (
    <div className="grid gap-6 p-4">
      <h1 className="text-lg font-semibold text-fg">{t("dev.canvas.title", { mode: t(`dev.canvas.mode.${mode}`) })}</h1>
      <div className="h-[480px]">
        <Canvas {...shared} {...clicks} />
      </div>
      {/* As the hosts do: closed behind its button in the editor, always shown in the run view. */}
      {mode === "run" ? <CanvasOutline {...shared} /> : <OutlineDisclosure {...shared} />}
      <p className="text-sm text-fg" data-testid="opened">
        {opened
          ? opened.type === "node"
            ? t("dev.canvas.opened_step", { name: opened.id })
            : t("dev.canvas.opened_connection", { index: opened.index })
          : t("dev.canvas.nothing_opened")}
      </p>
      <p className="text-sm text-fg" data-testid="save-status" data-status={draft.status}>
        {t(`dev.canvas.status.${draft.status}`)}
      </p>
      <pre tabIndex={0} aria-label={t("dev.canvas.draft")} className="overflow-auto rounded-md border border-border bg-surface p-2 text-xs text-fg" data-testid="draft">
        {JSON.stringify(graph)}
      </pre>
    </div>
  );
}
