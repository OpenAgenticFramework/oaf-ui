// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Models recommended for building workflows and agents with the assistant, as OpenRouter names them.
 *
 * **Only models measured on real building runs go here**, not models that merely look large: the
 * first was measured building an RSS-classify-publish workflow correctly first try, where small
 * models wired steps wrong and looped. More are added as model comparisons are run. The first entry
 * is the one suggested and named in the warning.
 */
export const RECOMMENDED_BUILDER_MODELS: readonly string[] = ["anthropic/claude-sonnet-5.5"];
