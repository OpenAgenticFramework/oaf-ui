// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useEffect, useState } from "react";

/** How long a search box waits after the last key before it reads. */
export const SEARCH_DELAY_MS = 300;

/**
 * The search text, settled: what the person typed once they stop typing for a moment, trimmed. A
 * search box reads with this, not with each key, so typing a word costs one read of the list rather
 * than one per letter (a list that steps over empty pages may read several times for each).
 */
export function useSettled(value: string): string {
  const [settled, setSettled] = useState(value.trim());
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value.trim()), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [value]);
  return settled;
}
