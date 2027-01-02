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
 * metadata (intent 3.5), not draft content: the page saves it on its own write at once (`onRobot`), it needs no new
 * version and is not an unpublished change. "Back to the previous one" walks back every robot of the session, also
 * after a save. When the save stored another robot than the one sent (another agent took it just before), the stored
 * one shows, with the note.
 *
 * Every change is said aloud (`SaidAloud`, always drawn, so a change of state does not lose it), and focus stays on
 * the equivalent action when the field changes state: "Change picture…" after an upload, "Use a picture…" after a
 * removal.
 */
import { ImageUp, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import { dropReservation, uploadFile, uploadRetryHelps, type ReservedUpload } from "../../api/upload";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { FieldError } from "../../ds/components/form";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { UploadRetry } from "../shared/UploadRetry";
import { ActivitySpinner } from "./ActivityLine";
import { ROBOT_GRID, RobotRow, SaidAloud, type RobotMove } from "./RobotChoice";
import { forgetLast, rememberLeft, useRemembered, useRobotSeeds, type RobotSaid } from "./robotSeeds";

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
  robotError,
}: {
  agentId: string;
  /** The draft's `avatar_seed`: its robot. */
  robotSeed: string;
  /** The draft's `avatar_file_id`, or an empty string for no picture. */
  fileId: string;
  editable: boolean;
  onChange(fileId: string): void;
  /** Another robot, or back to the previous one: the agent's new `avatar_seed`, saved on its own. */
  onRobot(seed: string): void;
  /** The last robot save was refused: said under the row. */
  robotError?: ApiErrorBody | null;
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
  /** A picture reserved under the agent whose bytes did not arrive: Try again carries on with it (oaf-ui#62). */
  const [reserved, setReserved] = useState<ReservedUpload | null>(null);
  const [move, setMove] = useState<RobotMove>(null);
  const [said, setSaid] = useState<RobotSaid | null>(null);
  const say = (next: Omit<RobotSaid, "n">) => setSaid((held) => ({ ...next, n: (held?.n ?? 0) + 1 }));
  const [removed, setRemoved] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const pictureAction = useRef<HTMLButtonElement>(null);
  // The field changes state under the person's action (an upload, a removal): focus goes to the same action there.
  const refocus = useRef(false);
  const set = fileId !== "";
  useEffect(() => {
    if (refocus.current) pictureAction.current?.focus();
    refocus.current = false;
  }, [set]);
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
    say({ text: t("agents.profile.avatar_uploading") });
    try {
      const stored = await uploadFile(client, { kind: "agent", id: agentId }, file, {
        resume: reserved,
        onReserved: (next) => {
          // Another file was picked after a stopped upload: its reservation is not carried on, so it goes.
          if (reserved !== null && reserved.meta.id !== next.meta.id) void dropReservation(client, reserved);
          setReserved(next);
        },
      });
      setReserved(null);
      setPicked(file.name);
      setRemoved(false);
      refocus.current = true;
      say({ text: t("agents.profile.avatar_chosen", { name: file.name }) });
      onChange(stored.id);
    } catch (thrown) {
      const refused = asErrorBody(thrown);
      // A reservation the service no longer holds cannot be carried on: the next pick reserves anew.
      if (refused.error.code === "file.not_found") setReserved(null);
      setError(refused);
    } finally {
      setBusy(false);
    }
  };
  const another = async () => {
    const from = robotSeed;
    const next = await seeds.take(from);
    if (next === undefined) return;
    rememberLeft(agentId, from);
    setMove("picked");
    say({ move: "picked" });
    setRemoved(false);
    onRobot(next);
  };
  const back = () => {
    const previous = history[history.length - 1];
    if (previous === undefined) return;
    forgetLast(agentId);
    setMove("back");
    say({ move: "back" });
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
    <Button ref={pictureAction} variant="secondary" disabled={busy} onClick={() => picker.current?.click()} data-robot-action="use">
      <ImageUp aria-hidden />
      {t(set ? "agents.profile.avatar_change" : "agents.profile.avatar_use")}
    </Button>
  );
  const labelId = `${ids}-label`;
  const hintId = `${ids}-hint`;
  const problemId = `${ids}-problem`;
  return (
    <div className="grid gap-stack-sm" data-testid="agent-picture-field">
      {editable && <SaidAloud said={said ? { text: said.text ?? (said.move ? t(`agents.avatar.${said.move}`) : ""), n: said.n } : null} />}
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
          onBack={back}
          onAnother={() => void another()}
          waiting={seeds.waiting}
          noneLeft={seeds.noneLeft}
          error={robotError ?? seeds.error}
          labelledBy={labelId}
          disabled={busy}
          taken={taken}
          actions={usePicture}
          // Said in its own line whatever the history, so "Before:" does not hide it.
          notice={status ?? (removed ? <span>{t("agents.profile.avatar_removed")}</span> : null)}
          idle={status || removed ? null : <span>{t("agents.profile.avatar_robot")}</span>}
        />
      ) : (
        <div role="group" aria-labelledby={labelId} className="oaf-robot-row">
          <div className={ROBOT_GRID}>
            <span className="row-span-2">
              <AgentRobotAvatar agentId={agentId} robotSeed={robotSeed} pictureFileId={fileId} size={48} />
            </span>
            {editable ? (
              // 36 px buttons whose 44 px regions touch, never overlap, also when they wrap (TOKENS.md "Sizes").
              <div className="flex flex-wrap items-center gap-hit-md">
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
                    refocus.current = true;
                    say({ text: t("agents.profile.avatar_removed") });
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
              <span className="text-sm text-fg-muted">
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
        </div>
      )}
      {problem && (
        <FieldError id={problemId} announce>
          {problem}
        </FieldError>
      )}
      {error && <ApiErrorMessage error={error} />}
      {/* The picture stopped half way: carry on with the same file, or drop its reservation (oaf-ui#62). */}
      {error && uploadRetryHelps(error) && editable && reserved !== null && (
        <UploadRetry
          reserved={reserved}
          busy={busy}
          onRetry={() => void choose(reserved.file)}
          onDiscarded={() => {
            setReserved(null);
            setError(null);
          }}
        />
      )}
    </div>
  );
}
