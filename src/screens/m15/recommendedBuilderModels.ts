// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Models recommended for building workflows and agents with the assistant, as OpenRouter names them.
 *
 * **Only models measured on real building runs go here**, not models that merely look large. Each
 * built an RSS-classify-publish workflow correctly in 3 of 3 fresh installs, where small models wired
 * steps wrong and looped. In order of preference: the first one a provider offers is suggested, and
 * the first entry is named in the warning. Haiku leads because it passed at the lowest cost per build.
 */
export const RECOMMENDED_BUILDER_MODELS: readonly string[] = [
  "anthropic/claude-haiku-5.5",
  "anthropic/claude-sonnet-5.5",
  "openai/gpt-5.4",
  "google/gemini-3.5-flash",
];
