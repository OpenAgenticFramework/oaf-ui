// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The assistant building an agent, for `FakeApi`** (oaf-ui#20; M15 phase 3, design 7.3): what a
 * `build_agent` conversation's run does behind the split view, held to the contract's rules. It
 * mirrors `FakeWorkflowAssistant` and is off until `FakeApi.enableAgentAssistant()`.
 *
 * - **One tool call is one public API call and one log line** (`run.tool_call.completed`), recorded
 *   in `calls` so a test can hold the log pane to them one to one.
 * - **Each turn re-reads the agent first** (`agents.get`, M15 rule 4), so a hand edit made in the
 *   split view is what the next turn works from; the fake's answer quotes the prompt it read.
 * - **It never publishes, runs a test or connects an account on its own** (rule 5). The first message
 *   creates the agent and writes its prompt (each recorded as a change). When the sentence needs an
 *   email inbox and the workspace has no Gmail connection, it asks for one through a pending action
 *   (`connections.request_setup`) and waits: the build is paused until a person connects the account.
 *   Then it adds the tool and asks for a test run, then for publish,
 *   each through a pending action with the platform-rendered diff, and makes the confirmed call only
 *   after a person approves.
 * - **A connection request** is a `form` naming the kind in its schema, as oaf-box creates it; it is
 *   approved only once the account is connected (OpenAgenticFramework#667).
 * - **A request is bound to the draft revision it was asked at** (R26); approving a stale one is
 *   refused by `FakeApi` as `pending_action.changed_since_approval`.
 * - **Undo**: `createAgent` is reversed by deleting the draft, `updateAgentDraft` by putting back the
 *   fields it replaced. A target whose revision moved since is `assistant.change_superseded`.
 */
import { assistantCallEvents, assistantPath, assistantRequest } from "./fake.assistantCalls";
import type { components } from "./schema";

type Schemas = components["schemas"];
type FakeChange = Schemas["Change"];
type Message = Schemas["Turn"]["message"];
type PendingAction = Schemas["PendingAction"];

export interface AgentDraftFields {
  name: string;
  prompt: string;
  guidelines: string;
}

export interface AgentAssistantHost {
  userId(): string;
  clock(): string;
  /** Creates a draft agent named `name`, locked by the on-behalf-of user; answers its id. */
  createDraft(name: string): string;
  /** The agent's draft fields and revision, or null when it is gone. */
  agent(id: string): (AgentDraftFields & { revision: number; state: string; tools: string[] }) | null;
  /** One draft write as the person's on-behalf-of holder: bumps the revision. */
  save(id: string, fields: Partial<AgentDraftFields>): void;
  addTool(id: string, toolId: string): void;
  publish(id: string): number;
  remove(id: string): void;
  /** How many connections of `kind` the workspace has that are working. */
  connectionsOf(kind: string): number;
  say(conversationId: string, message: Message): void;
  /** One call's `run.tool_call.started` / `.completed` pair, as the box reports it (oaf-ui#57). */
  logToolCall(runId: string, events: { type: string; payload: Record<string, unknown> }[], status: "running" | "waiting"): void;
  plantPendingAction(opts: Partial<PendingAction>): string;
  pendingAction(id: string): PendingAction | undefined;
  /** Whether this build's own switch, "Build and publish without asking", is on (#591). */
  buildWithoutAsking(conversationId: string): boolean;
  /** Whether the workspace's *Act without asking* is on (OpenAgenticFramework#572). */
  actWithoutAsking(): boolean;
  /** One event on a run's stream, as M9 writes it. */
  emit(runId: string, type: string, payload: Record<string, unknown>): void;
}

export interface AgentAssistantCall {
  runId: string;
  tool: string;
  operation: string;
  /** The public path the call was made at: what the log line shows, since no event names the operation. */
  path: string;
}

type Next = "connection" | "test" | "publish";

interface Build {
  conversationId: string;
  runId: string;
  agentId: string | null;
  waitingOn: { actionId: string; then: Next } | null;
}

/** The connection kind an inbox agent needs. */
export const INBOX_KIND = "gmail";
const NEEDS_INBOX = /\b(email|e-mail|inbox|gmail|correo)\b/i;

/**
 * The platform-rendered diff a test or publish request carries, in the service's shape (M06
 * `ApprovalView.diff`): one `<field>: <before> -> <after>` line per field that differs from the
 * published version (nothing published: every before is `null`), then the hosts it may reach.
 */
function agentDiff(row: { name: string; prompt: string; tools: string[] }): string {
  const lines = [`name: null -> ${JSON.stringify(row.name)}`, `prompt: null -> ${JSON.stringify(row.prompt)}`];
  lines.push("summary_only: null -> false", "child_agents: null -> []", "max_steps: null -> 25");
  if (row.tools.length) lines.push(`tools: null -> ${JSON.stringify(row.tools)}`);
  lines.push("allowed_hosts (unchanged): []");
  return lines.join("\n");
}

export class FakeAgentAssistant {
  readonly calls: AgentAssistantCall[] = [];
  readonly changes: FakeChange[] = [];
  private readonly before = new Map<string, Partial<AgentDraftFields>>();
  private readonly builds = new Map<string, Build>();
  private seq = 0;
  /**
   * A refusal for the next confirmed publish (e.g. `agent.tests_failed`), as oaf-api's publish refuses one: the
   * version is rolled back and the approval is not used, so a retry after a fix can use it (m06 service).
   */
  publishRefusal: string | null = null;

  constructor(private readonly host: AgentAssistantHost) {}

  start(conversationId: string, runId: string, targetId: string | null): void {
    this.builds.set(conversationId, { conversationId, runId, agentId: targetId, waitingOn: null });
  }

  owns(conversationId: string): boolean {
    return this.builds.has(conversationId);
  }

  agentOf(conversationId: string): string | null {
    return this.builds.get(conversationId)?.agentId ?? null;
  }

  private call(build: Build, tool: string, operation: string, input: Record<string, unknown>, output: unknown, status: "running" | "waiting" = "running"): void {
    this.seq += 1;
    const id = `call_ag_${this.seq}`;
    this.calls.push({ runId: build.runId, tool, operation, path: assistantPath(operation, input) });
    this.host.say(build.conversationId, { role: "assistant", parts: [{ type: "tool_call", id, name: tool, arguments: input }] });
    this.host.say(build.conversationId, { role: "tool", parts: [{ type: "tool_result", tool_call_id: id, content: JSON.stringify(output ?? null), is_error: false }] });
    // The chat shows the model's arguments; the log shows the public request they became (oaf-ui#57).
    this.host.logToolCall(build.runId, assistantCallEvents(tool, assistantRequest(operation, input), output), status);
  }

  private text(build: Build, text: string): void {
    this.host.say(build.conversationId, { role: "assistant", parts: [{ type: "text", text }] });
  }

  private record(build: Build, operation: "createAgent" | "updateAgentDraft", before: Partial<AgentDraftFields> | null): void {
    this.seq += 1;
    const id = build.agentId!;
    const row = this.host.agent(id)!;
    const change: FakeChange = {
      id: `chg_ag${String(this.seq).padStart(30, "0")}`,
      conversation_id: build.conversationId,
      created_at: this.host.clock(),
      operation_id: operation,
      request_id: `req_ag_${this.seq}`,
      reversing_call:
        operation === "createAgent"
          ? { operation_id: "deleteAgent", target_kind: "agent", target_id: id, if_match: row.revision }
          : { operation_id: "updateAgentDraft", target_kind: "agent", target_id: id, if_match: row.revision, body: before ?? {} },
      revision_after: row.revision,
      state: "applied",
      target_id: id,
      target_kind: "agent",
      undoable: true,
    };
    if (before) this.before.set(change.id, before);
    this.changes.push(change);
  }

  private write(build: Build, fields: Partial<AgentDraftFields>): void {
    const id = build.agentId!;
    const row = this.host.agent(id)!;
    const before = Object.fromEntries(Object.keys(fields).map((k) => [k, row[k as keyof AgentDraftFields]])) as Partial<AgentDraftFields>;
    this.host.save(id, fields);
    this.call(build, "agents.update_draft", "updateAgentDraft", { agent_id: id, ...fields }, { revision: this.host.agent(id)!.revision });
    this.record(build, "updateAgentDraft", before);
  }

  message(conversationId: string, text: string): void {
    const build = this.builds.get(conversationId);
    if (!build) return;
    if (build.agentId === null) {
      this.build(build, text);
      return;
    }
    const row = this.host.agent(build.agentId);
    this.call(build, "agents.get", "getAgent", { agent_id: build.agentId }, row ? { revision: row.revision } : null);
    if (!row) {
      this.text(build, "I can't find that agent any more.");
      return;
    }
    const waiting = build.waitingOn ? this.host.pendingAction(build.waitingOn.actionId) : undefined;
    if (waiting && waiting.status === "open" && this.stale(waiting)) {
      const then = build.waitingOn!.then;
      Object.assign(waiting, { status: "cancelled", answered_at: this.host.clock() });
      this.ask(build, then);
      this.text(build, "The agent changed since I asked, so I've asked again for the version you see now.");
    }
    if (/formal/i.test(text)) {
      this.write(build, { guidelines: "Write formally." });
      this.text(build, "Done: it now writes formally.");
      return;
    }
    this.text(build, `The agent's instructions are now: ${row.prompt}`);
  }

  private build(build: Build, sentence: string): void {
    const name = sentence.trim().replace(/[.!?]+$/, "").slice(0, 60) || "New agent";
    const id = this.host.createDraft(name);
    build.agentId = id;
    this.call(build, "agents.create", "createAgent", { name }, { id });
    this.record(build, "createAgent", null);
    this.write(build, { prompt: `You help with this: ${sentence.trim()}` });
    this.call(build, "tools.find", "listTools", { q: "" }, { count: 1 });
    if (NEEDS_INBOX.test(sentence)) {
      this.call(build, "connections.list", "listConnections", { kind: INBOX_KIND }, { count: this.host.connectionsOf(INBOX_KIND) });
      if (this.host.connectionsOf(INBOX_KIND) === 0) {
        this.ask(build, "connection");
        this.text(build, "This agent reads an inbox, and the workspace has no Gmail connection yet. Connect one on the right and I'll go on.");
        return;
      }
      this.addInboxTool(build);
    }
    this.ask(build, "test");
    // Answered by the build's switch already, the build has gone on and said so.
    if (build.waitingOn) this.text(build, `I built "${name}". I've asked to run a test; approve it and I'll go on.`);
  }

  private addInboxTool(build: Build): void {
    this.host.addTool(build.agentId!, "gmail.read");
    this.call(build, "agents.add_tool", "updateAgentDraft", { agent_id: build.agentId, tool_id: "gmail.read" }, { revision: this.host.agent(build.agentId!)!.revision });
  }

  private ask(build: Build, then: Next): void {
    const row = this.host.agent(build.agentId!)!;
    const shape: Record<Next, { tool: string; subject: string; description: string; diff: string | null; confirms: PendingAction["confirms"] }> = {
      connection: {
        tool: "connections.request_setup",
        subject: "Connect a Gmail account",
        description: "The assistant needs a Gmail connection to finish this agent.",
        diff: null,
        confirms: null,
      },
      test: {
        tool: "agents.request_test_run",
        subject: `Test ${row.name}`,
        description: "The assistant wants to run a test of the draft with a sample question.",
        diff: agentDiff(row),
        confirms: { operation_id: "startAgentTestRun", target_kind: "agent", target_id: build.agentId!, revision: row.revision },
      },
      publish: {
        tool: "agents.request_publish",
        subject: `Publish ${row.name}`,
        // The service's own words (oaf-api's publish request): the revision, then the latest test run
        // as "<run id>, <status>, ended <ISO time>", which the card puts in words (oaf-ui#141).
        description: `Publish this agent at revision ${row.revision}.\n\nLatest test run: run_test${build.agentId!.replace(/[^0-9A-Za-z]/g, "")}, succeeded, ended ${this.host.clock()}.`,
        diff: agentDiff(row),
        confirms: { operation_id: "publishAgent", target_kind: "agent", target_id: build.agentId!, revision: row.revision },
      },
    };
    const s = shape[then];
    const actionId = this.host.plantPendingAction({
      kind: then === "connection" ? "form" : "assistant_change",
      form_schema: then === "connection" ? { type: "object", properties: {}, additionalProperties: false, "x-oaf-connection-kind": INBOX_KIND } : null,
      run_id: build.runId,
      created_by_kind: "run",
      created_by_run: build.runId,
      subject: s.subject,
      description: s.description,
      change_diff: s.diff,
      confirms: s.confirms,
    });
    build.waitingOn = { actionId, then };
    // `createPendingAction` answers the pending action it made, so the id is `id` (M06), which is
    // where the builder log reads it from to fold a rule-approved test into one line.
    this.call(build, s.tool, "createPendingAction", { agent_id: build.agentId }, { id: actionId }, "waiting");
    // With the workspace's *Act without asking* (#572) or the build's switch (#591) on, a test or a
    // publish is answered by the rule, not by a card: M9 stores it approved by the setting and the
    // run goes on. M9 reads the workspace setting first, so its name is the one on the event. A
    // connection still needs the person, who has to sign in to it.
    const rule = then === "connection" ? null : this.host.actWithoutAsking() ? "act_without_asking" : this.host.buildWithoutAsking(build.conversationId) ? "build_without_asking" : null;
    if (rule !== null) {
      const action = this.host.pendingAction(actionId)!;
      Object.assign(action, { status: "approved", answered_by_kind: "setting", answered_at: this.host.clock() });
      this.host.emit(build.runId, "run.pending_action.approved", { pending_action_id: actionId, approval: rule });
      this.answered(action, { byRule: true });
    }
  }

  stale(action: PendingAction): boolean {
    const c = action.confirms;
    if (action.kind !== "assistant_change" || !c || c.target_kind !== "agent") return false;
    const row = this.host.agent(c.target_id);
    return !row || row.revision !== c.revision;
  }

  answered(action: PendingAction, opts: { byRule?: boolean } = {}): boolean {
    const build = [...this.builds.values()].find((b) => b.waitingOn?.actionId === action.id);
    if (!build || !build.agentId) return false;
    const then = build.waitingOn!.then;
    build.waitingOn = null;
    // M9 queues the approval as the run's next input, and the engine stores it as a user turn (as
    // the service does, OpenAgenticFramework#600): the platform's signal, not something typed.
    if (action.status === "approved" && !opts.byRule) this.host.say(build.conversationId, { role: "user", parts: [{ type: "text", text: JSON.stringify({ approved_action_id: action.id }) }] });
    if (action.status !== "approved") {
      this.text(build, then === "connection" ? "Okay, I'll build it without the inbox." : then === "test" ? "Okay, I won't run the test." : "Okay, I won't publish it.");
      return true;
    }
    if (this.stale(action)) {
      this.text(build, "The agent changed since you were asked, so I didn't go on. Ask me to ask again.");
      return true;
    }
    const id = build.agentId;
    if (then === "publish" && this.publishRefusal) {
      const code = this.publishRefusal;
      this.publishRefusal = null;
      this.seq += 1;
      const input = { agent_id: id, approved_action_id: action.id };
      this.calls.push({ runId: build.runId, tool: "agents.request_publish.confirmed", operation: "publishAgent", path: assistantPath("publishAgent", input) });
      this.host.logToolCall(build.runId, assistantCallEvents("agents.request_publish.confirmed", assistantRequest("publishAgent", input), null, { code }), "running");
      this.text(build, "I couldn't publish it: its tests did not pass. Fix them and ask me again.");
      return true;
    }
    // The confirmed call uses the approval (M09: an approved action with `used_at` null still gates its call).
    if (then !== "connection") action.used_at = this.host.clock();
    if (then === "connection") {
      this.call(build, "connections.list", "listConnections", { kind: INBOX_KIND }, { count: this.host.connectionsOf(INBOX_KIND) });
      this.addInboxTool(build);
      this.ask(build, "test");
      this.text(build, "Thanks, the inbox is connected. I've asked to run a test; approve it and I'll go on.");
      return true;
    }
    if (then === "test") {
      this.call(build, "agents.request_test_run.confirmed", "startAgentTestRun", { agent_id: id, approved_action_id: action.id }, { outcome: "passed" });
      this.ask(build, "publish");
      this.text(build, "The test passed. I've asked to publish it; approve it when you're ready.");
      return true;
    }
    const version = this.host.publish(id);
    this.call(build, "agents.request_publish.confirmed", "publishAgent", { agent_id: id, approved_action_id: action.id }, { version });
    this.text(build, `Published as version ${version}.`);
    return true;
  }

  list(filter: { conversationId: string | null; targetId: string | null }): FakeChange[] {
    return [...this.changes]
      .reverse()
      .filter((c) => (filter.conversationId === null || c.conversation_id === filter.conversationId) && (filter.targetId === null || c.target_id === filter.targetId))
      .map((c) => ({ ...c, undoable: this.blocker(c) === null }));
  }

  private blocker(change: FakeChange): string | null {
    if (change.state === "undone") return "assistant.change_not_undoable";
    if (change.state === "superseded" || change.reversing_call === null) return "assistant.change_superseded";
    const row = this.host.agent(change.target_id);
    if (!row) return "assistant.change_superseded";
    if (change.operation_id === "createAgent" && row.state === "published") return "assistant.change_superseded";
    return row.revision === change.revision_after ? null : "assistant.change_superseded";
  }

  owner(changeId: string): boolean {
    return this.changes.some((c) => c.id === changeId);
  }

  undo(changeId: string, userId: string, conversationUser: (conversationId: string) => string | null): { change: FakeChange } | { error: string; status: number } {
    const change = this.changes.find((c) => c.id === changeId);
    if (!change || conversationUser(change.conversation_id) !== userId) return { error: "assistant.change_not_found", status: 404 };
    const blocked = this.blocker(change);
    if (blocked) return { error: blocked, status: 409 };
    if (change.operation_id === "createAgent") this.host.remove(change.target_id);
    else this.host.save(change.target_id, this.before.get(change.id) ?? {});
    change.state = "undone";
    return { change: { ...change, undoable: false } };
  }
}
