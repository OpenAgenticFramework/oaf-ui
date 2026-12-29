// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent's picture** (`avatar_file_id`, oaf-ui#58): an image uploaded under this agent, named
 * on the draft by the id the upload answered with.
 *
 * The same rule the knowledge section states and for the same reason: **the id sent is always one
 * this screen just minted** (M18 `createFile` with owner `agent`, then the signed link), never one
 * typed or carried from elsewhere. The service still checks the caller can read the file, and a
 * refusal is shown by its key.
 *
 * **The upload happens when the image is picked; the draft is written when the person saves.** So
 * choosing a picture and then leaving without saving leaves a stored file nobody names — the same
 * shape a knowledge file has, and M18 expires an unpinned file. The alternative, uploading inside
 * the save, would make one PATCH into two writes that can half-fail, and the draft's save is one
 * write against one revision by design (`draft.ts`).
 *
 * **The result shows beside the choice**: the agent's avatar at 48 px with the draft's picture, or its
 * robot when there is none, exactly as every other place will draw it once saved.
 */
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { uploadFile } from "../../api/upload";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { Field } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { ActivitySpinner } from "./ActivityLine";

/** The image types the picker offers. M18 stores any file; these are the ones a picture may be. */
export const AVATAR_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const AVATAR_EXTENSIONS: readonly string[] = [".png", ".jpg", ".jpeg", ".webp", ".gif"];
const ACCEPT = [...AVATAR_EXTENSIONS, ...AVATAR_TYPES].join(",");

/** Whether the browser's type, or the name when it gives none, is one of the image kinds offered. */
export function avatarFileAllowed(file: File): boolean {
  if (file.type !== "") return AVATAR_TYPES.includes(file.type);
  return AVATAR_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext));
}

export function AgentAvatar({
  agentId,
  robotSeed,
  fileId,
  editable,
  onChange,
}: {
  agentId: string;
  /** The agent's `avatar_seed`: its robot. */
  robotSeed: string;
  /** The draft's `avatar_file_id`, or an empty string for no picture. */
  fileId: string;
  editable: boolean;
  onChange(fileId: string): void;
}) {
  const t = useT();
  const client = useApi();
  const [busy, setBusy] = useState(false);
  // The name of the image this person just picked, so the row says which one is about to be saved.
  const [picked, setPicked] = useState<string | null>(null);
  const [pickerKey, setPickerKey] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const set = fileId !== "";

  const choose = async (file: File | null) => {
    setError(null);
    setProblem(null);
    if (!file) return;
    if (!avatarFileAllowed(file)) {
      setProblem(t("agents.profile.avatar_type"));
      return;
    }
    setBusy(true);
    try {
      const stored = await uploadFile(client, { kind: "agent", id: agentId }, file);
      setPicked(file.name);
      onChange(stored.id);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  // Nothing to say on a read-only view with no picture: an empty row is not information.
  if (!editable && !set) return null;

  return (
    <div className="grid gap-stack-sm" data-testid="agent-picture-field">
      {editable && (
        <Field label={t("agents.profile.avatar")} description={t("agents.profile.avatar_hint")} error={problem ?? undefined} className="sm:max-w-sm">
          {(p) => (
            <Input
              {...p}
              key={pickerKey}
              type="file"
              accept={ACCEPT}
              disabled={busy}
              className="h-auto py-1.5"
              onChange={(e) => void choose(e.target.files?.[0] ?? null)}
            />
          )}
        </Field>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm text-fg-muted">
        <AgentRobotAvatar agentId={agentId} robotSeed={robotSeed} pictureFileId={fileId} size={48} />
        {/* Uploading is the activity look: a turning spinner and the words, in the activity tone. */}
        <span role="status" className={busy ? "inline-flex items-center gap-inline-xs font-medium text-activity" : undefined}>
          {busy && <ActivitySpinner className="size-icon-sm shrink-0" />}
          {busy
            ? t("agents.profile.avatar_uploading")
            : picked !== null && set
              ? t("agents.profile.avatar_chosen", { name: picked })
              : set
                ? t("agents.profile.avatar_set")
                : t("agents.profile.avatar_none")}
        </span>
        {editable && set && (
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              setPicked(null);
              setProblem(null);
              // The picker is remade so choosing the same image again still fires a change.
              setPickerKey((n) => n + 1);
              onChange("");
            }}
          >
            <Trash2 aria-hidden />
            {t("agents.profile.avatar_remove")}
          </Button>
        )}
      </div>
      {error && <ApiErrorMessage error={error} />}
    </div>
  );
}
