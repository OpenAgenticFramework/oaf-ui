// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { useCallback, useEffect, useState } from "react";

/**
 * **Is this element on screen right now?** The ref to put on the element, and whether any part of it is
 * in the viewport (oaf-ui#156: a list asks for what its rows wait on only for the rows in view). Where
 * `IntersectionObserver` is missing (tests, old engines) the element counts as in view, so nothing is
 * ever left unasked for want of an observer.
 */
export function useInView<T extends Element = HTMLElement>(): { ref: (el: T | null) => void; inView: boolean } {
  const [el, setEl] = useState<T | null>(null);
  const [inView, setInView] = useState(true);
  const ref = useCallback((node: T | null) => setEl(node), []);
  useEffect(() => {
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (last) setInView(last.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [el]);
  return { ref, inView };
}
