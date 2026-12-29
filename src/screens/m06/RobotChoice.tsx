// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The robot row** (mockup `robot-reroll-1229`, sections 1 and 2): the robot at 48 px, "Another robot" and any other
 * action beside it, and under them either a line of the place's own (the hint) or, once the robot changed, "Before:
 * [robot] Back to the previous one", which walks back every robot this person went through. New agent, a template's
 * form and the agent's Picture field draw it.
 *
 * The robot is decorative (`aria-hidden`), so the change is said in words in a polite status: "You picked another
 * robot." or "Back to the previous robot." Focus stays on the pressed button; when Back goes away (the first robot is
 * back), it moves to Another robot. A new robot comes in with a short scale and fade (`oaf-robot-swap`, 200 ms), none
 * under reduced motion. The note that another agent took the robot just before is an icon and plain words: no border,
 * no status colour (it is not an error: the stored robot is valid).
 */
import { Dices, Info, Undo2 } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import type { ApiErrorBody } from "../../api/errors";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/robotChoice.json";
import "./robotChoice.css";

addCatalogue(words);

/** What the last press did, for the status line: nothing yet, another robot, or back to the previous one. */
export type RobotMove = "picked" | "back" | null;

export interface RobotRowProps {
  /** The agent's id, or `""` for one not made yet: the robot is drawn from `seed`, else from it. */
  agentId: string;
  /** The robot shown now; `null` while the first one is read (an empty tile holds its place). */
  seed: string | null;
  /** The robots shown before, the last one most recent. */
  history: readonly string[];
  move: RobotMove;
  onAnother(): void;
  onBack(): void;
  /** No robot to offer yet: Another robot is busy. */
  waiting?: boolean;
  /** The batch could not be read: said under the row. */
  error?: ApiErrorBody | null;
  /** Shown under the buttons while there is no robot to go back to. */
  idle: ReactNode;
  /** More actions after Another robot (Use a picture…). */
  actions?: ReactNode;
  /** The robot was taken by another agent just before the save: the stored one shows with the note. */
  taken?: boolean;
  /** Labels the row as a group (the field's label). */
  labelledBy?: string;
  disabled?: boolean;
}

export function RobotRow({ agentId, seed, history, move, onAnother, onBack, waiting = false, error, idle, actions, taken = false, labelledBy, disabled = false }: RobotRowProps) {
  const t = useT();
  const another = useRef<HTMLButtonElement>(null);
  const backPressed = useRef(false);
  const previous = history.length > 0 ? history[history.length - 1] : null;
  // Back went away under the person's finger (the first robot is back): focus goes to Another robot.
  useEffect(() => {
    if (backPressed.current && previous === null) another.current?.focus();
    backPressed.current = false;
  }, [previous]);
  return (
    <div role="group" aria-labelledby={labelledBy} data-testid="robot-row" className="grid grid-cols-[auto_1fr] items-start gap-x-4 gap-y-3 tablet:items-center">
      <span className="row-span-2" data-testid="robot-row-robot" data-seed={seed ?? ""}>
        {seed === null && agentId === "" ? (
          <span aria-hidden className="oaf-robot-blank block size-12" />
        ) : (
          // Keyed by the seed, so a new robot comes in again; not on the first draw.
          <span key={seed ?? agentId} className={move ? "oaf-robot-swap block" : "block"}>
            <AgentRobotAvatar agentId={agentId} robotSeed={seed} size={48} />
          </span>
        )}
      </span>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Button ref={another} variant="secondary" busy={waiting} busyLabel={t("agents.avatar.another")} disabled={disabled} onClick={onAnother} data-robot-action="another">
          <Dices aria-hidden />
          {t("agents.avatar.another")}
        </Button>
        {actions}
      </div>
      <div className="min-h-5 text-sm text-fg-muted">
        <span role="status" className="sr-only">
          {move ? t(`agents.avatar.${move}`) : ""}
        </span>
        {previous !== null ? (
          <span className="inline-flex flex-wrap items-center gap-x-inline-sm gap-y-1">
            {t("agents.avatar.before")}
            <AgentRobotAvatar agentId={agentId} robotSeed={previous} size={20} />
            <Button
              variant="ghost"
              size="sm"
              disabled={disabled}
              data-robot-action="previous"
              onClick={() => {
                backPressed.current = true;
                onBack();
              }}
            >
              <Undo2 aria-hidden />
              {t("agents.avatar.previous")}
            </Button>
          </span>
        ) : (
          idle
        )}
      </div>
      {taken && (
        <p role="status" data-testid="robot-taken" className="col-start-2 flex items-start gap-inline-xs text-sm text-fg">
          <Info aria-hidden className="mt-0.5 size-icon-sm shrink-0" />
          {t("agents.avatar.taken")}
        </p>
      )}
      {error && (
        <div className="col-start-2">
          <ApiErrorMessage error={error} />
        </div>
      )}
    </div>
  );
}
