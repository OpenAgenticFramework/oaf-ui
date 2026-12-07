// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { PendingAction } from "./PendingActions";

/**
 * The connection kind a request asks for, or `null` when it is not a connection request: a `form` an
 * assistant's run made whose schema names one (M09 *Amendments (2026-11-28, #667)* item 2). It is
 * never answered as a plain form or approval: the service refuses it until the account is connected.
 */
export function connectionKindOf(action: PendingAction): string | null {
  const kind = action.kind === "form" && action.created_by_run ? action.form_schema?.["x-oaf-connection-kind"] : null;
  return typeof kind === "string" ? kind : null;
}
