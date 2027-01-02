// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * FakeApi's added APIs and API catalogue (M05; oaf-api `m05_tools/openapi_import.py`, `api_catalogue.py`,
 * `routes_openapi.py`, `routes_catalogue.py`): `listOpenApiImports`, `getOpenApiImport`, `previewOpenApiDocument`,
 * `createOpenApiImport`, `setOpenApiImportOperations`, `deleteOpenApiImport`, `listApiCatalogue`,
 * `getApiCatalogueEntry`, `importApiFromCatalogue` and `updateApiCatalogueEntrySettings`.
 *
 * Held to the service's rules:
 *
 * - **Imports are `openapi_import.manage`** (builder and up); anything else is `auth.forbidden`.
 * - **A description is read again for every preview and every change of operations.** The fake's documents
 *   are by address (`documents`); an address it does not know is `openapi_import.invalid_document`, as a
 *   description that cannot be fetched is. Setting operations checks `expected_digest` against the document
 *   now: a document that changed since the preview is `openapi_import.document_changed` (409).
 * - **The operations sent replace the list.** The body's shape is the framework's: no list, an empty one, more
 *   than 256 or a digest that is not `sha256:` and 64 hex is `request.validation` 422. Then the service's: a repeat
 *   is `request.validation` 400, a key not in the document `openapi_import.unknown_operation`, and one the
 *   document has but cannot be a tool `openapi_import.invalid_document` (`openapi_import.py:934-954`). An import
 *   from the catalogue is refused (`request.validation` 400): it changes only through `importApiFromCatalogue`.
 * - **Deleting withdraws the import** (204), with no "in use" check; it is then `openapi_import.not_found`.
 * - **The catalogue's one setting is `enabled`**, changed by `api_catalogue.manage` (admin and up) only.
 *   Writing the value it already has changes nothing (no new revision). An entry that is off is listed only
 *   to admins and is `api_catalogue.not_found` to everybody else when read; importing it is
 *   `api_catalogue.entry_disabled` (409) for everyone (`api_catalogue.py:648-657`).
 */
import type { components } from "./schema";

type Schemas = components["schemas"];
export type FakeOpenApiImport = Schemas["OpenApiImport"];
export type FakeCatalogueEntry = Schemas["ApiCatalogueEntryDetail"];
export type FakeDocument = Schemas["OpenApiPreview"];

export interface ApisHost {
  may(action: string): boolean;
  userId(): string;
  json(body: unknown, status?: number): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
  page(items: unknown[], prefix: string): Response;
}

const MANAGE = "openapi_import.manage";
const CATALOGUE_MANAGE = "api_catalogue.manage";
const MAX_OPERATIONS = 256;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const NOW = "2026-12-29T10:00:00.000Z";

export class FakeApis {
  readonly imports: FakeOpenApiImport[] = [];
  readonly catalogue: FakeCatalogueEntry[] = [];
  /** The descriptions the fake can read, by address: what a preview answers today. */
  readonly documents = new Map<string, FakeDocument>();
  private readonly host: ApisHost;
  private made = 0;

  constructor(host: ApisHost) {
    this.host = host;
  }

  /** An import made outside the screen under test, of the operations `keys` of the document at `url`. */
  plantImport(url: string, keys: string[], init: Partial<FakeOpenApiImport> = {}): FakeOpenApiImport {
    const doc = this.documents.get(url);
    const made: FakeOpenApiImport = {
      id: `opi_${++this.made}`,
      name: doc?.title ?? url,
      document_file_id: null,
      document_url: url,
      connection_id: null,
      operations: keys,
      server_url: doc ? `https://${doc.server_host}` : null,
      current_snapshot_id: `snap_${this.made}`,
      tools: this.toolsOf(doc, keys),
      catalogue_entry: null,
      created_by: this.host.userId(),
      created_at: NOW,
      updated_at: NOW,
      ...init,
    };
    this.imports.push(made);
    return made;
  }

