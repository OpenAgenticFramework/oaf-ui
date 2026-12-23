// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The files chosen for the next run and their upload (`AttachFiles` draws them).
 *
 * `upload` is called as the run starts and answers the references its input carries, in the order the
 * files were chosen. It throws the API's refusal of the first file that fails, so the caller starts no
 * run without a file the person asked for. A file already uploaded is not sent again: a retry carries
 * the same references, which keeps its input, and so its `Idempotency-Key`, the same.
 */
import { useEffect, useRef, useState } from "react";
import { MAX_RUN_FILES, uploadRunFile, type FileRef } from "../../api/attachments";
import { useApi } from "../../api/react";
import type { FileOwner } from "../../api/upload";

export interface Attachments {
  files: readonly File[];
  uploading: boolean;
  /** The name of the file whose upload failed, until the files change or are sent again. */
  failed: string | null;
  /** More files were chosen than a run takes; the first ones were kept. */
  tooMany: boolean;
  add(files: readonly File[]): void;
  remove(file: File): void;
  /** Lets go of the files; with `sent`, only of those, keeping any chosen since. */
  clear(sent?: readonly FileRef[]): void;
  /** The references to send, or `null` when the screen closed meanwhile: then nothing should start. */
  upload(): Promise<FileRef[] | null>;
}

export function useAttachments(owner: FileOwner): Attachments {
  const client = useApi();
  const [files, setFiles] = useState<readonly File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [tooMany, setTooMany] = useState(false);
  const stored = useRef(new WeakMap<File, FileRef>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return {
    files,
    uploading,
    failed,
    tooMany,
    add(more) {
      setFailed(null);
      setTooMany(files.length + more.length > MAX_RUN_FILES);
      setFiles([...files, ...more].slice(0, MAX_RUN_FILES));
    },
    remove(file) {
      setFailed(null);
      setTooMany(false);
      setFiles((now) => now.filter((f) => f !== file));
    },
    clear(sent) {
      const ids = sent && new Set(sent.map((f) => f.$file));
      setFailed(null);
      setTooMany(false);
      setFiles((now) => (ids ? now.filter((f) => !ids.has(stored.current.get(f)?.$file ?? "")) : []));
    },
    async upload() {
      if (files.length === 0) return [];
      setFailed(null);
      setTooMany(false);
      setUploading(true);
      const refs: FileRef[] = [];
      try {
        for (const file of files) {
          let ref = stored.current.get(file);
          if (!ref) {
            try {
              ref = await uploadRunFile(client, owner, file);
            } catch (thrown) {
              setFailed(file.name);
              throw thrown;
            }
            stored.current.set(file, ref);
          }
          if (!mounted.current) return null;
          refs.push(ref);
        }
        return refs;
      } finally {
        setUploading(false);
      }
    },
  };
}
