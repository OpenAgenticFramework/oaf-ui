// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { InsecureApiOrigin, loadConfig } from "./api/config";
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
    const key = err instanceof InsecureApiOrigin ? "ui.api_origin_cleartext" : "ui.network_unreachable";
    root.render(<p role="alert">{translate(pickLanguage(navigator.language), key)}</p>);
  },
);
