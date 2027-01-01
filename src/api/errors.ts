// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { components } from "./schema";

/** The one error shape every service answers with (`{"error": {code, message, message_key, ...}}`). */
export type ApiErrorBody = components["schemas"]["ErrorResponse"];

/** The client-side codes of M16 section 5. Their text lives in the UI catalogues. */
export type UiErrorCode =
  | "ui.network_unreachable"
  | "ui.session_expired"
  | "ui.stream_interrupted"
  | "ui.unknown_error_key"
  | "ui.cookie_unavailable"
  | "ui.step_up_unanswered"
  | "ui.workspace_id_unusable";

/** A client-side error in the API's shape, so `ApiErrorMessage` shows both the same way. */
export function uiError(code: UiErrorCode): ApiErrorBody {
  return { error: { code, message: code, message_key: code, details: {}, request_id: "" } };
}

/**
 * Anything a failed call can throw, as the one shape `ApiErrorMessage` shows: the API's own refusal,
 * a transport failure, or something unforeseen. The third must not be dressed up as one of the first
 * two, so it falls back to `ui.unknown_error_key` — which is also what `ApiErrorMessage` does with a
 * key it has no translation for.
 */
export function asErrorBody(thrown: unknown): ApiErrorBody {
  if (isApiErrorBody(thrown)) return thrown;
  if (thrown instanceof NetworkUnreachableError || thrown instanceof StepUpUnansweredError) return thrown.body;
  // A fetch outside the client (a page's code, a lazy screen) rejects with a bare `TypeError` when there is
  // no network. While the browser says it is offline, that is what it is: the offline variant, not
  // the unknown error (feedback states, offline A).
  if (thrown instanceof TypeError && browserOffline()) return uiError("ui.network_unreachable");
  return uiError("ui.unknown_error_key");
}

function browserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (value === null || typeof value !== "object") return false;
  const error = (value as { error?: unknown }).error;
  return (
    error !== null &&
    typeof error === "object" &&
    typeof (error as { code?: unknown }).code === "string" &&
    typeof (error as { message_key?: unknown }).message_key === "string"
  );
}

/** Reads the error code of a response without consuming it; `null` when the body is not the error shape. */
export async function errorCodeOf(response: Response): Promise<string | null> {
  if (response.ok) return null;
  try {
    const body: unknown = await response.clone().json();
    return isApiErrorBody(body) ? body.error.code : null;
  } catch {
    return null;
  }
}

/** Thrown when the API address cannot be reached at all. */
export class NetworkUnreachableError extends Error {
  readonly body = uiError("ui.network_unreachable");
  constructor(cause?: unknown) {
    super("ui.network_unreachable", { cause });
    this.name = "NetworkUnreachableError";
  }
}

/**
 * Thrown when a step-up code check got no answer in time (`STEP_UP_TIMEOUT_MS`). The service did answer the
 * call (it asked for the code), so this is not a network failure and does not mark the page offline.
 */
export class StepUpUnansweredError extends Error {
  readonly body = uiError("ui.step_up_unanswered");
  constructor() {
    super("ui.step_up_unanswered");
    this.name = "StepUpUnansweredError";
  }
}
