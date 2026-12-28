// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The plain select the workflow panels share. A native select cannot hold the `hit-target` region, so it is drawn
 * at the 44 px target itself (`h-control-lg`, TOKENS.md "Sizes"), like the canvas outline's selects.
 */
export const SELECT_CLASS = "h-control-lg w-full min-w-0 rounded-md border border-border-strong bg-surface px-2 text-sm text-fg disabled:opacity-60";
