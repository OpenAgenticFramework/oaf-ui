// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What the export and import screens share** (oaf-ui#73, over oaf-api#98's three operations):
 * the shapes, the two addresses, the reads, the file on disk, and every refusal in plain words.
 *
 * The operations are `exportDefinitions` (POST `/v1/definitions/export`),
 * `previewDefinitionImport` and `importDefinitions`. The file the first one answers with is the file
 * the other two take back, unchanged: it holds no secret the platform keeps and no id of a
 * connection, a provider, a file, a person or a workspace, so a connection is a **named blank** with
 * its kind and a model is a name and its provider's kind. Inside the file the definitions point at
 * each other by local name.
 *
 * **Both screens load with their address and carry their own words** (`i18n/lazy/portability.json`).
 * The first load measured 298.7 KB gzip of a 300 KB budget on the commit this was built on, so
 * nothing here may be reached from the entry script: `ListActions` is the one piece the two lists
 * import, and it is lazy too, which is why even the two button labels live in the lazy catalogue
 * rather than in `en.json`.
 *
 * **A refusal is said by its code and its details, never by parsing `message`** (ADR 0007 point 5).
 * `request.validation` is the same code for eleven different things here, so the detail is the whole
 * of the message: `reason` names which, and `refusalOf` turns the pair into one key and its values.
 * A code this screen has no better words for is left to `ApiErrorMessage`, which already says
 * `auth.forbidden`, `agent.not_found`, `connection.not_found`, `connection.use_forbidden` and
 * `provider.not_found` in plain words.
 */
import { queryOptions } from "@tanstack/react-query";
import type { ApiClient } from "../../api/client";
import type { ApiErrorBody } from "../../api/errors";
import type { components } from "../../api/schema";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/portability.json";

addCatalogue(words);

type Schemas = components["schemas"];
export type DefinitionBundle = Schemas["DefinitionBundle"];
export type BundleAgent = Schemas["BundleAgent"];
export type BundleWorkflow = Schemas["BundleWorkflow"];
export type ConnectionBlank = Schemas["BundleConnectionBlank"];
export type ModelBlank = Schemas["BundleModelBlank"];
export type ImportPreview = Schemas["DefinitionImportPreview"];
export type MissingDependency = Schemas["MissingDependency"];
export type SecretsNote = Schemas["SecretsNote"];
export type ImportedDefinitions = Schemas["ImportedDefinitions"];
export type ModelChoice = Schemas["ImportedModelChoice"];

/** The addresses, from the one module `App.tsx` may import without pulling this one in. */
export {
  AGENT_EXPORT_PATH,
  AGENT_IMPORT_PATH,
  WORKFLOW_EXPORT_PATH,
  WORKFLOW_IMPORT_PATH,
  exportOneAgentPath,
  exportOneWorkflowPath,
  exportPath,
  importPath,
  listPath,
  type Area,
} from "./paths";

/**
 * How many of each kind one file takes (`ExportDefinitionsRequest`, `maxItems: 50`).
 *
 * Held here as well as by the service so the screen can say so before the call rather than after a
 * refusal: `too_many_items` with fifty-one ticked is a round trip that teaches nothing. **What the
 * service counts is the file, dependencies included**, so a pick inside this cap can still be
 * refused — the screen says the refusal, it does not pretend to predict it.
 */
export const PICK_CAP = 50;

/**
 * The largest file this screen reads into the page at all.
 *
 * The service's own limit is on the canonical JSON and is reported by `request.too_large` with the
 * number in it, which is the limit that decides anything. This one only stops a mistaken pick — a
 * video, a database dump — from being parsed in the tab. It is deliberately far above any file an
 * export writes, so a real export is never refused here.
 */
export const FILE_BYTES_CAP = 8 * 1024 * 1024;

/** The two lists the Export screen picks from, read in full a page at a time, with the walk capped. */
const PAGE = 100;
const MAX_PAGES = 10;

export interface Pickable {
  id: string;
  name: string;
  state: "draft" | "published";
}

async function readAllPages(read: (cursor: string | undefined) => Promise<{ data?: { items: Pickable[]; next_cursor?: string | null }; error?: unknown }>): Promise<Pickable[]> {
  const items: Pickable[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await read(cursor);
    if (!data) throw error;
    items.push(...data.items);
    cursor = data.next_cursor ?? undefined;
    if (!cursor) break;
  }
  return items;
}

export const EXPORT_AGENTS_KEY = ["portability", "agents"] as const;
export const EXPORT_WORKFLOWS_KEY = ["portability", "workflows"] as const;