  route(req: { method: string; body: unknown }, path: string): Response | null {
    if (path === "/v1/openapi-imports" && req.method === "GET") return this.guard() ?? this.host.page(this.imports, "opi");
    if (path === "/v1/openapi-imports" && req.method === "POST") return this.guard() ?? this.create(req.body);
    if (path === "/v1/openapi-imports/preview" && req.method === "POST") return this.guard() ?? this.preview(req.body);
    const ops = /^\/v1\/openapi-imports\/([^/]+)\/operations$/.exec(path);
    if (ops && req.method === "PUT") return this.guard() ?? this.setOperations(ops[1], req.body);
    const one = /^\/v1\/openapi-imports\/([^/]+)$/.exec(path);
    if (one && (req.method === "GET" || req.method === "DELETE")) {
      const refused = this.guard();
      if (refused) return refused;
      const found = this.imports.find((i) => i.id === one[1]);
      if (!found) return this.host.error(404, "openapi_import.not_found");
      if (req.method === "GET") return this.host.json(found);
      this.imports.splice(this.imports.indexOf(found), 1);
      return new Response(null, { status: 204 });
    }
    if (path === "/v1/api-catalogue" && req.method === "GET") {
      return this.host.page(this.visible().map((e) => this.summary(e)), "cat");
    }
    const entry = /^\/v1\/api-catalogue\/([^/]+)(\/import|\/settings)?$/.exec(path);
    if (!entry) return null;
    const found = this.catalogue.find((e) => e.slug === entry[1]);
    if (entry[2] === "/settings" && req.method === "PUT") return this.settings(found, req.body);
    if (entry[2] === "/import" && req.method === "POST") return this.guard() ?? this.importEntry(found, req.body);
    if (!entry[2] && req.method === "GET") {
      if (!found || !this.visible().includes(found)) return this.host.error(404, "api_catalogue.not_found");
      return this.host.json(this.withImports(found));
    }
    return null;
  }

  private guard(): Response | null {
    return this.host.may(MANAGE) ? null : this.host.error(403, "auth.forbidden");
  }

  private visible(): FakeCatalogueEntry[] {
    return this.host.may(CATALOGUE_MANAGE) ? this.catalogue : this.catalogue.filter((e) => e.enabled);
  }

  private withImports(entry: FakeCatalogueEntry): FakeCatalogueEntry {
    const imports = this.imports
      .filter((i) => i.catalogue_entry === entry.slug)
      .map((i) => ({ openapi_import_id: i.id, connection_id: i.connection_id, usable: true, operations: i.operations }));
    return { ...entry, imports };
  }

  private summary(entry: FakeCatalogueEntry): Schemas["ApiCatalogueEntry"] {
    const detail: Partial<FakeCatalogueEntry> = this.withImports(entry);
    delete detail.operations;
    delete detail.connection_kinds;
    return detail as Schemas["ApiCatalogueEntry"];
  }

  private toolsOf(doc: FakeDocument | undefined, keys: string[]): Schemas["OpenApiOperationTool"][] {
    return keys.map((key) => {
      const op = doc?.operations.find((o) => o.key === key);
      return { tool_id: `api.${key}`, operation: key, method: op?.method ?? "GET", path: op?.path ?? "/", schema_version: 1, effect: op?.effect ?? "read" };
    });
  }

  private preview(body: unknown): Response {
    const url = (body as { document_url?: string | null } | undefined)?.document_url ?? "";
    const doc = this.documents.get(url);
    return doc ? this.host.json(doc) : this.host.error(400, "openapi_import.invalid_document");
  }

  /** The operations as the framework, then the service, check them (see the module's notes). */
  private checkOperations(doc: FakeDocument, operations: unknown, digest: unknown): Response | string[] {
    if (!Array.isArray(operations) || operations.length === 0 || operations.length > MAX_OPERATIONS || typeof digest !== "string" || !DIGEST.test(digest)) {
      return this.host.error(422, "request.validation", { field: "operations" });
    }
    if (new Set(operations).size !== operations.length) return this.host.error(400, "request.validation", { field: "operations" });
    if (digest !== doc.document_digest) return this.host.error(409, "openapi_import.document_changed");
    if (operations.some((key) => !doc.operations.some((o) => o.key === key))) return this.host.error(400, "openapi_import.unknown_operation");
    if (operations.some((key) => !doc.operations.find((o) => o.key === key)!.importable)) return this.host.error(400, "openapi_import.invalid_document");
    return operations as string[];
  }

