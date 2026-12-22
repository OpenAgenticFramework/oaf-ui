// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Model text in markdown for `?markdown_answers`: the assistant's explanation of an agent as it answers in
 * Spanish (bold labels, inline code, `- ` items), a request's reason and a memory note, so every surface
 * that shows model text can be seen drawing it.
 */
export const SAMPLE_EXPLAIN = (name: string) =>
  [
    "He leído el agente. Es un **borrador** (revisión 5), nunca publicado, así que solo existe como borrador y no está en marcha.",
    "",
    "**Qué hace**",
    "",
    `Se llama «${name}». Le pasas un tema por texto y busca noticias recientes sobre ese tema: un título, un resumen y el enlace a la fuente.`,
    "",
    "**Cómo está configurado**",
    "",
    "- **Tipo y motor:** tipo `tooling`, motor `minimal` 0.5.0.",
    "- **Modelo:** `gemma4:cloud`.",
    "- **Herramientas:** dos, `rss.read` (leer un feed) y `web.fetch` (leer una página), ambas con aprobación activada para cada uso.",
    "- **Límites:** hasta 50 pasos por ejecución; sin límite de tiempo ni de gasto.",
  ].join("\n");

export const SAMPLE_REASON = "The agent wants to call `email.send`:\n\n- **Recipients:** 12\n- **Subject:** Weekly report\n\nSee [the report](https://example.test/report).";

export const SAMPLE_NOTE = "The customer prefers **email**; invoices go to `finance`.";
