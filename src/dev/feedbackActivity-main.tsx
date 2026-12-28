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
import { i18n } from "../i18n";
import { FeedbackActivityDemo } from "./FeedbackActivityDemo";

const params = new URLSearchParams(window.location.search);
document.documentElement.classList.toggle("dark", params.get("theme") !== "light");
if (params.get("lang") === "es") void i18n.changeLanguage("es");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <FeedbackActivityDemo />
  </StrictMode>,
);
