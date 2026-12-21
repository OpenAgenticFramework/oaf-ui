// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { InsecureApiOrigin, loadConfig } from "./api/config";
import { CircleX, RotateCw, WifiOff } from "lucide-react";
import { translate, pickLanguage } from "./i18n";

const root = createRoot(document.getElementById("root")!);

loadConfig().then(
  ({ apiBaseUrl }) =>
    root.render(
      <StrictMode>
        <App apiBaseUrl={apiBaseUrl} />
      </StrictMode>,
    ),
  (err: unknown) => {
    // The reason goes to the console for whoever is looking; the page says what a person can act on.
    console.error(err);
    root.render(<BootFailure insecure={err instanceof InsecureApiOrigin} />);
  },
);

/**
 * The page when the app cannot start (feedback states, F-051): a banner in the right tone, never bare text.
 * The service out of reach is the offline look (amber, WifiOff) with Try again, which reloads; an API
 * address the browser must not use is a refusal (danger, CircleX), and reloading will not change it.
 * Plain markup with the notice classes: no provider is mounted yet.
 */
function BootFailure({ insecure }: { insecure: boolean }) {
  const lang = pickLanguage(navigator.language);
  const Icon = insecure ? CircleX : WifiOff;
  return (
    <main lang={lang} className="min-h-dvh bg-page p-gutter text-fg">
      <div
        role="alert"
        data-tone={insecure ? "danger" : "offline"}
        className={`oaf-notice flex max-w-prose items-start gap-inline-sm rounded-lg border p-inset-md text-ui ${insecure ? "border-danger-border bg-danger-bg" : "border-offline-border bg-offline-bg"}`}
      >
        <Icon aria-hidden className={`fb-pop mt-0.5 size-icon-sm shrink-0 ${insecure ? "text-danger" : "text-offline"}`} />
        <div className="grid min-w-0 flex-1 gap-stack-xs">
          <p className="font-semibold">{translate(lang, insecure ? "ui.api_origin_cleartext" : "ui.network_unreachable")}</p>
          {!insecure && (
            <div className="mt-stack-xs">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex h-control-sm items-center gap-2 rounded-md border border-border-strong bg-surface px-inline-md text-sm font-medium hover:bg-surface-hover"
              >
                <RotateCw aria-hidden className="size-icon-sm" />
                {translate(lang, "ds.retry")}
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
