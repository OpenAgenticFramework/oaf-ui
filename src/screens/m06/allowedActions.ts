/**
 * What this person may do with one agent, for the agent page.
 *
 * `getAgent` answers it per agent (`allowed_actions`, oaf-api#160), decided by the same permission
 * checks the operations make, so the page offers exactly what the service will accept. An answer
 * without the field (an `Agent` from a write, which carries `null`, or an older API) falls back to
 * what the person's role allows (`listRoles`), the approximation the page used before. Lists have
 * no per-agent field and keep the role.
 */
import { AGENT_TEST } from "./agentTests";
import type { Agent } from "./agents";
import { AGENT_COPY, AGENT_DELETE, AGENT_EDIT, AGENT_PUBLISH, AGENT_RUN, AGENT_STOP } from "./profile";

export type AgentAction = NonNullable<Agent["allowed_actions"]>[number];

export type AgentAllowed = Readonly<Record<AgentAction, boolean>>;

/** The page's answers for `agent`: its `allowed_actions` when it has them, else `roleActions`. */
export function agentAllowed(agent: Pick<Agent, "allowed_actions"> | undefined, roleActions: ReadonlySet<string>): AgentAllowed {
  const listed = agent?.allowed_actions;
  if (listed) {
    const has = new Set<AgentAction>(listed);
    return {
      edit: has.has("edit"),
      test: has.has("test"),
      draft: has.has("draft"),
      run: has.has("run"),
      publish: has.has("publish"),
      stop: has.has("stop"),
      copy: has.has("copy"),
      delete: has.has("delete"),
    };
  }
  const edit = roleActions.has(AGENT_EDIT);
  const test = roleActions.has(AGENT_TEST);
  // The role's guess at the draft (oaf-ui#244): edit and test, never wider than the service's
  // "edit or test", since a share can narrow what the role grants.
  const draft = edit && test;
  return {
    edit,
    test,
    draft,
    run: roleActions.has(AGENT_RUN),
    publish: roleActions.has(AGENT_PUBLISH),
    stop: roleActions.has(AGENT_STOP),
    copy: draft && roleActions.has(AGENT_COPY),
    delete: roleActions.has(AGENT_DELETE),
  };
}
