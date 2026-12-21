// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useSyncExternalStore } from "react";
import { isOnline, subscribeNetworkStatus } from "../../api/networkStatus";

/**
 * Whether the page can reach the service now: the browser's online and offline events, and the reads
 * the API layer reports (`reportReadFailure` / `reportReadSuccess` in `src/api/networkStatus.ts`).
 * Every component that reads it sees the same answer and re-renders when it changes.
 */
export function useNetworkStatus(): { online: boolean } {
  const online = useSyncExternalStore(subscribeNetworkStatus, isOnline, () => true);
  return { online };
}
