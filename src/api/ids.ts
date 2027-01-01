// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A random version 4 UUID, for idempotency keys and other client-made ids.
 *
 * `crypto.randomUUID` exists only in a secure context (`https`, or `http://localhost`). A
 * self-hosted install opened at a plain-HTTP LAN address is not one, and there the call is
 * `undefined` and throws (oaf-ui#110). `crypto.getRandomValues` is available in every context, so
 * the id is built from it — always, so that one code path runs everywhere and is the one tested.
 */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const WORKSPACE_ID = /^ten_[0-9a-f]{32}$/;
const PLAIN_UUID = /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

/**
 * A workspace id in the form oaf-api's workspace routes parse (`to_uuid(id, "ten")`, oaf-kernel `ids.py`): `ten_`
 * and 32 lowercase hex digits. The operator directory lists workspaces by their plain UUID (`str(uuid)`, dashed), so
 * a plain UUID, with or without dashes, becomes `ten_<hex>`; an id already in that form is returned unchanged; and
 * anything else is `null`, for the caller not to send. Until the directory lists prefixed ids (oaf-api#221).
 */
export function workspaceId(value: string): string | null {
  if (WORKSPACE_ID.test(value)) return value;
  if (PLAIN_UUID.test(value)) return `ten_${value.replaceAll("-", "").toLowerCase()}`;
  return null;
}
