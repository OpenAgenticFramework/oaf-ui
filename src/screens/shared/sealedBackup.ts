// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A master key's sealed backup, as setup step 3 and Server, Keys hand it out and take it back. */

/**
 * `confirmMasterKeyBackup`'s body: the sealed file as a **file part**, and the passphrase beside it.
 *
 * Multipart, because the sealed backup is an upload. `openapi-fetch` passes a `FormData` through
 * untouched and leaves `Content-Type` unset, so the browser writes the boundary. The published
 * document describes this body as `application/x-www-form-urlencoded`, which cannot carry a file;
 * the service declares `sealed: UploadFile` under `Form()` and so parses multipart (oaf-api
 * `m03_vault/routes.py`). What goes on the wire is what the service accepts.
 *
 * Its own function so the shape can be asserted directly: a `Blob` or a `File` put into a
 * `FormData` **does not survive serialisation under jsdom** — every file part comes out empty, with
 * the filename replaced by `blob` — so the bytes reaching the server are a claim only a real
 * browser can settle (`e2e/setup.spec.ts`). The names and the file this builds are settled here.
 */
export function backupBody(file: File, passphrase: string): FormData {
  const form = new FormData();
  form.set("sealed", file, file.name);
  form.set("passphrase", passphrase);
  return form;
}

/**
 * Hands the sealed bytes to the browser as a download.
 *
 * An object URL rather than a data URL so the bytes are never put in the address bar. Revoked a
 * moment after the click rather than in the same tick, which some browsers have answered by
 * aborting the download; the page still does not hold the bytes alive for longer than that.
 */
export function saveFile(blob: Blob, filename: string): void {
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
