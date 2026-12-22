// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useEffect, useState } from "react";

/** How long a search box waits after the last key before it reads. */
export const SEARCH_DELAY_MS = 300;

/**
 * The search text, settled: what the person typed once they stop typing for a moment, trimmed. A
 * search box reads with this, not with each key, so typing a word costs one read of the list rather
 * than one per letter (a list that steps over empty pages may read several times for each).
 *
 * An emptied box settles at once: clearing a search brings the whole list back in the same moment,
 * with no wait under an empty box, and a term typed after it waits again from nothing rather than
 * showing the old one.
 */
export function useSettled(value: string): string {
  const term = value.trim();
  const [settled, setSettled] = useState(term);
  // Set while rendering, as React advises for state that follows a prop: no render with the old term.
  if (term === "" && settled !== "") setSettled("");
  useEffect(() => {
    if (term === "") return;
    const timer = window.setTimeout(() => setSettled(term), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [term]);
  return term === "" ? "" : settled;
}
