// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's `configureSignInProvider` refuses as oaf-api does (`routes_operator.py`): the body's schema in oaf-kernel's
 * `details.errors[].loc` shape, and the route's own checks (the issuer rules, a blank client ID) with `details.field`.
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { SessionHolder } from "./session";

async function operator() {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  return async (provider: "google" | "microsoft" | "oidc", body: { client_id: string; client_secret: string; issuer?: string | null }) => {
    const { response, error } = await client.PUT("/v1/operator/sign-in/{provider}", { params: { path: { provider } }, body });
    return { status: response.status, details: (error as { error?: { details?: unknown } } | undefined)?.error?.details };
  };
}

test("the route's own checks name the field in details.field", async () => {
  const put = await operator();
  expect(await put("google", { client_id: "  ", client_secret: "s" })).toEqual({ status: 422, details: { field: "client_id" } });
  expect(await put("google", { client_id: "a", client_secret: "s", issuer: "https://accounts.google.com" })).toEqual({ status: 422, details: { field: "issuer" } });
  expect(await put("oidc", { client_id: "a", client_secret: "s" })).toEqual({ status: 422, details: { field: "issuer" } });
  expect(await put("oidc", { client_id: "a", client_secret: "s", issuer: "http://auth.example.com" })).toEqual({ status: 422, details: { field: "issuer" } });
  expect(await put("microsoft", { client_id: "a", client_secret: "s", issuer: "https://login.microsoftonline.com/ACME/v2.0" })).toEqual({ status: 422, details: { field: "issuer" } });
});

test("a body that fails the schema names the field in oaf-kernel's errors[].loc", async () => {
  const put = await operator();
  const answer = await put("google", { client_id: "a".repeat(201), client_secret: "s" });
  expect(answer.status).toBe(422);
  expect(answer.details).toEqual({ errors: [{ loc: ["body", "client_id"], msg: "invalid", type: "value_error" }] });
});

test("a good body is stored and the provider is configured", async () => {
  const put = await operator();
  expect((await put("oidc", { client_id: "oaf", client_secret: "s", issuer: "https://auth.example.com/realms/oaf" })).status).toBe(200);
});
