// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The fake's added APIs and catalogue hold the service's rules (oaf-api `m05_tools/openapi_import.py`,
 * `api_catalogue.py`), so the screen's tests meet the refusals the real service gives.
 */
import { expect, test } from "vitest";
import { createApiClient } from "./client";
import { FakeApi } from "./fake";
import { SessionHolder } from "./session";

const DIGEST = `sha256:${"a".repeat(64)}`;
const URL = "https://billing.example.test/openapi.json";

async function signedIn(role: "builder" | "admin" | "viewer") {
  const fake = new FakeApi();
  fake.me.role = role;
  fake.apis.documents.set(URL, {
    title: "Billing",
    server_host: "billing.example.test",
    document_digest: DIGEST,
    operations: [
      { key: "list", method: "GET", path: "/invoices", summary: null, effect: "read", importable: true },
      { key: "files", method: "GET", path: "/files/{path}", summary: null, effect: "read", importable: false },
    ],
  });
  fake.apis.catalogue.push({
    slug: "github",
    title: "GitHub",
    description: "",
    server_host: "api.github.com",
    keywords: [],
    enabled: false,
    settings_revision: 1,
    document_digest: DIGEST,
    imports: [],
    addable_public: ["repos"],
    addable_with_connection: ["repos"],
    connection_kinds: [],
    operations: [{ key: "repos", method: "GET", path: "/repos", summary: "Repositories", effect: "read", needs_connection: false }],
  });
  const session = new SessionHolder({ baseUrl: fake.baseUrl, fetch: fake.fetch, channel: null });
  await session.resume();
  return { fake, client: createApiClient(fake.baseUrl, session) };
}

const codeOf = (error: unknown) => (error as { error?: { code?: string } } | undefined)?.error?.code;

test("operations_are_replaced_whole_checked_against_the_digest_and_refused_on_a_catalogue_import", async () => {
  const { fake, client } = await signedIn("builder");
  const made = fake.apis.plantImport(URL, ["list"]);
  const put = (operations: string[], expected_digest = DIGEST, id = made.id) =>
    client.PUT("/v1/openapi-imports/{openapi_import_id}/operations", { params: { path: { openapi_import_id: id } }, body: { operations, expected_digest } });

  const refusal = async (p: Promise<{ error?: unknown; response: Response }>) => {
    const { error, response } = await p;
    return [response.status, codeOf(error)];
  };
  // The framework's shape checks, then the service's (oaf-api `openapi_import.py:934-954`).
  expect(await refusal(put([]))).toEqual([422, "request.validation"]);
  expect(await refusal(put(["list"], "sha256:nope"))).toEqual([422, "request.validation"]);
  expect(await refusal(put(["list", "list"]))).toEqual([400, "request.validation"]);
  expect(await refusal(put(["nowhere"]))).toEqual([400, "openapi_import.unknown_operation"]);
  expect(await refusal(put(["files"]))).toEqual([400, "openapi_import.invalid_document"]);
  expect(await refusal(put(["list"], `sha256:${"b".repeat(64)}`))).toEqual([409, "openapi_import.document_changed"]);
  const ok = await put(["list"]);
  expect(ok.data?.tool_count).toBe(1);

  const fromCatalogue = fake.apis.plantImport("catalogue:github", ["repos"], { catalogue_entry: "github", document_url: null });
  expect(codeOf((await put(["repos"], DIGEST, fromCatalogue.id)).error)).toBe("request.validation");
});

test("a_deleted_import_is_gone_and_a_viewer_may_not_delete", async () => {
  const { fake, client } = await signedIn("viewer");
  const made = fake.apis.plantImport(URL, ["list"]);
  const del = () => client.DELETE("/v1/openapi-imports/{openapi_import_id}", { params: { path: { openapi_import_id: made.id } } });
  expect(codeOf((await del()).error)).toBe("auth.forbidden");
  fake.me.role = "builder";
  expect((await del()).response.status).toBe(204);
  expect(codeOf((await del()).error)).toBe("openapi_import.not_found");
});

test("only_admins_turn_an_entry_on_or_off_and_an_entry_that_is_off_is_hidden_from_everybody_else", async () => {
  const { fake, client } = await signedIn("builder");
  const settings = (enabled: boolean) => client.PUT("/v1/api-catalogue/{slug}/settings", { params: { path: { slug: "github" } }, body: { enabled } });

  expect((await client.GET("/v1/api-catalogue", { params: { query: {} } })).data?.items).toEqual([]);
  expect(codeOf((await client.GET("/v1/api-catalogue/{slug}", { params: { path: { slug: "github" } } })).error)).toBe("api_catalogue.not_found");
  expect(codeOf((await settings(true)).error)).toBe("auth.forbidden");
  // Importing an entry that is off is refused as off for everyone, not hidden (`api_catalogue.py:648-657`).
  const builderImport = await client.POST("/v1/api-catalogue/{slug}/import", { params: { path: { slug: "github" } }, body: { operations: ["repos"], connection_id: null } });
  expect([builderImport.response.status, codeOf(builderImport.error)]).toEqual([409, "api_catalogue.entry_disabled"]);

  fake.me.role = "admin";
  expect((await client.GET("/v1/api-catalogue", { params: { query: {} } })).data?.items.map((e) => e.slug)).toEqual(["github"]);
  const importOff = await client.POST("/v1/api-catalogue/{slug}/import", { params: { path: { slug: "github" } }, body: { operations: ["repos"], connection_id: null } });
  expect(codeOf(importOff.error)).toBe("api_catalogue.entry_disabled");
  expect((await settings(true)).data).toMatchObject({ enabled: true, settings_revision: 2 });
  const unknown = await client.POST("/v1/api-catalogue/{slug}/import", { params: { path: { slug: "github" } }, body: { operations: ["nowhere"], connection_id: null } });
  expect(codeOf(unknown.error)).toBe("openapi_import.unknown_operation");
  // The value it already has: nothing changes, no new revision.
  expect((await settings(true)).data).toMatchObject({ enabled: true, settings_revision: 2 });
});
