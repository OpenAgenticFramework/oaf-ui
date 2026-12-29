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
 *
 * **With no picture, the robot can change** (mockup `robot-reroll-1229` section 2): "Another robot" (a free robot of
 * the workspace, `robotSeeds.ts`) and "Use a picture…", which opens the file picker. With a picture: "Change
 * picture…", "Remove the picture" and the robot that comes back. The robot is the draft's `avatar_seed`, saved like
 * every other change (autosave, or Save); it is not draft content, so it needs no new version. "Back to the previous
 * one" walks back every robot of the session, also after a save. When the save stored another robot than the one
 * sent (another agent took it just before), the stored one shows, with the note.
 */
import { ImageUp, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { uploadFile } from "../../api/upload";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { FieldError } from "../../ds/components/form";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { ActivitySpinner } from "./ActivityLine";
import { RobotRow, type RobotMove } from "./RobotChoice";
import { forgetLast, rememberLeft, useRemembered, useRobotSeeds } from "./robotSeeds";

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
  onRobot,
}: {
  agentId: string;
  /** The draft's `avatar_seed`: its robot. */
  robotSeed: string;
  /** The draft's `avatar_file_id`, or an empty string for no picture. */
  fileId: string;
  editable: boolean;
  onChange(fileId: string): void;
  /** Another robot, or back to the previous one: the draft's new `avatar_seed`. */
  onRobot(seed: string): void;
}) {
  const t = useT();
  const client = useApi();
  const ids = useId();
  const [busy, setBusy] = useState(false);
  // The name of the image this person just picked, so the row says which one is about to be saved.
  const [picked, setPicked] = useState<string | null>(null);
  const [pickerKey, setPickerKey] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [move, setMove] = useState<RobotMove>(null);
  const [removed, setRemoved] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const set = fileId !== "";
  const { history, taken } = useRemembered(agentId);
  const seeds = useRobotSeeds(editable && !set, robotSeed);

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
      setRemoved(false);
      onChange(stored.id);
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };
  const another = () => {
    const next = seeds.take(robotSeed);
    if (next === undefined) return;
    rememberLeft(agentId, robotSeed);
    setMove("picked");
    setRemoved(false);
    onRobot(next);
  };
  const back = () => {
    const previous = history[history.length - 1];
    if (previous === undefined) return;
    forgetLast(agentId);
    setMove("back");
    setRemoved(false);
    onRobot(previous);
  };

  // Nothing to say on a read-only view with no picture: an empty row is not information.
  if (!editable && !set) return null;

  const status = busy ? (
    <span className="inline-flex items-center gap-inline-xs font-medium text-activity">
      <ActivitySpinner className="size-icon-sm shrink-0" />
      {t("agents.profile.avatar_uploading")}
    </span>
  ) : null;
  const usePicture = (
    <Button variant="secondary" disabled={busy} onClick={() => picker.current?.click()} data-robot-action="use">
      <ImageUp aria-hidden />
      {t(set ? "agents.profile.avatar_change" : "agents.profile.avatar_use")}
    </Button>
  );
  const labelId = `${ids}-label`;
  const hintId = `${ids}-hint`;
  const problemId = `${ids}-problem`;
  return (
    <div className="grid gap-stack-sm" data-testid="agent-picture-field">
      <div className="grid gap-stack-xs">
        <span id={labelId} className="text-sm font-medium text-fg">
          {t("agents.profile.avatar")}
        </span>
        {editable && (
          <p id={hintId} className="text-sm text-fg-muted">
            {t("agents.profile.avatar_hint")}
          </p>
        )}
      </div>
      {editable && (
        // The picker itself is hidden: "Use a picture…" and "Change picture…" open it.
        <input
          key={pickerKey}
          ref={picker}
          type="file"
          accept={ACCEPT}
          hidden
          aria-labelledby={labelId}
          aria-describedby={problem ? problemId : hintId}
          data-testid="agent-picture-input"
          onChange={(e) => void choose(e.target.files?.[0] ?? null)}
        />
      )}
      {!set && editable ? (
        <RobotRow
          agentId={agentId}
          seed={robotSeed}
          history={history}
          move={move}
          onAnother={another}
          onBack={back}
          waiting={seeds.waiting}
          error={seeds.error}
          labelledBy={labelId}
          disabled={busy}
          taken={taken}
          actions={usePicture}
          idle={status ?? <span role="status">{removed ? t("agents.profile.avatar_removed") : t("agents.profile.avatar_robot")}</span>}
        />
      ) : (
        <div role="group" aria-labelledby={labelId} className="grid grid-cols-[auto_1fr] items-start gap-x-4 gap-y-3 tablet:items-center">
          <span className="row-span-2">
            <AgentRobotAvatar agentId={agentId} robotSeed={robotSeed} pictureFileId={fileId} size={48} />
          </span>
          {editable ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {usePicture}
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setPicked(null);
                  setProblem(null);
                  // The picker is remade so choosing the same image again still fires a change.
                  setPickerKey((n) => n + 1);
                  setRemoved(true);
                  setMove(null);
                  onChange("");
                }}
              >
                <Trash2 aria-hidden />
                {t("agents.profile.avatar_remove")}
              </Button>
            </div>
          ) : (
            <span className="text-sm text-fg-muted">{t("agents.profile.avatar_set")}</span>
          )}
          {editable && (
            <span role="status" className="text-sm text-fg-muted">
              {status ?? (
                <>
                  {picked !== null ? t("agents.profile.avatar_chosen", { name: picked }) : t("agents.profile.avatar_set")}{" "}
                  <span className="inline-flex flex-wrap items-center gap-x-inline-sm align-middle">
                    {t("agents.profile.avatar_robot_back")}
                    <AgentRobotAvatar agentId={agentId} robotSeed={robotSeed} size={20} />
                  </span>
                </>
              )}
            </span>
          )}
        </div>
      )}
      {problem && (
        <FieldError id={problemId} announce>
          {problem}
        </FieldError>
      )}
      {error && <ApiErrorMessage error={error} />}
    </div>
  );
}
