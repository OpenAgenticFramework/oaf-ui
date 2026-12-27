// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

// The first paint in the right appearance, before the app loads (src/ds/TOKENS.md, Themes). Light or
// dark when the person chose one on this device (the copy src/ds/theme.tsx keeps under "oaf.theme"),
// otherwise the system's appearance. A file of its own, not an inline script: the CSP allows script
// from this origin only (security-headers.conf). Loaded in <head>, before the stylesheet and the app.
(function () {
  let kept = null;
  try {
    kept = window.localStorage.getItem("oaf.theme");
  } catch {
    // Storage blocked: follow the system.
  }
  const dark = kept === "dark" || (kept !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
})();
