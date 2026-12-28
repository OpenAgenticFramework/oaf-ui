// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Changing a published agent or workflow** (OpenAgenticFramework#597): a published target has a
 * writable draft, the draft of its next version, and the live version keeps serving until that
 * draft is published (version N+1) or another retained version is made live (roll back).
 *
 * `Agent` and `Workflow` carry three fields for it (`LiveVersionFields`, from the published
 * document): `first_published_at`, `last_live_version` and `unpublished_changes`. They are read as optional: an API without them reads as "no unpublished
 * changes".
 */
import type { components } from "./schema";

export type LiveVersionFields = Pick<
  components["schemas"]["Workflow"],
  "first_published_at" | "last_live_version" | "unpublished_changes"
>;

/** Whether the target is published and its draft differs from the live version. */
export function hasUnpublishedChanges(target: { state: string } & Partial<LiveVersionFields>): boolean {
  return target.state === "published" && target.unpublished_changes === true;
}

/**
 * Whether the target is a true draft: never published. A stopped agent or workflow reads `state: "draft"`
 * too (a stop sets the state back to draft and clears the live version), but it was published, keeps its
 * versions and is deleted, never discarded as a draft.
 */
export function isNeverPublished(target: { state: string } & Partial<LiveVersionFields>): boolean {
  return target.state === "draft" && target.first_published_at == null && target.last_live_version == null;
}
