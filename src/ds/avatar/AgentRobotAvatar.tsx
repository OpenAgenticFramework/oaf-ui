// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An agent's avatar**: the picture the agent's makers uploaded (`avatar_file_id`) when it has one,
 * else its robot (`robot.ts`), drawn from the agent's stored seed (`avatar_seed`). The robot also shows while the picture loads and stays when the picture
 * cannot be read or drawn. Both take the same square, the same rounded tile and the same size.
 *
 * **Decorative.** It always sits beside the agent's name, which is what a screen reader reads: the
 * avatar is `aria-hidden`, its `<img>` has `alt=""`, and it is never the only way to tell an agent.
 *
 * Without an `ApiProvider` above (a gallery, a test of a design-system part) the robot is drawn and no
 * picture is asked for.
 */
import { useState } from "react";
import { useOptionalApiContext } from "../../api/react";
import { cn } from "../cn";
import { useAgentPicture } from "./agentPicture";
import { robot, ROBOT_SMALL_SCALE, type RobotShape } from "./robot";
import "./avatar.css";

/** The sizes the design uses (px): 16 and 20 inline, 24 in rows and canvas steps, 28-32 in headers and cards. */
export type AgentAvatarSize = 16 | 20 | 24 | 28 | 32 | 48 | 64;

const SIZE_CLASS: Record<AgentAvatarSize, string> = {
  16: "size-4",
  20: "size-5",
  24: "size-6",
  28: "size-7",
  32: "size-8",
  48: "size-12",
  64: "size-16",
};

export interface AgentRobotAvatarProps {
  agentId: string;
  /**
   * The agent's robot seed (`avatar_seed`), when known. Absent, `null` or `""` draws the robot of `agentId`, which is
   * the seed of every agent made before seeds were stored (and of one the person may not read).
   */
  robotSeed?: string | null;
  /** The agent's uploaded picture, when known; `null`, `""` or absent draws the robot. */
  pictureFileId?: string | null;
  size?: AgentAvatarSize;
  className?: string;
}

export function AgentRobotAvatar({ agentId, robotSeed, pictureFileId, size = 24, className }: AgentRobotAvatarProps) {
  const drawn = robot(robotSeed || agentId, size);
  return (
    <span
      aria-hidden="true"
      data-testid="agent-avatar"
      data-hue={drawn.features.hue}
      className={cn("oaf-avatar", SIZE_CLASS[size], className)}
    >
      {pictureFileId ? <WithPicture fileId={pictureFileId} robotShapes={drawn.shapes} small={drawn.small} /> : <RobotSvg shapes={drawn.shapes} small={drawn.small} />}
    </span>
  );
}

function WithPicture({ fileId, robotShapes, small }: { fileId: string; robotShapes: RobotShape[]; small: boolean }) {
  const api = useOptionalApiContext();
  if (!api) return <RobotSvg shapes={robotShapes} small={small} />;
  return <Picture api={api} fileId={fileId} robotShapes={robotShapes} small={small} />;
}

function Picture({ api, fileId, robotShapes, small }: { api: NonNullable<ReturnType<typeof useOptionalApiContext>>; fileId: string; robotShapes: RobotShape[]; small: boolean }) {
  const url = useAgentPicture(api.client, fileId);
  // Keyed by address, so a new picture starts unloaded again.
  const [state, setState] = useState<{ url?: string; loaded: boolean; failed: boolean }>({ loaded: false, failed: false });
  const current = state.url === url ? state : { url, loaded: false, failed: false };
  const showPicture = url !== undefined && !current.failed;
  return (
    <>
      {!(showPicture && current.loaded) && <RobotSvg shapes={robotShapes} small={small} />}
      {showPicture && (
        <img
          src={url}
          alt=""
          draggable={false}
          data-testid="agent-avatar-picture"
          data-loaded={current.loaded ? "true" : "false"}
          className="oaf-avatar__picture"
          onLoad={() => setState({ url, loaded: true, failed: false })}
          onError={() => setState({ url, loaded: false, failed: true })}
        />
      )}
    </>
  );
}

/** The robot's drawing: shapes on the 32-unit grid, coloured by class (avatar.css), nothing inline. */
export function RobotSvg({ shapes, small }: { shapes: RobotShape[]; small: boolean }) {
  const body = shapes.map((s, i) => {
    const cls = s.tone === "ink" ? "oaf-avatar__ink" : "oaf-avatar__cut";
    if (s.tag === "path") return <path key={i} className={cls} d={s.d} />;
    if (s.tag === "circle") return <circle key={i} className={cls} cx={s.cx} cy={s.cy} r={s.r} />;
    return <rect key={i} className={cls} x={s.x} y={s.y} width={s.width} height={s.height} rx={s.rx} />;
  });
  return (
    <svg className="oaf-avatar__robot" viewBox="0 0 32 32" focusable="false" aria-hidden="true" data-testid="agent-avatar-robot">
      {small ? <g transform={`translate(16 17) scale(${ROBOT_SMALL_SCALE}) translate(-16 -17)`}>{body}</g> : body}
    </svg>
  );
}