export function pickableAgentsQuery(client: ApiClient) {
  return queryOptions({
    queryKey: EXPORT_AGENTS_KEY,
    queryFn: () => readAllPages((cursor) => client.GET("/v1/agents", { params: { query: { limit: PAGE, cursor } } })),
  });
}

export function pickableWorkflowsQuery(client: ApiClient) {
  return queryOptions({
    queryKey: EXPORT_WORKFLOWS_KEY,
    queryFn: () => readAllPages((cursor) => client.GET("/v1/workflows", { params: { query: { limit: PAGE, cursor } } })),
  });
}

/** The name the download is offered under; the date so two files in a folder can be told apart. */
export function bundleFileName(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `oaf-definitions-${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}.json`;
}

/**
 * Hands the file to the browser as a download.
 *
 * An object URL rather than a data URL, so the bytes are never put in the address bar, and revoked a
 * moment later rather than in the same tick — some browsers answer an immediate revoke by abandoning
 * the download. The same shape as the sealed master-key backup's download.
 */
export function saveBundle(bundle: DefinitionBundle, filename: string): void {
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Why a chosen file was not even sent: said here, because no request was made to answer it. */
export type FileProblem = "not_json" | "not_a_bundle" | "file_too_big";

/**
 * A chosen file as a bundle, or why it is not one.
 *
 * **Deliberately liberal.** The only thing checked here is whether this is an export at all: an
 * object with a whole `format_version`. Everything else — a version this release does not read, a
 * file over the service's limit, one nested too deep, one carrying an identifier of the install it
 * came from — is the service's to refuse, and each of those refusals has its own plain words. A
 * client that checked `format_version === 1` itself would answer "not an export" to a file whose
 * real problem is "written by a newer release", which is a different thing to do about it.
 */
export function readBundle(text: string): { bundle: DefinitionBundle } | { problem: FileProblem } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { problem: "not_json" };
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return { problem: "not_a_bundle" };
  const version = (parsed as { format_version?: unknown }).format_version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) return { problem: "not_a_bundle" };
  return { bundle: parsed as DefinitionBundle };
}

/** One line of plain words for a refusal: a catalogue key and what it interpolates. */
export interface Refusal {
  key: string;
  vars?: Record<string, string | number>;
}

/** The `details.reason` values `request.validation` carries on these three operations. */
const REASONS = [
  "unsupported",
  "too_many_items",
  "empty",
  "required",
  "duplicate_name",
  "unknown_reference",
  "holds_an_identifier",
  "too_deep",
  "missing",
  "unknown",
  "connection_kind",
] as const;
type Reason = (typeof REASONS)[number];

/** A detail shown to a person at all: short, and nothing that could be mistaken for markup. */
const PLAIN = /^[\w .:@/+-]{1,120}$/;
const plain = (value: unknown): value is string => typeof value === "string" && PLAIN.test(value);

/** `details.missing` as one readable list: it carries refs, or the preview's `{kind, ref}` rows. */
function missingRefs(details: Record<string, unknown>): string[] {
  const list = details.missing;
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => (plain(entry) ? entry : typeof entry === "object" && entry !== null && plain((entry as { ref?: unknown }).ref) ? ((entry as { ref: string }).ref) : null))
    .filter((ref): ref is string => ref !== null);
}

/**
 * A refusal as one line of plain words, or `null` to leave it to `ApiErrorMessage`.
 *
 * `null` is the right answer for every code whose own catalogue text already says the thing —
 * `auth.forbidden`, `agent.not_found`, `connection.not_found`, `connection.use_forbidden`,
 * `provider.not_found` — and for anything unforeseen, which must reach the general fallback with its
 * request id rather than be dressed up as one of these.
 */
export function refusalOf(error: ApiErrorBody): Refusal | null {
  const { code } = error.error;
  const details = (error.error.details ?? {}) as Record<string, unknown>;
  if (code === "request.validation") {
    const reason = REASONS.find((r) => r === details.reason) as Reason | undefined;
    if (reason === undefined) return { key: "portability.refusal.other" };
    if (reason === "connection_kind")
      return plain(details.expected)
        ? { key: "portability.refusal.connection_kind", vars: { expected: details.expected } }
        : { key: "portability.refusal.connection_kind_any" };
    return { key: `portability.refusal.${reason}` };
  }
  if (code === "request.too_large") {
    const limit = details.limit;
    return typeof limit === "number" && Number.isFinite(limit)
      ? { key: "portability.refusal.too_large", vars: { limit } }
      : { key: "portability.refusal.too_large_any" };
  }
  if (code === "tool.version_not_found" || code === "workflow.node_kind_not_found") {
    const refs = missingRefs(details);
    const key = code === "tool.version_not_found" ? "portability.refusal.tool_missing" : "portability.refusal.node_kind_missing";
    // Nothing nameable in the details leaves the general fallback, which at least carries the id.
    return refs.length === 0 ? null : { key, vars: { refs: refs.join(", ") } };
  }
  if (code === "workflow.not_found") return { key: "portability.refusal.workflow_not_found" };
  return null;
}

