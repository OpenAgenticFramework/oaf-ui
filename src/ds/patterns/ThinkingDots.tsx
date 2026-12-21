// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { cn } from "../cn";

/**
 * **Three dots after a gerund** ("Thinking", "Working on it"; d-activity working A): they light in turn
 * every 1.2 s (`fb-dots`), and stand still at full strength under reduced motion. Hidden from assistive
 * technology: the word before them carries the meaning, so write the word without its own "…".
 */
export function ThinkingDots({ className }: { className?: string }) {
  return (
    <span aria-hidden data-thinking-dots="" className={cn("fb-dots", className)}>
      <span>.</span>
      <span>.</span>
      <span>.</span>
    </span>
  );
}
