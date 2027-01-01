// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `feedback-activity.html`: the activity and status primitives on one page, over no API, for the
 * browser checks and screenshots. `?theme=light` draws the light theme (dark otherwise: this page has no theme provider);
 * `?lang=es` the Spanish words.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import { i18n, loadLanguage, type Language } from "../i18n";
import { FeedbackActivityDemo } from "./FeedbackActivityDemo";

const params = new URLSearchParams(window.location.search);
document.documentElement.classList.toggle("dark", params.get("theme") !== "light");
// The words are in before the first render (oaf-ui#13): `changeLanguage` fetches the catalogue it switches to.
void (params.get("lang") === "es" ? i18n.changeLanguage("es") : loadLanguage(i18n.language as Language)).then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <FeedbackActivityDemo />
    </StrictMode>,
  ),
);
