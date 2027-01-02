// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Publish asks once, for a workflow too** (oaf-ui#155; as the agent page's `PublishDialog`, oaf-ui#145):
 * Publish opens this short step, which says what changes for the people who run the workflow and is
 * confirmed once. A confirmation, the kind of dialog decision 20 keeps (no run, trace or diagram in it).
 *
 * - **What it says**: a first publish makes version 1; a next one makes a new version while Published vN
 *   keeps running until it is confirmed; one after Unpublish makes a new version (its versions are kept, so it
 *   is not version 1). The number is only said once the service answers (it picks it).
 * - **For people who run it**: its triggers start the new version (publish arms one per trigger step of
 *   the draft) and runs already going finish on the version they started on (runs are pinned to theirs).
 * - **Changes since Published vN**: the draft on screen read against the live version (`workflowChanges`).
 * - **What it can do outside OAF**: what the builder's publish card lists (`externalEffects`).
 * - **Agents in its steps**: a step runs its agent's published version, so an agent with unpublished
 *   changes is named with the version that runs; an agent never published holds Publish off, with what
 *   fixes it (publish refuses it, `workflow.reference_not_published`).
 * - **A publish the tests gate** (`last_test`, OpenAgenticFramework#628) opens straight on the reason it
 *   needs and **Publish anyway**; a refusal for failing tests turns the step into the same reason. Any
 *   other refusal is shown here and the step stays open.
 *
 * Focus (user decision on #155, HIG `alerts.md`): it opens on Publish, so Enter confirms what the person
 * chose; on the reason when one is needed; on Cancel while Publish is held off. Cancel and Esc give focus
 * back to the Publish that opened it (the caller's `onClose`). Below 600 px it is a bottom sheet.
 */
import { useQuery } from "@tanstack/react-query";
import { Rocket, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ApiErrorBody } from "../../api/errors";
import { hasUnpublishedChanges, isNeverPublished } from "../../api/liveVersion";
import { useApi } from "../../api/react";
import { AgentRobotAvatar } from "../../ds/avatar";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { Button } from "../../ds/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field } from "../../ds/components/form";
import { Textarea } from "../../ds/components/input";
import { ActionLink } from "../../ds/patterns/ActionLink";
import { ActivityLine } from "../m06/ActivityLine";
import { Banner } from "../../ds/patterns/Banner";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import publishStepWords from "../../i18n/lazy/publishStep.json";
import workflowBuilderWords from "../../i18n/lazy/workflowBuilder.json";
import workflowCanvasWords from "../../i18n/lazy/workflowCanvas.json";
import workflowPageWords from "../../i18n/lazy/workflowPage.json";
import assistantScreenWords from "../../i18n/lazy/assistantScreen.json";
import workflowsScreenWords from "../../i18n/lazy/workflowsScreen.json";
import { connectionsQuery } from "../m05/data";
import { useTools } from "../m06/catalogue";
import { readablePicture, readableSeed, useReadable } from "../m09/readable";
import { externalEffects } from "../m15/externalEffects";
import { words } from "../m15/changeDiffModel";
import { agentIdsOf, UnpublishedAgents } from "./UnpublishedAgents";
import { useWorkflowVersion } from "./versionView";
import { WorkflowRefusal } from "./WorkflowRefusal";
import { workflowChanges, type WorkflowChanges } from "./workflowChanges";
import { ROW_KINDS } from "./WorkflowTriggers";
import type { Workflow } from "./workflows";

addCatalogue(publishStepWords);
addCatalogue(workflowBuilderWords);
addCatalogue(workflowCanvasWords);
addCatalogue(workflowPageWords);
addCatalogue(assistantScreenWords);
addCatalogue(workflowsScreenWords);

/** The service's bound on `override_failing_tests.reason`. */
export const OVERRIDE_REASON_MAX = 500;

/** Below 600 px the dialog sits at the bottom, full width (as `CreateDialog`); its footer is the one below. */
const SHEET_ON_PHONE =
  "max-tablet:top-auto max-tablet:bottom-0 max-tablet:left-0 max-tablet:w-full max-tablet:max-w-none max-tablet:translate-x-0 max-tablet:translate-y-0 max-tablet:rounded-b-none max-tablet:pb-0";
/**
 * On a phone the body scrolls under a footer that stays put (the approved mockup, review P2-2): Publish and
 * Cancel are always in reach, above the home indicator, however long the step is. A neutral divider only.
 */
const FOOTER_ON_PHONE =
  "max-tablet:sticky max-tablet:bottom-0 max-tablet:-mx-6 max-tablet:border-t max-tablet:border-border max-tablet:bg-surface max-tablet:px-6 max-tablet:pt-3 max-tablet:pb-[max(var(--oaf-space-inset-lg),env(safe-area-inset-bottom))]";

export default function WorkflowPublishDialog({
  workflow,
  graph,
  gate,
  failing,
  gated = false,
  error,
  busy,
  onConfirm,
  onOverride,
  onClose,
  onClosed,
}: {
  workflow: Workflow;
  /** The draft on screen: what is published. */
  graph: WorkflowGraph;
  /** Why publish would refuse this draft for its tests (`testGateOf`), or `null`. */
  gate: { reason: "last_test_failed" | "no_passing_test"; runId?: string } | null;
  /** A reason is needed: the gate above, or a refusal for failing tests. */
  failing: boolean;
  /** Publish answered that no test of this draft passed (`workflow.test_not_passed`): the reason says so. */
  gated?: boolean;
  /** The last refusal, shown here. */
  error: ApiErrorBody | null;
  busy: boolean;
  onConfirm(): void;
  onOverride(reason: string): void;
  onClose(): void;
  /** Once the step is gone and its focus trap has let go: where the focus goes now (the caller's opener). */
  onClosed?(): void;
}) {
  const t = useT();
  const bodyId = useId();
  const readable = useReadable();
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const confirm = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const reasonField = useRef<HTMLTextAreaElement>(null);

  const stepAgents = agentIdsOf(graph);
  const neverPublished = readable ? stepAgents.filter((id) => readable.unpublishedAgents.has(id)) : [];
  const heldOff = neverPublished.length > 0;
  const live = workflow.state === "published" ? (workflow.published_version ?? null) : null;

  // A refusal for failing tests arrives with the step open: the reason it asks for takes the focus.
  useEffect(() => {
    if (failing) reasonField.current?.focus();
  }, [failing]);
  // The step's agents are read after it opens: a Publish they hold off loses the focus, which goes to the step itself,
  // never to Cancel (oaf-ui#437, HIG `alerts.md`: Cancel is not the default button); the notice is then next in reach.
  useEffect(() => {
    const at = document.activeElement;
    if (heldOff && (at === confirm.current || at === document.body || at === null)) dialog.current?.focus();
  }, [heldOff]);

  const override = () => {
    setTried(true);
    if (reason.trim() !== "") onOverride(reason.trim());
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        ref={dialog}
        data-testid="workflow-publish-step"
        className={SHEET_ON_PHONE}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (failing ? reasonField : heldOff ? dialog : confirm).current?.focus();
        }}
        onCloseAutoFocus={(e) => {
          if (!onClosed) return;
          e.preventDefault();
          onClosed();
        }}
      >
        <DialogTitle>{t("workflowPage.publish_step.title", { name: workflow.name })}</DialogTitle>
        <DialogDescription>
          {live !== null
            ? t("workflowPage.publish_step.next", { version: live })
            : isNeverPublished(workflow)
              ? t("workflowPage.publish_step.first")
              : // Unpublished: it was live and keeps its versions, so the service numbers the next one after them.
                t("workflowPage.publish_step.again")}
        </DialogDescription>
        {error && <WorkflowRefusal error={error} />}
        {/* What holds Publish off comes first: the reason the button points at. */}
        {neverPublished.length > 0 && <UnpublishedAgents graph={graph} publishing bodyId={bodyId} />}
        {failing && (
          <div className="grid gap-3">
            {gate && (
              <Banner tone="warning" icon={TriangleAlert} data-testid="publish-step-gate" title={gate.reason === "last_test_failed" ? t("workflows.tests.gate_failed") : t("workflows.tests.gate_none")}>
                {gate.runId && (
                  <ActionLink href={`/runs/${encodeURIComponent(gate.runId)}`} className="w-fit font-medium underline">
                    {t("workflows.tests.see_run")}
                  </ActionLink>
                )}
              </Banner>
            )}
            <Field
              // A test known to have failed asks the failing-tests question, as the agent does; only no passing test at all
              // (none recorded, or the service's `workflow.test_not_passed`) asks its own.
              label={gate?.reason === "no_passing_test" || (gated && gate?.reason !== "last_test_failed") ? t("workflows.tests.override_reason_gate") : t("workflows.tests.override_reason")}
              description={t("workflows.tests.override_hint")}
              error={tried && reason.trim() === "" ? t("workflows.tests.override_required") : undefined}
              announceError
            >
              {(p) => <Textarea {...p} ref={reasonField} rows={3} maxLength={OVERRIDE_REASON_MAX} required value={reason} onChange={(e) => setReason(e.target.value)} />}
            </Field>
          </div>
        )}
        <ForPeopleWhoRunIt graph={graph} live={live} />
        {live !== null && <ChangesSince workflow={workflow} graph={graph} live={live} />}
        <OutsideOaf graph={graph} />
        <PinnedAgents ids={stepAgents} />
        <DialogFooter className={FOOTER_ON_PHONE} data-testid="publish-step-footer">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {t("ds.cancel")}
          </Button>
          {failing ? (
            <Button onClick={override} busy={busy} busyLabel={t("ds.busy.publishing")} disabled={heldOff} aria-describedby={heldOff ? bodyId : undefined}>
              <Rocket aria-hidden />
              {t("workflows.tests.publish_anyway")}
            </Button>
          ) : (
            <Button ref={confirm} onClick={onConfirm} busy={busy} busyLabel={t("ds.busy.publishing")} disabled={heldOff} aria-describedby={heldOff ? bodyId : undefined}>
              <Rocket aria-hidden />
              {t("agents.publish_step.confirm")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const HEADING = "text-sm font-semibold";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-1" aria-labelledby={id}>
      <h3 id={id} className={HEADING}>
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * Its triggers start the new version: publish arms one per trigger step of what it freezes (a webhook, a
 * schedule, a watcher, an email), so they are counted from the draft. Runs going finish on theirs.
 */
function ForPeopleWhoRunIt({ graph, live }: { graph: WorkflowGraph; live: number | null }) {
  const t = useT();
  const id = useId();
  const count = graph.nodes.filter((n) => ROW_KINDS.has(n.kind.slug)).length;
  if (count === 0 && live === null) return null;
  return (
    <Section id={id} title={t("workflowPage.publish_step.running")}>
      <ul className="grid list-disc gap-1 pl-5 text-sm" data-testid="publish-step-running">
        {count > 0 && <li>{t("workflowPage.publish_step.triggers", { count })}</li>}
        {live !== null && <li>{t("workflowPage.publish_step.in_flight", { version: live })}</li>}
      </ul>
    </Section>
  );
}

/** The steps added, changed and removed since the live version, and the connections that moved. */
function ChangesSince({ workflow, graph, live }: { workflow: Workflow; graph: WorkflowGraph; live: number }) {
  const t = useT();
  const { i18n } = useTranslation();
  const id = useId();
  const version = useWorkflowVersion(workflow.id, live);
  const frozen = version.data?.frozen as unknown as WorkflowGraph | undefined;
  const changes: WorkflowChanges | null = frozen ? workflowChanges(frozen, graph) : null;
  const kind = (slug: string) => (i18n.exists(`node_kind.${slug}`) ? t(`node_kind.${slug}`) : slug);
  const lines: string[] = [];
  if (changes) {
    for (const n of changes.added) lines.push(t("assistant.change.step_added", { name: words(n.id), kind: kind(n.kind.slug) }));
    for (const n of changes.changed) lines.push(t("assistant.change.step_changed_plain", { name: words(n.id), kind: kind(n.kind.slug) }));
    for (const n of changes.removed) lines.push(t("assistant.change.step_removed", { name: words(n.id), kind: kind(n.kind.slug) }));
    const moved = changes.connected.length + changes.disconnected.length;
    if (moved > 0) lines.push(t("workflowPage.publish_step.connection_changes", { count: moved }));
  }
  return (
    <Section id={id} title={t("agents.publish_step.changes", { version: live })}>
      {version.isPending ? (
        <ActivityLine gerund={false} className="text-sm">
          {t("agents.publish_step.changes_loading")}
        </ActivityLine>
      ) : version.isError ? (
        <p className="text-sm text-fg-muted">{t("agents.publish_step.changes_unread")}</p>
      ) : lines.length > 0 ? (
        <ul className="grid list-disc gap-1 pl-5 text-sm break-words" data-testid="publish-step-changes">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : (
        hasUnpublishedChanges(workflow) && <p className="text-sm text-fg-muted">{t("agents.publish_step.changes_unnamed", { version: live })}</p>
      )}
    </Section>
  );
}

/** What the published workflow may do outside OAF, as the builder's publish card says it. */
function OutsideOaf({ graph }: { graph: WorkflowGraph }) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const tools = useTools(true);
  const connections = useQuery(connectionsQuery(client));
  const effects = externalEffects(
    graph,
    {
      connections: new Map((connections.data ?? []).map((c) => [c.id, c.name])),
      tools: new Map((tools.data ?? []).map((x) => [x.tool_id, { name: x.name, effect: x.effect }])),
    },
    t,
  );
  return (
    <Section id={id} title={t("workflowPage.publish_step.outside")}>
      {effects.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("workflowPage.publish_step.outside_none")}</p>
      ) : (
        <ul className="grid list-disc gap-1 pl-5 text-sm break-words" data-testid="publish-step-outside">
          {effects.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** A step's agent with unpublished changes: the version that runs, its avatar before its name. */
function PinnedAgents({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const id = useId();
  const readable = useReadable();
  if (!readable) return null;
  const pinned = ids.filter((agentId) => readable.agentsWithChanges.has(agentId));
  if (pinned.length === 0) return null;
  return (
    <Section id={id} title={t("workflowPage.publish_step.agents")}>
      <ul className="grid gap-1 text-sm" data-testid="publish-step-agents">
        {pinned.map((agentId) => (
          <li key={agentId} className="flex items-start gap-inline-sm">
            <AgentRobotAvatar agentId={agentId} robotSeed={readableSeed(readable, agentId)} pictureFileId={readablePicture(readable, agentId)} size={20} className="shrink-0" />
            <span className="min-w-0 break-words">{t("workflowPage.publish_step.agent_pinned", { name: readable.agents.get(agentId) ?? agentId, version: readable.agentsWithChanges.get(agentId) })}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}
