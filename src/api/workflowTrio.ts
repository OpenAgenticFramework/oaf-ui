// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **`WorkflowSummary.trio`** (oaf-api#164, contract amendment OpenAgenticFramework#194), held here until oaf-ui syncs
 * its contract to the oaf-api commit that ships it. Until then the published document has no `trio`, so this file
 * states the field exactly as #164's `openapi/v1.json` does: `WorkflowTrio`, three required slugs from closed sets
 * (inline enums there too), and on `WorkflowSummary` an optional `trio` that may be null ("A client treats null as
 * absent"). It is the published version's trio while the workflow has one, its draft's otherwise; the API decides.
 *
 * **The contract sync** changes one line, `WorkflowSummary` below, to `components["schemas"]["WorkflowSummary"]`,
 * and deletes `PendingWorkflowTrio`. Everything else reads `WorkflowSummary` and `WorkflowTrio` from here.
 */
import type { components } from "./schema";

interface PendingWorkflowTrio {
  input: "manual" | "schedule" | "api" | "email" | "feed" | "event" | "form" | "chat" | "file" | "unclassified";
  process: "approval" | "agent" | "tool" | "decision" | "loop" | "wait" | "transform" | "unclassified";
  output: "notify" | "document" | "api" | "record" | "external" | "handoff" | "report" | "unclassified";
}

export type WorkflowSummary = components["schemas"]["WorkflowSummary"] & { trio?: PendingWorkflowTrio | null };

/** The three slugs of a workflow, read off the summary so they follow the contract sync. */
export type WorkflowTrio = NonNullable<WorkflowSummary["trio"]>;
