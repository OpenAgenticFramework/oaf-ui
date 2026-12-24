// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What the run page says to a screen reader** when the person moves in it (ph3 section 5, review #279): a step
 * chosen, back to the run summary, the log filtered to a step. One polite status region for the page
 * (`RunAnnouncer`, drawn by the workbench); the views call `announce`.
 */
import { useEffect, useState } from "react";

const listeners = new Set<(text: string) => void>();

/** Says `text` in the run page's status region. */
export function announce(text: string): void {
  for (const listener of listeners) listener(text);
}

/** The page's status region. Each message is a new node, so the same words said twice are said twice. */
export function RunAnnouncer() {
  const [said, setSaid] = useState<{ n: number; text: string }>({ n: 0, text: "" });
  useEffect(() => {
    const listener = (text: string) => setSaid((was) => ({ n: was.n + 1, text }));
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return (
    <div role="status" aria-live="polite" className="sr-only" data-testid="run-announcer">
      <span key={said.n}>{said.text}</span>
    </div>
  );
}
