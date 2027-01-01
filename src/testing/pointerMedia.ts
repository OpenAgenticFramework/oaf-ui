// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A phone or tablet** for a test (oaf-ui#381): `matchMedia` answers the "fine pointer with hover" query as
 * not matching (the test setup answers it as a desktop), and every other query as it did. Restore it with
 * `vi.restoreAllMocks()`.
 */
import { vi } from "vitest";
import { ENTER_SENDS_QUERY } from "../ds/components/sendOnEnter";

export function coarsePointer(): void {
  const real = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) => {
    const mql = real(query);
    if (query !== ENTER_SENDS_QUERY) return mql;
    return {
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  });
}
