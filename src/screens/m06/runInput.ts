// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The field a one-shot agent run's question travels in.
 *
 * `startRun`'s `input` is an open map (`dict[str, Any]` in M09's contract), and this is the one shape
 * on this screen that no contract, ADR or kernel model pins down. It is named once, here, so the day
 * the end-to-end demo settles it there is a single line to change rather than a search.
 */
export const RUN_INPUT_FIELD = "message";
