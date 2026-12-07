// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A step's input or output as text to read** (OpenAgenticFramework#652): the items a step received
 * or sent, from its `run.step.*` events, as indented JSON.
 *
 * The events are what the API already serves this person for this run, after the platform's own
 * redaction (a secret the broker injected is replaced before any event is written). Two more guards
 * apply here, because a step's items are whatever an upstream tool returned:
 *
 * - **A field whose name says it holds a credential** (`password`, `token`, `secret`, `api_key`,
 *   `authorization`, `cookie`, …) is shown as `MASK` whatever it holds, at any depth. It is the
 *   same value the copy button copies, so nothing hidden on screen reaches the clipboard.
 * - **The text is capped** at `MAX_PAYLOAD_CHARS` (about 20 KB), with a marker saying it was cut, so
 *   a step that moved a large file does not freeze the page.
 */

export const MAX_PAYLOAD_CHARS = 20_000;
export const MASK = "••••••";
const MAX_DEPTH = 32;

/** A field name that names a credential. Matched on the name alone, case and separators ignored. */
const SECRET_NAME = /(pass(word|wd|phrase)?|secret|token|api_?key|apikey|authorization|auth_?header|cookie|session_?id|private_?key|credential|bearer|signature|client_?secret)/i;

export function isSecretName(name: string): boolean {
  return SECRET_NAME.test(name.replace(/[-\s]/g, "_"));
}

/** `value` with every credential-named field masked; cycles and very deep values are cut. */
export function masked(value: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  if (value === null || typeof value !== "object") return value;
  if (depth >= MAX_DEPTH || seen.has(value)) return "…";
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => masked(v, depth + 1, seen));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = isSecretName(k) && v !== null && v !== undefined && v !== "" ? MASK : masked(v, depth + 1, seen);
  }
  return out;
}

/** The text a payload is shown and copied as: masked, indented, and cut past the cap. */
export function payloadText(value: unknown): { text: string; truncated: boolean } {
  let text: string;
  try {
    // A value with no JSON form (`undefined`) shows as nothing; never `String(value)`, which would
    // bypass the mask.
    text = JSON.stringify(masked(value), null, 2) ?? "";
  } catch {
    // Not serialisable: show nothing of it rather than an unmasked rendering.
    text = "…";
  }
  if (text.length <= MAX_PAYLOAD_CHARS) return { text, truncated: false };
  return { text: text.slice(0, MAX_PAYLOAD_CHARS), truncated: true };
}
