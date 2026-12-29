// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

// Agent avatars: the uploaded picture or the agent's robot. Tokens and rules: ../TOKENS.md, "Agent avatars".

export { AgentAvatarById, type AgentAvatarByIdProps } from "./AgentAvatarById";
export { AgentRobotAvatar, RobotSvg, type AgentAvatarSize, type AgentRobotAvatarProps } from "./AgentRobotAvatar";
export { AGENT_ROBOT_KEY, LOOKUP_MAX, lookupAgentRobots, useAgentRobot } from "./agentRobots";
export { agentPictureKey, readAgentPicture, useAgentPicture } from "./agentPicture";
export { AGENT_DIRECTORY_KEY, readAgentDirectory, useAgentDirectory, useAgentEntry, useAgentName, type DirectoryEntry } from "./directory";
export { fnv1a, robot, robotFeatures, robotKey, splitmix32, ROBOT_FULL_FROM, ROBOT_HUES, ROBOT_KEYS, type Robot, type RobotFeatures, type RobotShape } from "./robot";
export { AGENT_STEP_KIND, AgentStepAvatar, AgentStepKind, AgentStepUnchosen, agentStepId, useAgentStepKindText } from "./AgentStep";
