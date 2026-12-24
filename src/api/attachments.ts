// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Files a person hands a run at its start** (oaf-ui#267, oaf-box#16). A file is uploaded for the agent
 * or workflow being run and named in the run's input by reference (M18 `FileRef`). M9 looks for those
 * references at any depth, checks the person may read each, and lets the run read them.
 *
 * They travel under one key, `files`, beside the message or the form's fields: the engine shows the
 * agent every input key, so it sees each file's id and name next to what was asked.
 */
import type { ApiClient } from "./client";
import type { components } from "./schema";
import { uploadFile, type FileOwner } from "./upload";

export type FileRef = components["schemas"]["FileRef"];

/** The input key the attached files travel in. */
export const FILES_INPUT_FIELD = "files";
/** M18 `MAX_GRANTED_RUN_FILES`: a start that names more is refused. */
export const MAX_RUN_FILES = 20;

function isFileRef(value: unknown): value is FileRef {
  return typeof value === "object" && value !== null && typeof (value as { $file?: unknown }).$file === "string" && typeof (value as { name?: unknown }).name === "string";
}

/** The files' names when `value` is a list of files (what a person is shown instead of its JSON), else `null`. */
export function fileNames(value: unknown): string | null {
  return Array.isArray(value) && value.length > 0 && value.every(isFileRef) ? value.map((f) => f.name).join(", ") : null;
}

/** `input` with the files in it; `input` untouched when there are none. */
export function withFiles(input: Record<string, unknown> | undefined, files: readonly FileRef[]): Record<string, unknown> | undefined {
  return files.length === 0 ? input : { ...input, [FILES_INPUT_FIELD]: [...files] };
}

/** `input` without its attached files; a `files` value that is not a list of files is the caller's own and stays. */
export function withoutFiles(input: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (input === undefined || fileNames(input[FILES_INPUT_FIELD]) === null) return input;
  return Object.fromEntries(Object.entries(input).filter(([name]) => name !== FILES_INPUT_FIELD));
}

/**
 * A stored user turn as the person sent it. The engine keeps a turn as one text: the message, a blank
 * line, then every other input key as one line of JSON. When that JSON names attached files they are
 * said by name, and any other key stays in the text; every other text is returned as it is.
 */
export function readStoredTurn(text: string): { text: string; files: readonly FileRef[] } {
  const asIs = { text, files: [] };
  const gap = text.lastIndexOf("\n\n");
  const message = gap === -1 ? "" : text.slice(0, gap);
  let others: unknown;
  try {
    others = JSON.parse(gap === -1 ? text : text.slice(gap + 2));
  } catch {
    return asIs;
  }
  if (typeof others !== "object" || others === null || Array.isArray(others)) return asIs;
  const input = others as Record<string, unknown>;
  const files = input[FILES_INPUT_FIELD];
  if (fileNames(files) === null) return asIs;
  const rest = withoutFiles(input)!;
  const left = Object.keys(rest).length === 0 ? "" : JSON.stringify(rest);
  return { text: [message, left].filter((part) => part !== "").join("\n\n"), files: files as FileRef[] };
}

/**
 * Whether a start with this declared input takes attached files: a schema that closes its object
 * (`additionalProperties: false`), limits what else it holds, or uses `files` for something of its own
 * would have the start refused, so no file is offered there.
 */
export function admitsFiles(schema: Record<string, unknown> | null | undefined): boolean {
  if (!schema) return true;
  if (schema.additionalProperties !== undefined && schema.additionalProperties !== true) return false;
  const properties = schema.properties;
  return typeof properties !== "object" || properties === null || !(FILES_INPUT_FIELD in properties);
}

/** Uploads `file` for `owner` and answers the reference the run's input carries. */
export async function uploadRunFile(client: ApiClient, owner: FileOwner, file: File): Promise<FileRef> {
  const stored = await uploadFile(client, owner, file);
  return { $file: stored.id, name: stored.name, content_type: stored.content_type, size: stored.size };
}
