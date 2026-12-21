// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `feedback-activity.html`: the activity and status primitives on one page, over no API, for the
 * browser checks and screenshots. `?theme=light` draws the light theme (dark is the default);
 * `?lang=es` the Spanish words.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../index.css";
import { i18n } from "../i18n";
import { FeedbackActivityDemo } from "./FeedbackActivityDemo";

// The primitives' common words belong to the main catalogue, which ds-notices owns; until they land
// there this page brings them. `overwrite` false: once the catalogue has them, its words win.
const PENDING_WORDS = {
  en: {
    status: { starting: "Starting", queued: "Queued", timed_out: "Timed out" },
    ds: {
      loading: { label: "Loading {thing}", generic: "Loading", slow: "This is taking longer than usual." },
      progress: { step: "Step {current} of {total}", step_percent: "Step {current} of {total} · {percent} %", percent: "{percent} %", done: "Finished" },
    },
  },
  es: {
    status: { starting: "Iniciando", queued: "En cola", timed_out: "Tiempo agotado" },
    ds: {
      loading: { label: "Cargando {thing}", generic: "Cargando", slow: "Esto está tardando más de lo habitual." },
      progress: { step: "Paso {current} de {total}", step_percent: "Paso {current} de {total} · {percent} %", percent: "{percent} %", done: "Listo" },
    },
  },
};
for (const [lng, words] of Object.entries(PENDING_WORDS)) i18n.addResourceBundle(lng, "translation", words, true, false);

const params = new URLSearchParams(window.location.search);
document.documentElement.classList.toggle("dark", params.get("theme") !== "light");
if (params.get("lang") === "es") void i18n.changeLanguage("es");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <FeedbackActivityDemo />
  </StrictMode>,
);
