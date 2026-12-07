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
 */
import type { ApiClient } from "./client";
import type { ApiErrorBody } from "./errors";
import type { components } from "./schema";

export type FileMeta = components["schemas"]["FileMeta"];
export type FileOwner = components["schemas"]["OwnerBody"];

/** A refusal this side makes in M18's own words (its code is in the catalogues as `errors.<code>`). */
function fileError(code: "file.link_invalid" | "file.not_uploaded"): ApiErrorBody {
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

/** Uploads `file` for `owner` and answers it as stored, or throws the API's refusal. */
export async function uploadFile(client: ApiClient, owner: FileOwner, file: File): Promise<FileMeta> {
  const created = await client.POST("/v1/files", {
    body: { owner, name: file.name, content_type: file.type || "application/octet-stream", size: file.size },
  });
  if (!created.data) throw created.error;
  const { file: reserved, upload } = created.data;
  const query = uploadLinkQuery(upload.url, reserved.id);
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
