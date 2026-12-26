// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Why the assistant's model call failed** (OpenAgenticFramework#704), from its run's last
 * `run.engine.failed` event.
 *
 * The event's `message` is text an engine wrote, and it is never shown: only the code it names (one of
 * the platform's own areas, spelled as a code) and the provider's HTTP status are read out of it, and
 * the words are this catalogue's. A `broker.` code is the platform's own refusal, made before anything
 * reached the provider, so it is never said to be the provider's, whatever status stands beside it.
 */
export type ModelFailure =
  | { kind: "refused" | "provider_error"; status: number }
  | { kind: "unreachable"; code: string }
  | { kind: "unknown" };

const CODE = /^the model call failed: ((?:broker|provider|llm|request)\.[a-z][a-z_]{0,63})(?:\s|$)/;
const STATUS = /(?:^|\s)provider_status=([1-5]\d\d)(?:\s|$)/;

export function modelFailureOf(events: readonly { type: string; payload?: unknown }[]): ModelFailure | null {
  let failed: Record<string, unknown> | null = null;
  for (const event of events) if (event.type === "run.engine.failed") failed = (event.payload ?? {}) as Record<string, unknown>;
  if (failed === null || failed.code !== "engine.llm_error") return null;
  const message = typeof failed.message === "string" ? failed.message : "";
  const code = CODE.exec(message)?.[1] ?? null;
  if (code !== null && code.startsWith("broker.")) return { kind: "unreachable", code };
  const status = Number(STATUS.exec(message)?.[1] ?? 0);
  // 408: the provider took too long, which is no refusal of what was asked.
  if (status >= 500 || status === 408) return { kind: "provider_error", status };
  if (status >= 400) return { kind: "refused", status };
  return code === "provider.unreachable" || code === "llm.provider_unavailable" ? { kind: "unreachable", code } : { kind: "unknown" };
}
