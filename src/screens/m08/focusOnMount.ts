// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useEffect, useRef } from "react";

/**
 * A ref whose element takes the focus once, when it is first shown and `focus` is true. Edit's views use it
 * for their title when one view opens another from a control that goes away with it (oaf-ui#380): a step's
 * "Open the connection" and the connection's back arrow. The title needs `tabIndex={-1}` to take it.
 */
export function useFocusOnMount<T extends HTMLElement>(focus: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
    // Only on mount: a later render is the same view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}
