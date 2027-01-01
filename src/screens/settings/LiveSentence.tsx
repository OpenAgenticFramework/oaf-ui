// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A polite live region for one sentence, **mounted empty and filled a moment later** (LAYOUT.md: a live region is
 * mounted empty), so a screen reader announces a note that was already there when the section was drawn, and
 * announces every later change. Only the sentence goes in it, never the buttons beside it; the visible note is
 * drawn by the caller and is not itself live.
 */
import { useEffect, useState } from "react";

/** How long after mounting, or after a change, the sentence is put in the region. */
const FILL_MS = 50;

export function LiveSentence({ text, testId }: { text: string | null; testId?: string }) {
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    const id = window.setTimeout(() => setSaid(text), FILL_MS);
    return () => window.clearTimeout(id);
  }, [text]);
  return (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only" data-testid={testId}>
      {said}
    </p>
  );
}