  private create(body: unknown): Response {
    const b = (body ?? {}) as Schemas["CreateOpenApiImportRequest"];
    const doc = this.documents.get(b.document_url ?? "");
    if (!doc) return this.host.error(400, "openapi_import.invalid_document");
    const ops = this.checkOperations(doc, b.operations, b.expected_digest);
    if (ops instanceof Response) return ops;
    return this.host.json(this.plantImport(b.document_url!, ops, { name: b.name?.trim() || doc.title, connection_id: b.connection_id ?? null }), 201);
  }

  private setOperations(id: string, body: unknown): Response {
    const found = this.imports.find((i) => i.id === id);
    if (!found) return this.host.error(404, "openapi_import.not_found");
    if (found.catalogue_entry) return this.host.error(400, "request.validation", { field: "operations" });
    const b = (body ?? {}) as Partial<Schemas["SetOpenApiImportOperationsRequest"]>;
    const doc = this.documents.get(found.document_url ?? "");
    if (!doc) return this.host.error(400, "openapi_import.invalid_document");
    const ops = this.checkOperations(doc, b.operations, b.expected_digest);
    if (ops instanceof Response) return ops;
    const before = new Set(found.operations);
    const snapshot = `snap_${++this.made}`;
    Object.assign(found, { operations: ops, tools: this.toolsOf(doc, ops), current_snapshot_id: snapshot, updated_at: NOW });
    return this.host.json({
      id: snapshot,
      openapi_import_id: found.id,
      taken_at: NOW,
      tool_count: ops.length,
      tools: found.tools,
      new_versions: found.tools.filter((t) => !before.has(t.operation)).map((t) => ({ tool_id: t.tool_id, schema_version: t.schema_version })),
    });
  }

  private settings(entry: FakeCatalogueEntry | undefined, body: unknown): Response {
    const enabled = (body as { enabled?: unknown } | undefined)?.enabled;
    if (typeof enabled !== "boolean") return this.host.error(422, "request.validation", { field: "enabled" });
    if (!this.host.may(CATALOGUE_MANAGE)) return this.host.error(403, "auth.forbidden");
    if (!entry) return this.host.error(404, "api_catalogue.not_found");
    if (entry.enabled !== enabled) Object.assign(entry, { enabled, settings_revision: entry.settings_revision + 1 });
    return this.host.json(this.summary(entry));
  }

  private importEntry(entry: FakeCatalogueEntry | undefined, body: unknown): Response {
    const b = (body ?? {}) as { operations?: unknown; connection_id?: string | null };
    if (!Array.isArray(b.operations) || b.operations.length === 0) return this.host.error(422, "request.validation", { field: "operations" });
    if (!entry) return this.host.error(404, "api_catalogue.not_found");
    // Off is refused for everyone, admins included, before anything else about the operations.
    if (!entry.enabled) return this.host.error(409, "api_catalogue.entry_disabled");
    const connection = b.connection_id ?? null;
    const keys = b.operations as string[];
    if (keys.some((k) => !entry.operations.some((o) => o.key === k))) return this.host.error(400, "openapi_import.unknown_operation");
    const tools = (list: string[]) =>
      list.map((key) => {
        const op = entry.operations.find((o) => o.key === key)!;
        return { tool_id: `${entry.slug}.${key}`, operation: key, method: op.method, path: op.path, schema_version: 1, effect: op.effect };
      });
    // One live import per entry and connection: importing again adds to it.
    const same = this.imports.find((i) => i.catalogue_entry === entry.slug && i.connection_id === connection);
    if (same) {
      const merged = [...new Set([...same.operations, ...keys])];
      Object.assign(same, { operations: merged, tools: tools(merged), updated_at: NOW });
      return this.host.json(same);
    }
    return this.host.json(
      this.plantImport(`catalogue:${entry.slug}`, keys, {
        name: entry.title,
        document_url: null,
        connection_id: connection,
        server_url: `https://${entry.server_host}`,
        tools: tools(keys),
        catalogue_entry: entry.slug,
      }),
    );
  }
}
