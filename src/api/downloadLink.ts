// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * An M18 download link, as a run's file and the workspace export hand one back: checked to be on OAF's own
 * origin, then followed without leaving the page (the answer is an attachment).
 */
import { safeHttpUrl } from "../ds/patterns/markdownShared";

/** `url` when it is an absolute `http(s)` address on the same origin as `apiBaseUrl`, else `null`. */
export function sameOriginLink(url: unknown, apiBaseUrl: string): string | null {
  const safe = safeHttpUrl(url);
  if (safe === null) return null;
  return new URL(safe).origin === new URL(apiBaseUrl).origin ? safe : null;
}

/** Sends the browser to a download link without leaving the page. */
export function followDownload(url: string): void {
  const a = document.createElement("a");
  a.href = url;
  // The link's own credential is in its query; neither header would add anything but a leak.
  a.rel = "noopener noreferrer";
  a.click();
}
