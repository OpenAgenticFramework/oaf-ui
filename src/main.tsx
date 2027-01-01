// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { InsecureApiOrigin, loadConfig } from "./api/config";
import { CircleX, RotateCw, WifiOff } from "lucide-react";
import { i18n, loadLanguage, translate, type Language } from "./i18n";
import { addCatalogue } from "./i18n/lazy";
import bootWords from "./i18n/lazy/bootFailure.json";

// The failure page's own words ship with the entry: it must read right when the language catalogue is what failed to load.
addCatalogue(bootWords);

const root = createRoot(document.getElementById("root")!);

// The page's language catalogue is fetched alongside the config, and nothing renders before both are in,
// so no screen paints a key (oaf-ui#13).
const words = loadLanguage(i18n.language as Language);

void Promise.allSettled([loadConfig(), words]).then(([config, loaded]) => {
  // The config's refusal comes first: an API address the browser must not use is what the person (or the
  // operator) has to act on, whatever else failed.
  if (config.status === "rejected" || loaded.status === "rejected") {
    // The reason goes to the console for whoever is looking; the page says what a person can act on.
    const err: unknown = config.status === "rejected" ? config.reason : (loaded as PromiseRejectedResult).reason;
    console.error(err);
    root.render(<BootFailure insecure={err instanceof InsecureApiOrigin} />);
    return;
  }
  root.render(
    <StrictMode>
      <App apiBaseUrl={config.value.apiBaseUrl} />
    </StrictMode>,
  );
});

/**
 * The page when the app cannot start (feedback states, F-051): a banner in the right tone, never bare text.
 * The service out of reach is the offline look (amber, WifiOff) with Try again, which reloads; an API
 * address the browser must not use is a refusal (danger, CircleX), and reloading will not change it.
 * Plain markup with the notice classes: no provider is mounted yet.
 */
function BootFailure({ insecure }: { insecure: boolean }) {
  const lang = i18n.language as Language;
  const Icon = insecure ? CircleX : WifiOff;
  return (
    <main lang={lang} className="min-h-dvh p-gutter text-fg">
      <div
        role="alert"
        data-tone={insecure ? "danger" : "offline"}
        className={`oaf-notice flex max-w-prose items-start gap-inline-sm rounded-lg border p-inset-md text-ui ${insecure ? "border-transparent bg-danger-bg" : "border-transparent bg-offline-bg"}`}
      >
        <Icon aria-hidden className={`fb-pop mt-0.5 size-icon-sm shrink-0 ${insecure ? "text-danger" : "text-offline"}`} />
        <div className="grid min-w-0 flex-1 gap-stack-xs">
          <p className="font-semibold">{translate(lang, insecure ? "boot_failure.api_origin_cleartext" : "boot_failure.network_unreachable")}</p>
          {!insecure && (
            <div className="mt-stack-xs">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex h-control-sm items-center gap-2 rounded-md border border-border-strong bg-surface px-inline-md text-sm font-medium hover:bg-surface-hover"
              >
                <RotateCw aria-hidden className="size-icon-sm" />
                {translate(lang, "boot_failure.retry")}
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
