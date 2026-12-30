// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The robot row** (mockup `robot-reroll-1229`, sections 1 and 2): the robot at 48 px, "Another robot" and any other
 * action beside it, and under them either a line of the place's own (the hint) or, once the robot changed, "Before:
 * [robot] Back to the previous one", which walks back every robot this person went through. New agent, a template's
 * form and the agent's Picture field draw it.
 *
 * The robot is decorative (`aria-hidden`), so the change is said in words in a polite status: "You picked another
 * robot." or "Back to the previous robot.", every time (two regions take turns, `SaidAloud`). Focus stays on the pressed button; when Back goes away (the first robot is
 * back), it moves to Another robot. A new robot comes in with a short scale and fade (`oaf-robot-swap`, 200 ms), none
 * under reduced motion. The note that another agent took the robot just before is an icon and plain words: no border,
 * no status colour (it is not an error: the stored robot is valid).
 */
import { Dices, Info, Undo2 } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import type { ApiErrorBody } from "../../api/errors";
import { AgentRobotAvatar } from "../../ds/avatar";
import { Button } from "../../ds/components/button";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { cn } from "../../ds/cn";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/robotChoice.json";
import type { RobotSaid } from "./robotSeeds";
import "./robotChoice.css";

addCatalogue(words);

/** What the last press did: nothing yet, another robot, or back to the previous one (the swap's motion). */
export type RobotMove = "picked" | "back" | null;

export interface RobotRowProps {
  /** The agent's id, or `""` for one not made yet: the robot is drawn from `seed`, else from it. */
  agentId: string;
  /** The robot shown now; `null` while the first one is read (an empty tile holds its place). */
  seed: string | null;
  /** The robots shown before, the last one most recent. */
  history: readonly string[];
  move: RobotMove;
  /** The last thing said in the status line (each action counted, so a repeat is announced again); left out where the place says it. */
  said?: RobotSaid | null;
  onAnother(): void;
  onBack(): void;
  /** No robot to offer yet: Another robot is busy. */
  waiting?: boolean;
  /** The workspace has no other free robot now: Another robot is disabled, with the reason. */
  noneLeft?: boolean;
  /** The batch could not be read: said under the row (a press reads again). */
  error?: ApiErrorBody | null;
  /** Shown under the buttons while there is no robot to go back to. */
  idle: ReactNode;
  /** Shown under the buttons whatever the history (the picture removed): its own line, above "Before:". */
  notice?: ReactNode;
  /** More actions after Another robot (Use a picture…). */
  actions?: ReactNode;
  /** The robot was taken by another agent just before the save: the stored one shows with the note. */
  taken?: boolean;
  /** Labels the row as a group (the field's label). */
  labelledBy?: string;
  disabled?: boolean;
}

/** The robot row's grid: the robot in the first column, the actions and the lines under them in the second. */
export const ROBOT_GRID = "oaf-robot-row__grid grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 tablet:items-center";

/**
 * Two live regions taking turns: a screen reader announces a change of text, so the same words twice in a row
 * ("You picked another robot.") would be said once. Each action writes into the other region.
 */
export function SaidAloud({ said }: { said: { text: string; n: number } | null }) {
  return (
    <>
      <span role="status" className="sr-only" data-testid="robot-said-a">
        {said && said.n % 2 === 1 ? said.text : ""}
      </span>
      <span role="status" className="sr-only" data-testid="robot-said-b">
        {said && said.n % 2 === 0 ? said.text : ""}
      </span>
    </>
  );
}

export function RobotRow({ agentId, seed, history, move, said, onAnother, onBack, waiting = false, noneLeft = false, error, idle, notice, actions, taken = false, labelledBy, disabled = false }: RobotRowProps) {
  const t = useT();
  const another = useRef<HTMLButtonElement>(null);
  const backPressed = useRef(false);
  const previous = history.length > 0 ? history[history.length - 1] : null;
  // Back went away under the person's finger (the first robot is back): focus goes to Another robot.
  useEffect(() => {
    if (backPressed.current && previous === null) another.current?.focus();
    backPressed.current = false;
  }, [previous]);
  const words = said ? { text: said.text ?? (said.move ? t(`agents.avatar.${said.move}`) : ""), n: said.n } : null;
  const noneId = useId();
  return (
    // Beside the robot while there is room; under it when the text is large for the width (robotChoice.css).
    <div role="group" aria-labelledby={labelledBy} data-testid="robot-row" className="oaf-robot-row">
      <div className={ROBOT_GRID}>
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
        {/* 36 px buttons whose 44 px regions touch, never overlap, also when they wrap (TOKENS.md "Sizes"). */}
        <div className="flex flex-wrap items-center gap-hit-md">
          <Button
            ref={another}
            variant="secondary"
            busy={waiting}
            busyLabel={t("agents.avatar.another")}
            disabled={disabled || noneLeft}
            aria-describedby={noneLeft ? noneId : undefined}
            onClick={onAnother}
            data-robot-action="another"
          >
            <Dices aria-hidden />
            {t("agents.avatar.another")}
          </Button>
          {actions}
        </div>
        <div className="grid min-h-5 gap-stack-xs text-sm text-fg-muted">
          {/* A place that changes state around the row says it itself (the Picture field), so it is not lost on a swap. */}
          {said !== undefined && <SaidAloud said={words} />}
          {noneLeft && <span id={noneId}>{t("agents.avatar.none_left")}</span>}
          {notice}
          {previous !== null ? (
            // Wraps as the text grows (200 %): the words, the robot and Back each take a line if they must.
            <span className="flex flex-wrap items-center gap-x-inline-sm gap-y-hit-sm">
              {t("agents.avatar.before")}
              <AgentRobotAvatar agentId={agentId} robotSeed={previous} size={20} />
              <Button
                variant="ghost"
                size="sm"
                className="h-auto min-h-control-sm whitespace-normal py-0.5 text-start"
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
        {taken && <RobotTakenNote className="col-start-2" />}
        {error && (
          <div className="col-start-2">
            <ApiErrorMessage error={error} />
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The approved taken notice: another agent took the robot sent just before, and a free one was saved instead. An icon
 * and plain words, no border and no status colour (the stored robot is valid). Beside the robot wherever it shows the
 * change: the robot row, the made screen, and the head of the page the person lands on.
 */
export function RobotTakenNote({ className, live = true }: { className?: string; live?: boolean }) {
  const t = useT();
  return (
    <p role={live ? "status" : undefined} data-testid="robot-taken" className={cn("flex items-start gap-inline-xs text-sm text-fg", className)}>
      <Info aria-hidden className="mt-0.5 size-icon-sm shrink-0" />
      {t("agents.avatar.taken")}
    </p>
  );
}
