// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What every screen that shows a pending action shares** (oaf-ui#137): its type, the cache key and page
 * size, the creator rule, and its state in one word. Kept apart from the Needs you inbox and an action's
 * page so the run card, the Runs header and the approval link page, which load with the app, do not
 * bring those two screens into the first load: the inbox and the page are lazy routes.
 */
import { Ban, CircleCheck, CircleMinus, ClockAlert, Hand, type LucideIcon } from "lucide-react";
import type { Me } from "../../api/react";
import type { Run } from "../../api/runs";
import type { components } from "../../api/schema";
import { Badge, type BadgeTone } from "../../ds/patterns/Badge";
import { StatusBadge } from "../../ds/patterns/StatusBadge";
import { useT } from "../../i18n";

export type PendingAction = components["schemas"]["PendingAction"];
type PendingStatus = PendingAction["status"];

/** A screenful; `listPendingActions` allows 1..200. */
export const PENDING_PAGE = 25;
export const PENDING_KEY = ["pending-actions"] as const;

const PERSON_KINDS = new Set<PendingAction["created_by_kind"]>(["session", "api_key", "delegation"]);

/** Whether `me` created this action themselves, which is what `pending_action.self_answer` refuses. */
export function isOwnAction(action: PendingAction, me: Pick<Me, "user_id">): boolean {
  return PERSON_KINDS.has(action.created_by_kind) && action.created_by_subject === me.user_id;
}

/**
 * Where a run is shown on its workflow's or agent's diagram: the page's Runs tab with the run picked
 * (`?tab=runs&run=<id>`, canvas-design section 3). Null for a run of anything else.
 */
export function runOnDiagramPath(run: Pick<Run, "id" | "definition"> | undefined): string | null {
  if (!run) return null;
  const { kind, id } = run.definition;
  const page = kind === "workflow" ? "workflows" : kind === "agent" ? "agents" : null;
  if (page === null) return null;
  return `/${page}/${encodeURIComponent(id)}?tab=runs&run=${encodeURIComponent(run.id)}`;
}

/**
 * Where "Open its run" goes (oaf-ui#139): a workflow run opens on the canvas of its workflow once it is
 * known the person may open it (`mayOpenIt` is a known yes, never a guess); any other run opens the run
 * page. `canvas` says which of the two words to show.
 */
export function heldRunLink(run: Run | undefined, runId: string, mayOpenIt: boolean): { href: string; canvas: boolean } {
  const onCanvas = run?.definition.kind === "workflow" && mayOpenIt ? runOnDiagramPath(run) : null;
  return onCanvas !== null ? { href: onCanvas, canvas: true } : { href: `/runs/${encodeURIComponent(runId)}`, canvas: false };
}

/** An answered state's tone and icon; an open request is the run state "Needs you" (`StatusBadge`). */
export const ANSWERED_BADGE: Record<Exclude<PendingStatus, "open">, { tone: BadgeTone; icon: LucideIcon }> = {
  approved: { tone: "ok", icon: CircleCheck },
  rejected: { tone: "neutral", icon: Ban },
  expired: { tone: "warning", icon: ClockAlert },
  cancelled: { tone: "neutral", icon: CircleMinus },
};

/**
 * A request's state in one word, the same everywhere: "Needs you" with the hand while it is open (the
 * run state of a run waiting on it, in the same colours), then Approved, Rejected, Expired or Cancelled.
 */
export function PendingStatusBadge({ status }: { status: PendingStatus }) {
  const t = useT();
  // Open is the DS's own "Needs you" (`ds.needs_you`), the solid pill with its slow ring until seen.
  const label = status === "open" ? t("ds.needs_you") : t(`runs.pending.status.${status}`);
  if (status === "open")
    return (
      <span data-pending-status={status} className="inline-flex">
        <StatusBadge state="waiting_for_person" icon={Hand} label={label} />
      </span>
    );
  const { tone, icon } = ANSWERED_BADGE[status];
  return (
    <Badge data-pending-status={status} tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}
