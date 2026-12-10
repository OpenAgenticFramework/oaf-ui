// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Whether a model is likely too small to build workflows and agents with, and which one to suggest.
 *
 * Measured on a real case (an RSS feed classified daily): small models wired steps wrong, said they
 * had asked for approvals they never asked for, and looped, while a larger model built it first try.
 * The agents the assistant builds can still run on a small model; only the builder needs a large one.
 *
 * The recommended list is data, in `recommendedBuilderModels.ts`; selectors mark its models.
 *
 * **The rule is here and only here, and it only warns.** A name in `RECOMMENDED_BUILDER_MODELS` is
 * never small. Otherwise a name is small when one of its parts (split on `-`, `_`, `.`, `/`, `:`) is
 * a size marker in `SMALL_MARKERS`, or a parameter count of 14b or less (`8b`, `3.8b`). A miss either
 * way costs a warning shown or not shown, never a choice taken away.
 */

import { RECOMMENDED_BUILDER_MODELS } from "./recommendedBuilderModels";

export { RECOMMENDED_BUILDER_MODELS };

const SMALL_MARKERS = new Set(["mini", "nano", "small", "lite", "tiny", "haiku"]);
const MAX_SMALL_BILLIONS = 14;

/** A name without its vendor prefix, lower case, dots as dashes: `anthropic/x-5.5` and `x-5-5` meet. */
const bare = (name: string) => (name.split("/").pop() ?? name).toLowerCase().replace(/\./g, "-");

/** Whether two names are the same model, with or without a vendor prefix. */
export const sameModel = (a: string, b: string) => bare(a) === bare(b);

export function isRecommendedBuilderModel(name: string): boolean {
  return RECOMMENDED_BUILDER_MODELS.some((r) => sameModel(r, name));
}

export function isLikelySmallModel(name: string): boolean {
  if (isRecommendedBuilderModel(name)) return false;
  const lower = name.toLowerCase();
  const parts = lower.split(/[-_./:]/);
  if (parts.some((p) => SMALL_MARKERS.has(p))) return true;
  // A parameter count is matched on the whole name, so "3.8b" survives the split on dots. An `e`
  // before it is an effective count (Gemma's `e2b`, `e4b`), as small as the plain one.
  for (const m of lower.matchAll(/(?:^|[-_/:])e?(\d+(?:\.\d+)?)b(?=$|[-_./:])/g)) if (Number(m[1]) <= MAX_SMALL_BILLIONS) return true;
  return false;
}
