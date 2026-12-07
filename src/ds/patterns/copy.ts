// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Copying to the clipboard (M16), for screens loaded lazily (the run page's step payloads,
 * OpenAgenticFramework#652). The same behaviour as `SecretOnce`'s `copyText`/`useCopy`, kept as its
 * own copy on purpose: importing one module from both the first load and a lazy chunk makes the
 * bundler split out a shared chunk, which measured +1.2 KB gzip on the first load, past its budget.
 */
import { useCallback, useState } from "react";

/**
 * Puts `text` on the clipboard. `navigator.clipboard` exists only in a secure context, so a page
 * opened at a plain-HTTP LAN address (oaf-ui#110) falls back to selecting a hidden field and
 * `execCommand("copy")`, which browsers still honour from a click; so does a page whose Clipboard API
 * refuses. Rejects when neither copied.
 */
export async function copyText(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Refused (permission, focus): the older way below may still be allowed.
    }
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  const focused = document.activeElement as HTMLElement | null;
  document.body.appendChild(field);
  try {
    field.focus();
    field.select();
    if (!document.execCommand("copy")) throw new Error("copy refused");
  } finally {
    field.remove();
    focused?.focus();
  }
}

/** Copies `text`, and says for two seconds that it did. A browser that refuses says nothing false. */
export function useCopy(): [copied: boolean, copy: (text: string) => Promise<void>] {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async (text: string) => {
    try {
      await copyText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, []);
  return [copied, copy];
}
