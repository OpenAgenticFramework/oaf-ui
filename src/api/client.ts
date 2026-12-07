// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The generated client (ADR 0011 point 2): types from the pinned `openapi/v1.json`, calls through
 * `openapi-fetch`, and one transport that adds the bearer from memory (and `X-OAF-Auth: 1` on
 * `/v1/auth/*`) and handles refresh and step-up. Nothing outside `src/api/` calls `fetch`.
 */
import createClient, { type Client } from "openapi-fetch";
import type { paths } from "./paths";
import type { SessionHolder } from "./session";

export type ApiClient = Client<paths>;

export function createApiClient(baseUrl: string, session: SessionHolder): ApiClient {
  return createClient<paths>({ baseUrl: baseUrl.replace(/\/+$/, ""), fetch: session.fetch });
}

export { NetworkUnreachableError } from "./errors";