/**
 * The names in `bundle` that the person did not pick: a workflow's agents, a child agent, a
 * sub-workflow, an error workflow. This is the "what else goes in because it is used" the review
 * shows, and it is read from the answer rather than worked out here — the service decides what a
 * definition depends on.
 *
 * **Matched by name, because the file holds no ids.** Two items of the same kind with the same name
 * cannot be told apart this way; the service refuses such a file with `duplicate_name`, so inside a
 * file that imports at all the names are unique.
 */
export function addedBecauseUsed(bundle: DefinitionBundle, picked: { agents: readonly string[]; workflows: readonly string[] }): { agents: string[]; workflows: string[] } {
  const chosenAgents = new Set(picked.agents);
  const chosenWorkflows = new Set(picked.workflows);
  return {
    agents: (bundle.agents ?? []).map((a) => a.name).filter((name) => !chosenAgents.has(name)),
    workflows: (bundle.workflows ?? []).map((w) => w.name).filter((name) => !chosenWorkflows.has(name)),
  };
}

/** Each item of the file that left something behind, with what it left. */
export function leftOutOf(bundle: DefinitionBundle): { name: string; things: string[] }[] {
  return [...(bundle.agents ?? []), ...(bundle.workflows ?? [])]
    .map((item) => ({ name: item.name, things: item.left_out ?? [] }))
    .filter((item) => item.things.length > 0);
}

/** Each item of the file that carries values a person typed, with where they are. */
export function mayHoldSecretsOf(bundle: DefinitionBundle): { name: string; where: string[] }[] {
  return [...(bundle.agents ?? []), ...(bundle.workflows ?? [])]
    .map((item) => ({ name: item.name, where: item.may_hold_secrets ?? [] }))
    .filter((item) => item.where.length > 0);
}

/**
 * What one `left_out` entry says, in words. The service's list is not an enumeration this UI can
 * close over, so a value with no translation is shown as it came rather than dropped: a thing left
 * out of the file and not named is worse than one named in the service's own word for it.
 */
export function leftOutText(t: (key: string) => string, exists: (key: string) => boolean, value: string): string {
  const key = `portability.left_out.${value}`;
  return exists(key) ? t(key) : value;
}

/** The answers one import holds: a connection id per connection blank, a model per model blank. */
export interface Answers {
  connections: Record<string, string>;
  models: Record<string, ModelChoice | undefined>;
}

export const noAnswers = (): Answers => ({ connections: {}, models: {} });

/**
 * Whether every blank the file lists has been answered. The service refuses a blank left unanswered
 * (`missing`) and an answer for a blank that does not exist (`unknown`), so the button waits rather
 * than sending a request that cannot succeed.
 */
export function answersComplete(preview: ImportPreview, answers: Answers): boolean {
  const connections = preview.connections ?? [];
  const models = preview.models ?? [];
  return (
    connections.every((blank) => (answers.connections[blank.name] ?? "") !== "") &&
    models.every((blank) => answers.models[blank.name] !== undefined)
  );
}

/** The `importDefinitions` body: the file as it was read, and one answer per blank it lists. */
export function importBody(bundle: DefinitionBundle, preview: ImportPreview, answers: Answers): { bundle: DefinitionBundle; connections: Record<string, string>; models: Record<string, ModelChoice> } {
  const connections: Record<string, string> = {};
  for (const blank of preview.connections ?? []) {
    const chosen = answers.connections[blank.name];
    if (chosen) connections[blank.name] = chosen;
  }
  const models: Record<string, ModelChoice> = {};
  for (const blank of preview.models ?? []) {
    const chosen = answers.models[blank.name];
    if (chosen) models[blank.name] = chosen;
  }
  return { bundle, connections, models };
}

/** A model blank's answer as one value a `Select` can hold, and back. */
export const modelValue = (choice: ModelChoice): string => `${choice.provider_id}\u0000${choice.model_name}`;
export function modelFromValue(value: string): ModelChoice | undefined {
  const at = value.indexOf("\u0000");
  if (at <= 0 || at === value.length - 1) return undefined;
  return { provider_id: value.slice(0, at), model_name: value.slice(at + 1) };
}
