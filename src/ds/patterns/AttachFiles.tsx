// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Attach files**: the files a person hands a run at its start (oaf-ui#267), the same wherever a run
 * starts: Chat's composer, the agent's input form and the workflow's Run tab. `useAttachments` holds
 * them; this draws the button, the chosen files each with its Remove, and what went wrong.
 *
 * Nothing is uploaded until the run is started, so a file chosen by mistake never leaves the browser.
 */
import { Paperclip, X } from "lucide-react";
import { useRef } from "react";
import { MAX_RUN_FILES } from "../../api/attachments";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/attachFiles.json";
import { Button } from "../components/button";
import { FieldError } from "../components/form";
import type { Attachments } from "./useAttachments";

addCatalogue(words);

export function AttachFiles({ attachments, disabled = false }: { attachments: Attachments; disabled?: boolean }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const { files, uploading, failed, tooMany } = attachments;
  const held = disabled || uploading;
  return (
    <div className="grid gap-stack-xs" data-testid="attach-files">
      {files.length > 0 && (
        <ul aria-label={t("attach_files.list")} className="flex flex-wrap gap-inline-sm">
          {files.map((file, i) => (
            <li key={`${i}:${file.name}`} className="flex min-w-0 max-w-full items-center gap-inline-xs rounded-md border border-border bg-surface-muted ps-inline-sm text-sm text-fg">
              {/* A fixed limit, not the row's: a long name's own width would widen the panel past the screen. */}
              <span className="max-w-48 truncate" title={file.name}>
                {file.name}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="size-control-sm shrink-0"
                aria-label={t("attach_files.remove", { name: file.name })}
                disabled={held}
                onClick={() => {
                  attachments.remove(file);
                  // The button pressed goes with its file; focus stays in the form.
                  add.current?.focus();
                }}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          data-testid="attach-input"
          onChange={(e) => {
            attachments.add([...(e.target.files ?? [])]);
            // Emptied, so choosing the same file again after removing it is heard.
            e.target.value = "";
          }}
        />
        <Button ref={add} size="sm" variant="ghost" disabled={held} onClick={() => input.current?.click()}>
          <Paperclip aria-hidden />
          {t("attach_files.add")}
        </Button>
      </div>
      <p role="status" className="text-sm text-fg-muted empty:hidden">
        {uploading ? t("attach_files.uploading") : null}
      </p>
      {tooMany && <FieldError announce>{t("attach_files.too_many", { max: MAX_RUN_FILES })}</FieldError>}
      {failed !== null && <FieldError announce>{t("attach_files.failed", { name: failed })}</FieldError>}
    </div>
  );
}
