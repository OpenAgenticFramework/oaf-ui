// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The webhook step panel's words (oaf-ui#129), in both languages, registered when the panel's own
 * (lazily loaded) module is: the first bundle's catalogues sit at its budget (`check:bundle-size`,
 * 304 KB), and these are read only on a published workflow's webhook step. Same keys in both, which
 * `WorkflowWebhook.test.ts` checks, as `i18n.test.ts` does for the main catalogues.
 */
import type { i18n as I18n } from "i18next";

export const WEBHOOK_WORDS = {
  "en": {
    "title": "Call this workflow from outside",
    "none": "The address appears once the workflow is published.",
    "signature_missing": "No signing secret yet: calls are refused until you create one.",
    "signature_set": "A signing secret exists (shown once, when created).",
    "header_key_missing": "No header key yet: calls are refused until you create one.",
    "header_key_set": "A header key exists (shown once, when created).",
    "signature_create": "Create signing secret",
    "signature_replace": "New signing secret",
    "header_key_create": "Create header key",
    "header_key_replace": "New header key",
    "example": "Example call",
    "example_signature": "Signed with HMAC-SHA256 over timestamp, delivery key and body.",
    "example_header_key": "Sends the header key and a delivery key.",
    "copy_example": "Copy example",
    "placeholder_signature": "<signing secret>",
    "placeholder_header_key": "<header key>"
  },
  "es": {
    "title": "Llamar a este flujo desde fuera",
    "none": "La dirección aparece cuando el flujo se publica.",
    "signature_missing": "Aún no hay secreto de firma: se rechazan las llamadas hasta que crees uno.",
    "signature_set": "Existe un secreto de firma (se mostró una vez, al crearlo).",
    "header_key_missing": "Aún no hay clave de cabecera: se rechazan las llamadas hasta que crees una.",
    "header_key_set": "Existe una clave de cabecera (se mostró una vez, al crearla).",
    "signature_create": "Crear secreto de firma",
    "signature_replace": "Nuevo secreto de firma",
    "header_key_create": "Crear clave de cabecera",
    "header_key_replace": "Nueva clave de cabecera",
    "example": "Llamada de ejemplo",
    "example_signature": "Firmada con HMAC-SHA256 sobre marca de tiempo, clave de entrega y cuerpo.",
    "example_header_key": "Envía la clave de cabecera y una clave de entrega.",
    "copy_example": "Copiar ejemplo",
    "placeholder_signature": "<secreto de firma>",
    "placeholder_header_key": "<clave de cabecera>"
  }
} as const;

/** Adds the words to `instance` (the one the panel renders with), once. */
export function addWebhookWords(instance: I18n): void {
  for (const lang of ["en", "es"] as const)
    if (!instance.exists("workflows.webhook.title", { lng: lang })) instance.addResourceBundle(lang, "translation", { workflows: { webhook: WEBHOOK_WORDS[lang] } }, true, false);
}
