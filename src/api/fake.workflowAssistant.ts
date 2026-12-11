// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The assistant building a workflow, for `FakeApi`** (oaf-ui#28; M15 phase 4, P4S-34): what a
 * `build_workflow` conversation's run does behind the screen, held to the contract's rules.
 *
 * - **One tool call is one public API call and one log line.** Every call the run makes is written
 *   to its event stream as one `run.tool_call.completed` (the live log pane reads those) and to
 *   `calls`, so a test can hold the pane to the calls one to one.
 * - **Each turn re-reads the workflow first** (`workflows.get`), so a hand edit made in the split view
 *   is what the next turn works from. The fake's answer names the steps it read.
 * - **It never publishes or runs a test on its own.** The first message builds a workflow
 *   (`workflows.create`, then one `updateWorkflowDraft` per node and per connection, each recorded as
 *   a change) and asks for a test run through a pending action (`assistant_change`, with the
 *   platform-rendered diff). Only after a person approves does it make the confirmed call, then asks
 *   for publish the same way; after that approval it publishes.
 * - **The assistant writes nodes and edges only** (P4S-34): every node it adds sits at `{x: 0, y: 0}`,
 *   and the canvas lays them out with dagre.
 * - **A request is bound to the draft revision it was asked at** (`confirms.revision`, R26). If the
 *   draft moved since — a hand edit — approving it is refused (`stale`, which `FakeApi` answers as
 *   `pending_action.changed_since_approval`), and the next message asks again for the draft as it is
 *   now, cancelling the old request. A newer graph is never published under an older approval.
 * - **Undo** follows M15 rule 7's table for workflows: `createWorkflow` is reversed by deleting the
 *   draft (refused once it has a published version), `updateWorkflowDraft` by putting back the graph
 *   it replaced. A target whose revision moved since the change is `assistant.change_superseded`, and
 *   a change undone twice is `assistant.change_not_undoable`.
 */
import type { WorkflowGraph, WorkflowNode } from "../ds/canvas/graph";
import { assistantCallEvents, assistantPath, assistantRequest } from "./fake.assistantCalls";
import type { FakeWorkflows } from "./fake.workflows";
import type { components } from "./schema";

type Schemas = components["schemas"];
export type FakeChange = Schemas["Change"];
type Message = Schemas["Turn"]["message"];
type PendingAction = Schemas["PendingAction"];

export interface WorkflowAssistantHost {
  workflows: FakeWorkflows;
  userId(): string;
  clock(): string;
  /** Appends one stored message to the conversation. */
  say(conversationId: string, message: Message): void;
  /** Writes one call's `run.tool_call.started` / `.completed` pair, as the box reports it (oaf-ui#57); `status` is the run's afterwards. */
  logToolCall(runId: string, events: { type: string; payload: Record<string, unknown> }[], status: "running" | "waiting"): void;
  plantPendingAction(opts: Partial<PendingAction>): string;
  pendingAction(id: string): PendingAction | undefined;
  /** Whether the workspace's *Act without asking* is on (OpenAgenticFramework#572). */
  actWithoutAsking(): boolean;
  /** One event on a run's stream, as M9 writes it. */
  emit(runId: string, type: string, payload: Record<string, unknown>): void;
}

/** One API call the assistant's run made, in the order it made them. */
export interface AssistantCall {
  runId: string;
  tool: string;
  operation: string;
  /** The public path the call was made at: what the log line shows, since no event names the operation. */
  path: string;
}

interface BuildState {
  conversationId: string;
  runId: string;
  workflowId: string | null;
  /** The open request the run waits on, and what an approval of it lets the run do next. */
  waitingOn: { actionId: string; then: "test" | "publish" } | null;
}

