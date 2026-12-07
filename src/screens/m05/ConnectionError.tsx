// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A connection screen's error. A failed test also says why (OpenAgenticFramework#704): `testConnection`
 * answers `connection.test_failed` with the recorded reason in `details.reason`, one of the five codes
 * below. Any other value, and an older service that sends none, shows the code's own text only.
 */
import type { ApiErrorBody } from "../../api/errors";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/connectionTest.json";

addCatalogue(words);

const REASONS = ["rejected", "unreachable", "unexpected_status", "no_test", "no_secret"] as const;

/**
 * `testConnection`'s `reason_code` on an answer with `ok: false` and no failure: the service answered
 * the test request without the key too, so the key was not checked (OpenAgenticFramework#757).
 */
export const KEY_NOT_CHECKED = "key_not_checked";

export function ConnectionError({ error }: { error: ApiErrorBody }) {
  const t = useT();
  const sent = (error.error.details as Record<string, unknown> | undefined)?.reason;
  const reason = error.error.code === "connection.test_failed" ? REASONS.find((r) => r === sent) : undefined;
  return <ApiErrorMessage error={error}>{reason && <p>{t(`connection_test.reason.${reason}`)}</p>}</ApiErrorMessage>;
}
