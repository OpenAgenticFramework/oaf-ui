// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A view that changes width while mounted** (oaf-ui#151), for tests: `matchMedia` answers the phone query
 * (`MOBILE_QUERY`, below 600 px) as `phone`, every other query as not matching, and `turn` changes it and
 * tells the listeners as a browser does when a phone is turned. Restore it with `vi.restoreAllMocks()`.
 */
import { act } from "@testing-library/react";
import { vi } from "vitest";
import { MOBILE_QUERY } from "../ds/components/layoutShared";

export function switchableMedia(phone: boolean): { turn(next: boolean): void } {
  const listeners = new Set<() => void>();
  let matches = phone;
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        get matches() {
          return query === MOBILE_QUERY ? matches : false;
        },
        media: query,
        onchange: null,
        addEventListener: (_: string, cb: () => void) => listeners.add(cb),
        removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList,
  );
  return {
    turn(next: boolean) {
      matches = next;
      act(() => listeners.forEach((cb) => cb()));
    },
  };
}
