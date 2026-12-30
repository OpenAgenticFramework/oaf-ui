// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What every tab of the agent profile is handed, and the cache keys the profile reads under.
 *
 * A tab is a function of these props and nothing else, which is what lets the later tasks add one
 * (Triggers & API, oaf-ui#17; the tests panel, oaf-ui#18) or fill one from outside (the builder's
 * split view, oaf-ui#20) without reaching into the profile.
 */
import type { ReactNode } from "react";

import type { ApiErrorBody } from "../../api/errors";
import type { components } from "../../api/schema";
import type { Agent } from "./agents";
import type { DraftValues } from "./draft";

export type AgentVersion = components["schemas"]["AgentVersion"];
export type FrozenAgent = components["schemas"]["FrozenAgent"];

/**
 * The viewer's technical level, from their onboarding profile (M15 rule 3; `TechnicalLevelProvider`
 * around every signed-in route fills the shared context). The technical view adds ids, engine
 * settings and raw definitions.
 */
export { TechnicalLevelContext, type TechnicalLevel } from "../../ds/technicalLevel";
import type { TechnicalLevel } from "../../ds/technicalLevel";

export interface ProfileTabProps {
  agent: Agent;
  /**
   * The live version the profile shows read-only, when the agent is published and its next version
   * is neither being edited nor different from it (#597); otherwise the draft is shown.
   */
  version: AgentVersion | undefined;
  values: DraftValues;
  setValues(update: (values: DraftValues) => DraftValues): void;
  /**
   * Whether this person may change the draft now. In the builder: while they hold the edit lock. On
   * the agent page also while the lock is free, since the first change takes it (slice C3b).
   */
  editable: boolean;
  /**
   * The agent page: takes the edit lock if this person does not hold it yet, for a section that writes
   * to the API itself (knowledge, saved tests) rather than through the draft's values. True once held.
   */
  ensureLock?: () => Promise<boolean>;
  /**
   * The agent page (slice C3c): test in the panel's Chat, never in a modal. Moves the panel to Chat on
   * Draft with `message` in the composer, focused; `send` sends it too (a saved test's "Run in Chat").
   */
  testInChat?: (message: string, send: boolean) => void;
  technicalLevel: TechnicalLevel;
  /**
   * The robot the agent shows: the one this person just chose while its save is out, else the saved one. The seed is
   * metadata, not draft content (intent 3.5): `onRobot` saves it on its own write (only `avatar_seed`), so it is never
   * an unpublished change and no other field's validation holds it. Without it (a tab drawn on its own), the saved
   * robot, not changeable.
   */
  robotSeed?: string;
  onRobot?(seed: string): void;
  /** The last robot save was refused. */
  robotError?: ApiErrorBody | null;
}

export const profileKey = (agentId: string) => ["agent-profile", agentId] as const;
export const versionKey = (agentId: string, version: number) => ["agent-version", agentId, version] as const;
export const versionsKey = (agentId: string) => ["agent-versions", agentId] as const;

/** M06's lock-takeover action, as `listRoles` names it (oaf-api `m06_agents.service.TAKEOVER`). */
export const LOCK_TAKEOVER = "agent.lock_takeover";
/** M06's other actions as `listRoles` names them (`oaf_kernel.contracts.m06_agents`). */
export const AGENT_EDIT = "agent.edit";
export const AGENT_STOP = "agent.stop";
/** M01's action behind `startRun` for an agent (OpenAgenticFramework#593). */
export const AGENT_RUN = "agent.run";
export const AGENT_COPY = "agent.copy";
export const AGENT_DELETE = "agent.delete";
export const AGENT_PUBLISH = "agent.publish";
/** One tab of the profile: its id, its label's key, and what it draws. */
export interface ProfileTab {
  id: string;
  labelKey: string;
  render(props: ProfileTabProps): ReactNode;
}