/** What the fake builds from a sentence: a webhook in, a filter, a reply. */
const PLAN: { node: WorkflowNode; after: string | null }[] = [
  { node: { id: "intake", kind: { slug: "trigger.webhook", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" }, after: null },
  { node: { id: "keep_open", kind: { slug: "data.filter", version: 1 }, settings: { keep: "item.status == 'open'" }, position: { x: 0, y: 0 }, mode: "per_item" }, after: "intake" },
  { node: { id: "reply", kind: { slug: "output.respond_webhook", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" }, after: "keep_open" },
];

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * The platform-rendered diff a request carries, in the service's shape (M08 `ApprovalView.diff`, a
 * list of `{target, id, change, before, after}`): with nothing published, every step, connection and
 * setting is `added`.
 */
export function renderGraphDiff(name: string, graph: WorkflowGraph): string {
  const entries: { target: string; id: string; change: string; before: unknown; after: unknown }[] = [];
  for (const n of [...graph.nodes].sort((a, b) => a.id.localeCompare(b.id))) entries.push({ target: "node", id: n.id, change: "added", before: null, after: n });
  for (const e of graph.edges) entries.push({ target: "edge", id: `${e.from_node}.${e.from_port}->${e.to_node}.${e.to_port}`, change: "added", before: null, after: e });
  // Every setting, as the service lists them against nothing published (M08 `WorkflowSettings`).
  const settings: Record<string, unknown> = { allowed_hosts: [], error_workflow_id: null, max_run_time_s: null, name, runner_labels: [], summary_only: false, vars: {} };
  for (const [id, after] of Object.entries(settings)) entries.push({ target: "setting", id, change: "added", before: null, after });
  return JSON.stringify(entries);
}

export class FakeWorkflowAssistant {
  /** Every API call the assistant's runs made, oldest first. */
  readonly calls: AssistantCall[] = [];
  /** The undo log, oldest first (`listAssistantChanges` answers newest first). */
  readonly changes: FakeChange[] = [];
  /** The graph each `updateWorkflowDraft` change replaced: its reversal's body. */
  private readonly before = new Map<string, WorkflowGraph>();
  private readonly builds = new Map<string, BuildState>();
  private seq = 0;
  private readonly host: WorkflowAssistantHost;

  constructor(host: WorkflowAssistantHost) {
    this.host = host;
  }

  /** The workflow a conversation is building, once it has created one. */
  workflowOf(conversationId: string): string | null {
    return this.builds.get(conversationId)?.workflowId ?? null;
  }

  start(conversationId: string, runId: string, targetId: string | null): void {
    this.builds.set(conversationId, { conversationId, runId, workflowId: targetId, waitingOn: null });
  }

  owns(conversationId: string): boolean {
    return this.builds.has(conversationId);
  }

  /** One call: the log line, the call record, and the `tool_call` part of the stored turn. */
  private call(build: BuildState, tool: string, operation: string, input: Record<string, unknown>, output: unknown, status: "running" | "waiting" = "running"): void {
    this.seq += 1;
    const id = `call_wf_${this.seq}`;
    this.calls.push({ runId: build.runId, tool, operation, path: assistantPath(operation, input) });
    this.host.say(build.conversationId, { role: "assistant", parts: [{ type: "tool_call", id, name: tool, arguments: input }] });
    this.host.say(build.conversationId, { role: "tool", parts: [{ type: "tool_result", tool_call_id: id, content: JSON.stringify(output ?? null), is_error: false }] });
    // The chat shows the model's arguments; the log shows the public request they became (oaf-ui#57).
    this.host.logToolCall(build.runId, assistantCallEvents(tool, assistantRequest(operation, input), output), status);
  }

  private text(build: BuildState, text: string): void {
    this.host.say(build.conversationId, { role: "assistant", parts: [{ type: "text", text }] });
  }

  private record(build: BuildState, operation: string, targetId: string, before: WorkflowGraph | null): void {
    this.seq += 1;
    const row = this.host.workflows.row(targetId)!;
    const change: FakeChange = {
      id: `chg_${String(this.seq).padStart(32, "0")}`,
      conversation_id: build.conversationId,
      created_at: this.host.clock(),
      operation_id: operation,
      request_id: `req_${this.seq}`,
      reversing_call:
        operation === "createWorkflow"
          ? { operation_id: "deleteWorkflow", target_kind: "workflow", target_id: targetId, if_match: row.revision }
          : { operation_id: "updateWorkflowDraft", target_kind: "workflow", target_id: targetId, if_match: row.revision, body: { graph: before } },
      revision_after: row.revision,
      state: "applied",
      target_id: targetId,
      target_kind: "workflow",
      undoable: true,
    };
    if (before) this.before.set(change.id, clone(before));
    this.changes.push(change);
  }

  /** One `updateWorkflowDraft` through a workflow tool, as the person's on-behalf-of holder. */
  private write(build: BuildState, tool: string, input: Record<string, unknown>, next: WorkflowGraph): void {
    const id = build.workflowId!;
    const before = clone(this.host.workflows.row(id)!.graph as unknown as WorkflowGraph);
    this.host.workflows.saveAsHolder(id, next);
    this.call(build, tool, "updateWorkflowDraft", input, { revision: this.host.workflows.row(id)!.revision });
    this.record(build, "updateWorkflowDraft", id, before);
  }

  /** The run's next turn after the person's message `text`. */
  message(conversationId: string, text: string): void {
    const build = this.builds.get(conversationId);
    if (!build) return;
    if (build.workflowId === null) {
      this.build(build, text);
      return;
    }
    // Each turn starts by re-reading the target, so a hand edit is what it works from.
    const row = this.host.workflows.row(build.workflowId);
    this.call(build, "workflows.get", "getWorkflow", { workflow_id: build.workflowId }, row ? { revision: row.revision } : null);
    if (!row) {
      this.text(build, "I can't find that workflow any more.");
      return;
    }
    // A request asked about an older draft is withdrawn and asked again about this one.
    const waiting = build.waitingOn ? this.host.pendingAction(build.waitingOn.actionId) : undefined;
    if (waiting && waiting.status === "open" && this.stale(waiting)) {
      const then = build.waitingOn!.then;
      Object.assign(waiting, { status: "cancelled", answered_at: this.host.clock() });
      if (then === "test") this.requestTest(build);
      else this.requestPublish(build);
      this.text(build, "The workflow changed since I asked, so I've asked again for the version you see now.");
    }
    const steps = (row.graph.nodes ?? []).map((n) => n.id).join(", ");
    this.text(build, `The workflow has these steps now: ${steps}.`);
  }

  private build(build: BuildState, sentence: string): void {
    const name = sentence.trim().replace(/[.!?]+$/, "").slice(0, 60) || "New workflow";
    const created = this.host.workflows.draft(name);
    build.workflowId = created.id;
    // The creator holds the new draft's lock: the on-behalf-of user, the person in the split view.
    this.host.workflows.plantLock(created.id, this.host.userId());
    this.call(build, "workflows.create", "createWorkflow", { name }, { id: created.id });
    this.record(build, "createWorkflow", created.id, null);
    this.call(build, "node_kinds.list", "listNodeKinds", {}, { count: this.host.workflows.kinds.length });
    let graph: WorkflowGraph = { nodes: [], edges: [] };
    for (const { node, after } of PLAN) {
      graph = { ...graph, nodes: [...graph.nodes, clone(node)] };
      this.write(build, "workflows.add_node", { node_id: node.id, kind: node.kind.slug }, graph);
      if (after) {
        graph = { ...graph, edges: [...graph.edges, { from_node: after, from_port: "main", to_node: node.id, to_port: "main" }] };
        this.write(build, "workflows.connect_nodes", { from: after, to: node.id }, graph);
      }
    }
    this.requestTest(build);
    const auto = this.bySetting(build);
    this.text(build, auto ? `I built "${name}" with ${PLAN.length} steps. I'm running a test now.` : `I built "${name}" with ${PLAN.length} steps. I've asked to run a test; approve it and I'll go on.`);
    if (auto) this.answered(auto, { byRule: true });
  }

  /**
   * The workspace's *Act without asking* answers the request the run waits on at its creation (M09
   * *Amendments (2026-11-27, OpenAgenticFramework#572)* item 2): stored approved by `setting`, the
   * run's stream says so, and the run goes on as after a person's answer. The conversation's own
   * workflow only, which is every workflow this fake builds. Answers the action, or null when the
   * setting is off and a person must answer.
   */
  private bySetting(build: BuildState): PendingAction | null {
    if (!build.waitingOn || !this.host.actWithoutAsking()) return null;
    const action = this.host.pendingAction(build.waitingOn.actionId)!;
    Object.assign(action, { status: "approved", answered_by_kind: "setting", answered_at: this.host.clock() });
    this.host.emit(build.runId, "run.pending_action.approved", { pending_action_id: action.id, approval: "act_without_asking" });
    return action;
  }

  private request(build: BuildState, tool: string, subject: string, description: string, diff: string, operation: string, then: "test" | "publish"): void {
    const row = this.host.workflows.row(build.workflowId!)!;
    const actionId = this.host.plantPendingAction({
      kind: "assistant_change",
      run_id: build.runId,
      created_by_kind: "run",
      created_by_run: build.runId,
      subject,
      description,
      change_diff: diff,
      confirms: { operation_id: operation, target_kind: "workflow", target_id: row.id, revision: row.revision },
    });
    build.waitingOn = { actionId, then };
    // `createPendingAction` answers the pending action it made, so the id is `id` (M06), which is
    // where the builder log reads it from to fold a rule-approved test into one line.
    this.call(build, tool, "createPendingAction", { workflow_id: row.id }, { id: actionId }, "waiting");
  }

  private requestTest(build: BuildState): void {
    const row = this.host.workflows.row(build.workflowId!)!;
    this.request(
      build,
      "workflows.request_test_run",
      `Test ${row.name}`,
      "The assistant wants to run a test of the draft with a sample item.",
      renderGraphDiff(row.name, row.graph as unknown as WorkflowGraph),
      "startWorkflowTestRun",
      "test",
    );
  }

  private requestPublish(build: BuildState): void {
    const row = this.host.workflows.row(build.workflowId!)!;
    this.request(
      build,
      "workflows.request_publish",
      `Publish ${row.name}`,
      "The assistant wants to publish this workflow as its first version.",
      renderGraphDiff(row.name, row.graph as unknown as WorkflowGraph),
      "publishWorkflow",
      "publish",
    );
  }

  /** Whether `action` is one of this assistant's requests about a workflow draft that has moved since. */
  stale(action: PendingAction): boolean {
    const confirms = action.confirms;
    if (action.kind !== "assistant_change" || !confirms || confirms.target_kind !== "workflow") return false;
    const row = this.host.workflows.row(confirms.target_id);
    return !row || row.revision !== confirms.revision;
  }

  /**
   * M9 signals the run after an answer: an approval lets it make the one call it asked for.
   * Answers whether the action was one of this assistant's requests.
   */
  answered(action: PendingAction, opts: { byRule?: boolean } = {}): boolean {
    const build = [...this.builds.values()].find((b) => b.waitingOn?.actionId === action.id);
    if (!build || !build.workflowId) return false;
    const then = build.waitingOn!.then;
    build.waitingOn = null;
    // M9 queues the approval as the run's next input, and the engine stores it as a user turn (as
    // the service does, OpenAgenticFramework#600): the platform's signal, not something typed.
    if (action.status === "approved" && !opts.byRule) this.host.say(build.conversationId, { role: "user", parts: [{ type: "text", text: JSON.stringify({ approved_action_id: action.id }) }] });
    if (action.status !== "approved") {
      this.text(build, then === "test" ? "Okay, I won't run the test." : "Okay, I won't publish it.");
      return true;
    }
    const row = this.host.workflows.row(build.workflowId)!;
    // Never a newer graph under an older approval (the approve route refuses this first).
    if (this.stale(action)) {
      this.text(build, "The workflow changed since you were asked, so I didn't go on. Ask me to ask again.");
      return true;
    }
    if (then === "test") {
      this.call(build, "workflows.request_test_run.confirmed", "startWorkflowTestRun", { workflow_id: row.id, approved_action_id: action.id }, { outcome: "passed" });
      this.requestPublish(build);
      const auto = this.bySetting(build);
      this.text(build, auto ? "The test passed. I'm publishing it now." : "The test passed. I've asked to publish it; approve it when you're ready.");
      if (auto) this.answered(auto, { byRule: true });
      return true;
    }
    const version = this.host.workflows.publishAsSomebody(row.id);
    this.call(build, "workflows.request_publish.confirmed", "publishWorkflow", { workflow_id: row.id, approved_action_id: action.id }, { version: version.version });
    this.text(build, `Published as version ${version.version}.`);
    return true;
  }

  /** `listAssistantChanges`' rows, each with `undoable` as it stands now. */
  list(filter: { conversationId: string | null; targetId: string | null }): FakeChange[] {
    return [...this.changes]
      .reverse()
      .filter((c) => (filter.conversationId === null || c.conversation_id === filter.conversationId) && (filter.targetId === null || c.target_id === filter.targetId))
      .map((c) => ({ ...c, undoable: this.blocker(c) === null }));
  }

  /** Why `change` cannot be undone now, or `null` when it can. */
  private blocker(change: FakeChange): string | null {
    if (change.state === "undone") return "assistant.change_not_undoable";
    if (change.state === "superseded" || change.reversing_call === null) return "assistant.change_superseded";
    const row = this.host.workflows.row(change.target_id);
    if (!row) return "assistant.change_superseded";
    if (change.operation_id === "createWorkflow" && row.published_version !== null) return "assistant.change_superseded";
    return row.revision === change.revision_after ? null : "assistant.change_superseded";
  }

  /** `undoAssistantChange`: the conversation's own user only. */
  undo(changeId: string, userId: string, conversationUser: (conversationId: string) => string | null): { change: FakeChange } | { error: string; status: number } {
    const change = this.changes.find((c) => c.id === changeId);
    if (!change || conversationUser(change.conversation_id) !== userId) return { error: "assistant.change_not_found", status: 404 };
    const blocked = this.blocker(change);
    if (blocked) return { error: blocked, status: 409 };
    if (change.operation_id === "createWorkflow") {
      const row = this.host.workflows.row(change.target_id)!;
      this.host.workflows.rows.splice(this.host.workflows.rows.indexOf(row), 1);
      this.host.workflows.locks.delete(change.target_id);
    } else this.host.workflows.saveAsHolder(change.target_id, this.before.get(change.id)!);
    change.state = "undone";
    return { change: { ...change, undoable: false } };
  }
}
