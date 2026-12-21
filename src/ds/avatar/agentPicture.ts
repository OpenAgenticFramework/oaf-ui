// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent's uploaded picture** (`avatar_file_id`), as an address an `<img>` may show.
 *
 * The bytes are not behind the session's credential: `POST /v1/files/{id}/download-link` (which checks
 * the person may read the agent) answers a signed link on the API's own origin, valid 15 minutes and
 * reusable until then (oaf-api M18). The link cannot go into `<img src>`: the API may be on another
 * origin and the CSP allows images only from `'self'`, `data:` and `blob:`. So, as `upload.ts` does for
 * the other direction, only the link's three query fields are taken from the answer, the bytes are read
 * through the generated client (`GET /v1/files/{id}/content`, the contract's path on the API's origin)
 * and shown from a `blob:` address.
 *
 * The file's size is read first and a file past `PICTURE_MAX_BYTES` is never downloaded.
 *
 * **One read per file per session.** A file's bytes never change (a new picture is a new file id), so
 * the address is kept for the session (`staleTime` and `gcTime` infinite) and every avatar of that
 * agent shares it. A refusal or a failure is the answer for the session too (`retry: false`): the
 * avatar shows the robot, which it was showing already.
 */
import { useQuery } from "@tanstack/react-query";
import type { ApiClient } from "../../api/client";
import { uploadLinkQuery } from "../../api/upload";

/** Larger than any picture a person would pick for an avatar; past it, the robot stays. */
export const PICTURE_MAX_BYTES = 5 * 1024 * 1024;

export const agentPictureKey = (fileId: string) => ["agent-picture", fileId] as const;

/** The picture's bytes as a `blob:` address; throws on any refusal, so the caller keeps the robot. */
export async function readAgentPicture(client: ApiClient, fileId: string): Promise<string> {
  // The size first (`getFile`, the same read rule as the link): the API keeps files far larger than
  // any avatar, and every reader of the agent would otherwise download one whole before dropping it.
  const meta = await client.GET("/v1/files/{file_id}", { params: { path: { file_id: fileId } } });
  if (!meta.data) throw meta.error ?? new Error("picture refused");
  if (meta.data.size === 0 || meta.data.size > PICTURE_MAX_BYTES) throw new Error("picture size");
  const link = await client.POST("/v1/files/{file_id}/download-link", { params: { path: { file_id: fileId } } });
  if (!link.data) throw link.error ?? new Error("download link refused");
  // The same three fields an upload link has; anything else in the answer is not used.
  const query = uploadLinkQuery(link.data.url, fileId);
  if (!query) throw new Error("not a download link of this file");
  const bytes = await client.GET("/v1/files/{file_id}/content", { params: { path: { file_id: fileId }, query }, parseAs: "blob" });
  const blob = bytes.data as Blob | undefined;
  if (!blob) throw bytes.error ?? new Error("picture refused");
  if (blob.size === 0 || blob.size > PICTURE_MAX_BYTES) throw new Error("picture size");
  return URL.createObjectURL(blob);
}

/** The picture's address once read; `undefined` while reading, with no file, or when it cannot be read. */
export function useAgentPicture(client: ApiClient, fileId: string): string | undefined {
  const query = useQuery({
    queryKey: agentPictureKey(fileId),
    // No abort signal on purpose: an avatar scrolled away or remounted must not cancel a read that
    // another avatar of the same agent, or the next mount, will want (one read per file per session).
    queryFn: () => readAgentPicture(client, fileId),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    retryOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return query.data;
}
