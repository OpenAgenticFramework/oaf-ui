// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **M18 upload** (`createFile`, then `uploadFileContent` through the link it answers with).
 *
 * `createFile` reserves the file for an owner the caller can see and answers a signed upload link on
 * the API's own origin: `/v1/files/{id}/content?link=…&secret=…&sig=…`. The bytes go to that route
 * through the generated client, so the path is the contract's and only the link's three query fields
 * are taken from the answer. The link's credential is the query; it is never stored, logged or shown.
 *
 * The answer is the file as stored. A file that is not `stored` afterwards is refused with
 * `file.not_uploaded`, so a caller never hands on the id of a file whose bytes did not arrive.
 *
 * **Carrying on after a failed upload** (oaf-ui#62, M18 `createUploadLink`): a reserved file whose bytes did not
 * arrive stays `pending`, and its first link lasts at most 15 minutes and serves once. A caller that keeps the
 * reservation (`onReserved`) can hand it back (`resume`): the same file then gets a fresh link instead of a second
 * reservation, so a retry leaves no pending file behind. A reservation the service no longer holds answers
 * `file.not_found`, which the caller shows and then forgets; bytes that did arrive after all (`file.already_uploaded`)
 * answer the stored file.
 */
import type { ApiClient } from "./client";
import type { ApiErrorBody } from "./errors";
import type { components } from "./schema";

export type FileMeta = components["schemas"]["FileMeta"];
export type FileOwner = components["schemas"]["OwnerBody"];

/** A refusal this side makes in M18's own words (its code is in the catalogues as `errors.<code>`). */
function fileError(code: "file.link_invalid" | "file.not_uploaded" | "file.upload_finishing"): ApiErrorBody {
  return { error: { code, message: code, message_key: `errors.${code}`, details: {}, request_id: "" } };
}

/** The link's three query fields, or `null` when the answer is not an upload link of this file. */
export function uploadLinkQuery(url: string, fileId: string): { link: string; secret: string; sig: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(url, "http://relative.invalid");
  } catch {
    return null;
  }
  if (!parsed.pathname.endsWith(`/v1/files/${encodeURIComponent(fileId)}/content`)) return null;
  const link = parsed.searchParams.get("link");
  const secret = parsed.searchParams.get("secret");
  const sig = parsed.searchParams.get("sig");
  return link && secret && sig ? { link, secret, sig } : null;
}

/** A file reserved for an owner, with the picked file its bytes come from: what a retry carries on with. */
export interface ReservedUpload {
  meta: FileMeta;
  file: File;
}

export interface UploadOptions {
  /** A reservation of this same picked file whose upload did not finish: it gets a fresh link, not a second reservation. */
  resume?: ReservedUpload | null;
  /** Told of a new reservation before its bytes are sent, so a failed upload can be carried on. */
  onReserved?: (reserved: ReservedUpload) => void;
}

/** A fresh upload link for a reservation, or the file when its bytes did arrive after all. */
async function freshLink(client: ApiClient, reserved: FileMeta): Promise<{ url: string } | { stored: FileMeta }> {
  const again = await client.POST("/v1/files/{file_id}/upload-link", { params: { path: { file_id: reserved.id } } });
  if (again.data) return { url: again.data.url };
  if (again.error.error.code === "file.already_uploaded") {
    const got = await client.GET("/v1/files/{file_id}", { params: { path: { file_id: reserved.id } } });
    if (got.data?.state === "stored") return { stored: got.data };
    // Still pending: another live link holds the upload (M18 `_claim`), which is still finishing, not done.
    if (got.data?.state === "pending") throw fileError("file.upload_finishing");
  }
  throw again.error;
}

/**
 * Whether trying the same upload again can help: not for a file the service refuses for its size, which every retry
 * would repeat (`file.too_large`, `file.size_mismatch`). The rest (a lost connection, a busy service, an expired or
 * used link, bytes that did not all arrive) can go through on a fresh link.
 */
export function uploadRetryHelps(refused: ApiErrorBody): boolean {
  return !["file.too_large", "file.size_mismatch"].includes(refused.error.code);
}

/**
 * Drops a reservation nobody will carry on with (another file was picked), best effort: a pending file left behind
 * would only wait for the sweep, so a refusal here is not the person's problem.
 */
export async function dropReservation(client: ApiClient, reserved: ReservedUpload): Promise<void> {
  try {
    await client.DELETE("/v1/files/{file_id}", { params: { path: { file_id: reserved.meta.id } } });
  } catch {
    // Best effort, see above.
  }
}

/** Uploads `file` for `owner` and answers it as stored, or throws the API's refusal. */
export async function uploadFile(client: ApiClient, owner: FileOwner, file: File, options: UploadOptions = {}): Promise<FileMeta> {
  const resume = options.resume?.file === file && options.resume.meta.state === "pending" ? options.resume.meta : null;
  let reserved: FileMeta;
  let url: string;
  if (resume) {
    const link = await freshLink(client, resume);
    if ("stored" in link) return link.stored;
    reserved = resume;
    url = link.url;
  } else {
    const created = await client.POST("/v1/files", {
      body: { owner, name: file.name, content_type: file.type || "application/octet-stream", size: file.size },
    });
    if (!created.data) throw created.error;
    reserved = created.data.file;
    url = created.data.upload.url;
    options.onReserved?.({ meta: reserved, file });
  }
  const query = uploadLinkQuery(url, reserved.id);
  if (!query) throw fileError("file.link_invalid");
  const stored = await client.PUT("/v1/files/{file_id}/content", {
    params: { path: { file_id: reserved.id }, query },
    // The route reads the raw bytes; the document names no request body for it.
    body: file as never,
    bodySerializer: (body: unknown) => body as BodyInit,
    headers: { "content-type": file.type || "application/octet-stream" },
  });
  if (!stored.data) throw stored.error;
  if (stored.data.state !== "stored") throw fileError("file.not_uploaded");
  return stored.data;
}
