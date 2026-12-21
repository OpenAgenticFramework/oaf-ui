// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The generated client (ADR 0011 point 2): types from the pinned `openapi/v1.json`, calls through
 * `openapi-fetch`, and one transport that adds the bearer from memory (and `X-OAF-Auth: 1` on
 * `/v1/auth/*`) and handles refresh and step-up. Nothing outside `src/api/` calls `fetch`.
 *
 * Every read also tells the page whether the service can be reached (feedback states, offline A): a
 * read that got no answer at all reports a failure, the next read that got any answer (a refusal
 * included) reports success, and the shell's offline banner follows (`networkStatus.ts`).
 */
import createClient, { type Client } from "openapi-fetch";
import { NetworkUnreachableError } from "./errors";
import { reportReadFailure, reportReadSuccess } from "./networkStatus";
import type { paths } from "./paths";
import type { SessionHolder } from "./session";

export type ApiClient = Client<paths>;

type Transport = (input: Request) => Promise<Response>;

/** A read asks for something and changes nothing: what the stream, the polls and the pages do. */
function isRead(request: Request): boolean {
  return request.method === "GET" || request.method === "HEAD";
}

/**
 * A failure that says the service could not be reached at all. A read that ran out of time (the polls'
 * `AbortSignal.timeout`) says the service is slow, and a refresh refused with a 5xx (its `Response` is
 * the cause) says it answered: neither is offline.
 */
function reachedNobody(thrown: unknown): boolean {
  if (!(thrown instanceof NetworkUnreachableError)) return false;
  const cause = thrown.cause;
  if (cause instanceof DOMException && cause.name === "TimeoutError") return false;
  return !(typeof Response !== "undefined" && cause instanceof Response);
}

/** `send`, with each read's outcome reported to the network status. Writes report nothing. */
export function reportingReads(send: Transport): Transport {
  return async (input) => {
    const read = isRead(input);
    try {
      const response = await send(input);
      if (read) reportReadSuccess();
      return response;
    } catch (thrown) {
      if (read && reachedNobody(thrown)) reportReadFailure();
      throw thrown;
    }
  };
}

export function createApiClient(baseUrl: string, session: SessionHolder): ApiClient {
  return createClient<paths>({ baseUrl: baseUrl.replace(/\/+$/, ""), fetch: reportingReads(session.fetch) });
}

export { NetworkUnreachableError } from "./errors";
