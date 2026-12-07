// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Changing a published agent or workflow** (OpenAgenticFramework#597): a published target has a
 * writable draft, the draft of its next version, and the live version keeps serving until that
 * draft is published (version N+1) or another retained version is made live (roll back).
 *
 * `Agent` and `Workflow` gain three fields for it (`LiveVersionFields`, from `openapi/pending.json`
 * until the pin carries them): `first_published_at`, `last_live_version` and
 * `unpublished_changes`. They are read as optional: an API without them reads as "no unpublished
 * changes".
 */
import type { components } from "./schema.pending";

export type LiveVersionFields = components["schemas"]["LiveVersionFields"];

/** Whether the target is published and its draft differs from the live version. */
export function hasUnpublishedChanges(target: { state: string } & Partial<LiveVersionFields>): boolean {
  return target.state === "published" && target.unpublished_changes === true;
}
