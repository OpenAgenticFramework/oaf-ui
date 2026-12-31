// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A draft run on the agent diagram (slice C3c): which edges it took, the one it is on, where it failed. */
import { describe, expect, test, vi } from "vitest";
import type { Run, RunEvent } from "../../api/runs";
import type { AgentDiagramData, DiagramNode } from "./agentDiagramModel";
import { createRunTraceStore, runHighlight, toolMoments, type RunHighlight } from "./runTrace";

const node = (id: string): DiagramNode => ({ id, icon: "tool", role: "tool", title: id, kind: "", notes: [], target: { section: "ai_tools" } });
const DATA: AgentDiagramData = {
  inputs: [node("in-conversation"), node("in-api")],
  agent: { id: "agent", title: "Bot", kind: "Agent", facets: [], target: { section: "configuration" }, agentId: "agt_1", robotSeed: "agt_1", pictureFileId: "" },
  capabilities: [node("cap-tool-http.get"), node("cap-tool-email.send")],
  outputs: [node("out-format"), node("out-reply")],
};

let seq = 0;
const event = (type: string, payload: Record<string, unknown> = {}) => ({ id: `evt_${++seq}`, seq, type, payload }) as unknown as RunEvent;
// A person's run, as Chat's are: it came in by the conversation.
const run = (status: Run["status"]) => ({ id: "run_1", status, started_by: { kind: "user", id: "usr_1" } }) as Run;
const started = (tool: string) => event("run.tool_call.started", { tool_id: tool });
const done = (tool: string) => event("run.tool_call.completed", { tool_id: tool, output: {} });
const failed = (tool: string) => event("run.tool_call.completed", { tool_id: tool, error: { code: "tool.failed" } });

describe("runHighlight", () => {
  test("nothing_without_a_run", () => {
    expect(runHighlight(DATA, null)).toBeNull();
  });

  test("thinking_the_agent_works_and_the_edge_in_is_live", () => {
    expect(runHighlight(DATA, { run: run("running"), events: [] })).toEqual({
      edges: { "in-conversation>agent": "live" },
      moments: {},
      live: "agent",
      failed: null,
      nodes: { "in-conversation": { state: "done", ms: null }, agent: { state: "running", ms: null } },
      unused: [],
      over: false,
    });
  });

  test("a_tool_call_open_is_the_live_edge_and_the_way_in_is_taken", () => {
    const h = runHighlight(DATA, { run: run("running"), events: [started("http.get")] });
    expect(h).toEqual({
      edges: { "in-conversation>agent": "run", "agent>cap-tool-http.get": "live" },
      moments: { "cap-tool-http.get": "call" },
      live: "cap-tool-http.get",
      failed: null,
      nodes: { "in-conversation": { state: "done", ms: null }, "cap-tool-http.get": { state: "running", ms: null }, agent: { state: "running", ms: null } },
      unused: [],
      over: false,
    });
  });

  test("done_the_path_stays_and_reaches_the_outputs_and_the_tools_pairs_go_quiet", () => {
    const h = runHighlight(DATA, { run: run("succeeded"), events: [started("http.get"), done("http.get")] });
    expect(h).toEqual({
      edges: { "in-conversation>agent": "run", "agent>out-format": "run", "agent>out-reply": "run" },
      moments: {},
      live: null,
      failed: null,
      nodes: {
        "in-conversation": { state: "done", ms: null },
        "cap-tool-http.get": { state: "done", ms: null },
        agent: { state: "done", ms: null },
        "out-format": { state: "done", ms: null },
        "out-reply": { state: "done", ms: null },
      },
      unused: ["in-api", "cap-tool-email.send"],
      over: true,
    });
  });

  test("a_failed_run_is_red_on_the_result_of_the_tool_that_failed_last_else_on_the_agent", () => {
    expect(runHighlight(DATA, { run: run("failed"), events: [failed("email.send")] })).toEqual({
      edges: { "in-conversation>agent": "run", "cap-tool-email.send>agent": "failed" },
      moments: {},
      live: null,
      failed: "cap-tool-email.send",
      nodes: { "in-conversation": { state: "done", ms: null }, "cap-tool-email.send": { state: "failed", ms: null }, agent: { state: "failed", ms: null } },
      unused: ["in-api", "cap-tool-http.get", "out-format", "out-reply"],
      over: true,
    });
    // A later call of the same tool that worked clears it: the run failed in the agent.
    expect(runHighlight(DATA, { run: run("timed_out"), events: [failed("http.get"), done("http.get")] })).toEqual({
      edges: { "in-conversation>agent": "failed" },
      moments: {},
      live: null,
      failed: "agent",
      nodes: { "in-conversation": { state: "done", ms: null }, "cap-tool-http.get": { state: "done", ms: null }, agent: { state: "failed", ms: null } },
      unused: ["in-api", "cap-tool-email.send", "out-format", "out-reply"],
      over: true,
    });
  });

  test("a_cancelled_run_keeps_its_path_and_nothing_is_red", () => {
    expect(runHighlight(DATA, { run: run("cancelled"), events: [done("http.get")] })).toEqual({
      edges: { "in-conversation>agent": "run" },
      moments: {},
      live: null,
      failed: null,
      nodes: { "in-conversation": { state: "done", ms: null }, "cap-tool-http.get": { state: "done", ms: null }, agent: { state: "skipped", ms: null, stopped: true } },
      unused: ["in-api", "cap-tool-email.send", "out-format", "out-reply"],
      over: true,
    });
  });

  test("a_tool_the_diagram_does_not_show_is_left_out", () => {
    expect(runHighlight(DATA, { run: run("running"), events: [started("files.read")] })?.edges).toEqual({ "in-conversation>agent": "live" });
  });

  test("each_node_it_used_has_its_state_and_time_from_the_events", () => {
    const at = (type: string, tool: string, time: string, extra: Record<string, unknown> = {}) =>
      ({ ...event(type, { tool_id: tool, ...extra }), time }) as RunEvent;
    const timed = { ...run("succeeded"), started_at: "2026-12-16T10:00:00Z", ended_at: "2026-12-16T10:00:16Z" } as Run;
    const h = runHighlight(DATA, {
      run: timed,
      events: [
        at("run.tool_call.started", "http.get", "2026-12-16T10:00:01Z"),
        at("run.tool_call.completed", "http.get", "2026-12-16T10:00:04Z", { output: {} }),
        // A second call of the same tool adds its time.
        at("run.tool_call.started", "http.get", "2026-12-16T10:00:05Z"),
        at("run.tool_call.completed", "http.get", "2026-12-16T10:00:07Z", { output: {} }),
      ],
    })!;
    expect(h.nodes["cap-tool-http.get"]).toEqual({ state: "done", ms: 5000 });
    expect(h.nodes.agent).toEqual({ state: "done", ms: 16000 });
    // Not used: the run is over and never called it.
    expect(h.nodes["cap-tool-email.send"]).toBeUndefined();
    expect(h.over).toBe(true);
  });

  test("working_nodes_carry_when_they_started_so_their_time_ticks", () => {
    const live = { ...run("running"), started_at: "2026-12-16T10:00:00Z" } as Run;
    const open = { ...started("http.get"), time: "2026-12-16T10:00:03Z" } as RunEvent;
    const h = runHighlight(DATA, { run: live, events: [open] })!;
    expect(h.nodes["cap-tool-http.get"]).toEqual({ state: "running", ms: null, since: Date.parse("2026-12-16T10:00:03Z") });
    expect(h.nodes.agent).toEqual({ state: "running", ms: null, since: Date.parse("2026-12-16T10:00:00Z") });
    expect(h.over).toBe(false);
  });

  test("a_tool_called_again_counts_on_from_its_finished_calls_while_the_new_one_runs", () => {
    const t = (type: string, time: string) => ({ ...event(type, { tool_id: "http.get", ...(type.endsWith("completed") ? { output: {} } : {}) }), time }) as RunEvent;
    const live = { ...run("running"), started_at: "2026-12-16T10:00:00Z" } as Run;
    const h = runHighlight(DATA, {
      run: live,
      events: [t("run.tool_call.started", "2026-12-16T10:00:01Z"), t("run.tool_call.completed", "2026-12-16T10:00:04Z"), t("run.tool_call.started", "2026-12-16T10:00:10Z")],
    })!;
    // 3 s already taken: the counter reads 3 s as the second call starts, not 0, and goes on to the sum.
    expect(h.nodes["cap-tool-http.get"]).toEqual({ state: "running", ms: null, since: Date.parse("2026-12-16T10:00:10Z") - 3000 });
  });

  test("the_knowledge_node_adds_up_the_time_of_every_knowledge_tool", () => {
    const data: AgentDiagramData = { ...DATA, capabilities: [...DATA.capabilities, node("cap-knowledge")] };
    const t = (type: string, tool: string, time: string) => ({ ...event(type, { tool_id: tool, ...(type.endsWith("completed") ? { output: {} } : {}) }), time }) as RunEvent;
    const h = runHighlight(data, {
      run: run("succeeded"),
      events: [
        t("run.tool_call.started", "knowledge.search", "2026-12-16T10:00:00Z"),
        t("run.tool_call.completed", "knowledge.search", "2026-12-16T10:00:02Z"),
        t("run.tool_call.started", "knowledge.read", "2026-12-16T10:00:03Z"),
        t("run.tool_call.completed", "knowledge.read", "2026-12-16T10:00:08Z"),
      ],
    })!;
    expect(h.nodes["cap-knowledge"]).toEqual({ state: "done", ms: 7000 });
  });

  test("the_input_a_run_came_in_by_is_read_from_the_run_and_unknown_marks_no_input_unused", () => {
    const data: AgentDiagramData = { ...DATA, inputs: [...DATA.inputs, node("in-trigger-trg_1")] };
    const over = (extra: Partial<Run>) => runHighlight(data, { run: { ...run("succeeded"), ...extra } as Run, events: [] })!;
    const inputs = (h: ReturnType<typeof over>) => h.unused.filter((id) => id.startsWith("in-"));

    // An API key's run came in by the API; the conversation is the one not used.
    const byKey = over({ started_by: { kind: "api_key", id: "key_1" } });
    expect(byKey.edges["in-api>agent"]).toBe("run");
    expect(byKey.edges["in-conversation>agent"]).toBeUndefined();
    expect(inputs(byKey)).toEqual(["in-conversation", "in-trigger-trg_1"]);

    // A trigger's run, by that trigger.
    const fired = over({ started_by: { kind: "job", id: "job_1" }, trigger: { kind: "schedule", id: "trg_1" } });
    expect(fired.edges["in-trigger-trg_1>agent"]).toBe("run");
    expect(inputs(fired)).toEqual(["in-conversation", "in-api"]);

    // A thread's run, by the conversation; an API key's run in a thread (startRun's `thread_key`), by the API.
    expect(over({ started_by: { kind: "user", id: "usr_1" }, thread_id: "thr_1" }).edges["in-conversation>agent"]).toBe("run");
    const keyThread = over({ started_by: { kind: "api_key", id: "key_1" }, thread_id: "thr_1" });
    expect(keyThread.edges["in-api>agent"]).toBe("run");
    expect(inputs(keyThread)).toEqual(["in-conversation", "in-trigger-trg_1"]);

    // A trigger no longer drawn: no way in is drawn, and none of the others is called unused but by its run.
    const gone = over({ started_by: { kind: "job", id: "job_1" }, trigger: { kind: "schedule", id: "trg_gone" } });
    expect(Object.keys(gone.edges).filter((k) => k.endsWith(">agent"))).toEqual([]);
    expect(inputs(gone)).toEqual([]);
    // Nor when the diagram has no trigger nodes at all (the triggers not read yet, or not readable).
    const unread = runHighlight({ ...data, inputs: data.inputs.filter((n) => !n.id.startsWith("in-trigger-")) }, { run: { ...run("succeeded"), started_by: { kind: "job", id: "job_1" }, trigger: { kind: "schedule", id: "trg_1" } } as Run, events: [] })!;
    expect(inputs(unread)).toEqual([]);

    // A run that does not say how it came in: drawn by the conversation, but no input is "Not used".
    const unknown = over({ started_by: { kind: "system", id: "system" } });
    expect(unknown.edges["in-conversation>agent"]).toBe("run");
    expect(inputs(unknown)).toEqual([]);
  });

  test("a_knowledge_search_marks_knowledge_and_a_child_run_its_sub_agent", () => {
    const data: AgentDiagramData = {
      ...DATA,
      capabilities: [...DATA.capabilities, node("cap-knowledge"), node("cap-child-agt_2"), node("cap-hosts")],
    };
    const t = (type: string, payload: Record<string, unknown>, time: string) => ({ ...event(type, payload), time }) as RunEvent;
    const h = runHighlight(data, {
      run: run("succeeded"),
      events: [
        t("run.tool_call.completed", { tool_id: "knowledge.search", output: {} }, "2026-12-16T10:00:01Z"),
        t("run.child.started", { child_run_id: "run_c" }, "2026-12-16T10:00:02Z"),
        t("run.child.resolved", { child_run_id: "run_c", outcome: "succeeded" }, "2026-12-16T10:00:06Z"),
      ],
    })!;
    expect(h.nodes["cap-knowledge"]).toEqual({ state: "done", ms: null });
    // The run is over: Knowledge's call and result are both quiet.
    expect(h.edges["agent>cap-knowledge"]).toBeUndefined();
    expect(h.edges["cap-knowledge>agent"]).toBeUndefined();
    // The only sub-agent: the child run is its.
    expect(h.nodes["cap-child-agt_2"]).toEqual({ state: "done", ms: 4000 });
    // Hosts cannot be told from the events: unmarked, never "Not used".
    expect(h.nodes["cap-hosts"]).toBeUndefined();
    expect(h.unused).not.toContain("cap-hosts");
    expect(h.unused).toEqual(["in-api", "cap-tool-http.get", "cap-tool-email.send"]);
  });

  test("with_two_sub_agents_a_child_run_names_its_agent_or_marks_none", () => {
    const data: AgentDiagramData = { ...DATA, capabilities: [node("cap-child-a"), node("cap-child-b")] };
    const named = runHighlight(data, { run: run("running"), events: [event("run.child.started", { child_run_id: "r1", child_agent_id: "b" })] })!;
    expect(named.nodes["cap-child-b"]?.state).toBe("running");
    expect(named.edges["agent>cap-child-b"]).toBe("live");
    const unnamed = runHighlight(data, { run: run("succeeded"), events: [event("run.child.started", { child_run_id: "r1" })] })!;
    expect(unnamed.nodes["cap-child-a"]).toBeUndefined();
    expect(unnamed.nodes["cap-child-b"]).toBeUndefined();
    expect(unnamed.unused).not.toContain("cap-child-a");
  });

  test("a_waiting_run_is_a_persons_turn_before_the_approval_event", () => {
    expect(runHighlight(DATA, { run: run("waiting"), events: [] })!.nodes.agent.state).toBe("waiting_for_person");
  });

  test("a_call_the_run_ended_under_is_stopped_and_an_open_approval_waits_for_a_person", () => {
    const h = runHighlight(DATA, { run: run("timed_out"), events: [started("http.get")] })!;
    expect(h.nodes["cap-tool-http.get"]).toEqual({ state: "skipped", ms: null, stopped: true });
    const asking = runHighlight(DATA, { run: run("waiting"), events: [event("run.pending_action.created", { pending_action_id: "pa_1" })] })!;
    expect(asking.nodes.agent.state).toBe("waiting_for_person");
  });
});

describe("the call and result edges of a called node (toolMoments)", () => {
  const llm = () => event("run.llm_call.started", { provider: "prv_1" });
  const live = (events: RunEvent[], status: Run["status"] = "running") => runHighlight(DATA, { run: run(status), events })!;
  const pair = (h: RunHighlight, tool: string) => ({ call: h.edges[`agent>cap-tool-${tool}`], result: h.edges[`cap-tool-${tool}>agent`], moment: h.moments[`cap-tool-${tool}`] });

  test("call_then_result_then_next_step_then_idle", () => {
    // In flight: the call edge is the moment, the result edge quiet.
    const call = live([llm(), started("http.get")]);
    expect(pair(call, "http.get")).toEqual({ call: "live", result: undefined, moment: "call" });
    expect(call.live).toBe("cap-tool-http.get");
    // Back: the result edge is the moment; the agent works on it and the edge in is not live.
    const back = live([llm(), started("http.get"), done("http.get")]);
    expect(pair(back, "http.get")).toEqual({ call: undefined, result: "live", moment: "result" });
    expect(back.live).toBe("agent");
    expect(back.edges["in-conversation>agent"]).toBe("run");
    // The agent's next step took it in: both quiet, the agent works on what came in.
    const next = live([llm(), started("http.get"), done("http.get"), llm()]);
    expect(pair(next, "http.get")).toEqual({ call: undefined, result: undefined, moment: undefined });
    expect(next.edges["in-conversation>agent"]).toBe("live");
    // The run ends: idle, nothing is the moment.
    const over = live([llm(), started("http.get"), done("http.get"), llm()], "succeeded");
    expect(over.moments).toEqual({});
    expect(pair(over, "http.get")).toEqual({ call: undefined, result: undefined, moment: undefined });
  });

  test("each_next_step_kind_ends_the_result_moment", () => {
    for (const step of [
      event("run.llm_call.started", {}),
      event("run.llm_call.completed", {}),
      started("email.send"),
      event("run.child.started", { child_run_id: "run_c" }),
      event("run.pending_action.created", { pending_action_id: "pa_1" }),
      event("run.output.produced", {}),
    ]) {
      expect(live([started("http.get"), done("http.get"), step]).moments["cap-tool-http.get"]).toBeUndefined();
    }
    // Anything else (a log line, progress) leaves the result the moment.
    expect(live([started("http.get"), done("http.get"), event("run.log.appended", {})]).moments["cap-tool-http.get"]).toBe("result");
  });

  test("calls_side_by_side_each_keep_their_own_moment", () => {
    // Two tools called together: one back, the other still in flight.
    const h = live([llm(), started("http.get"), started("email.send"), done("http.get")]);
    expect(h.moments).toEqual({ "cap-tool-http.get": "result", "cap-tool-email.send": "call" });
    expect(pair(h, "http.get")).toEqual({ call: undefined, result: "live", moment: "result" });
    expect(pair(h, "email.send")).toEqual({ call: "live", result: undefined, moment: "call" });
    // Both back before the next step: both results are the moment.
    expect(live([llm(), started("http.get"), started("email.send"), done("http.get"), done("email.send")]).moments).toEqual({
      "cap-tool-http.get": "result",
      "cap-tool-email.send": "result",
    });
    // Two calls of one tool: its call edge stays live until both are back.
    expect(live([started("http.get"), started("http.get"), done("http.get")]).moments).toEqual({ "cap-tool-http.get": "call" });
    expect(live([started("http.get"), started("http.get"), done("http.get"), done("http.get")]).moments).toEqual({ "cap-tool-http.get": "result" });
  });

  test("interleaved_a_new_call_after_a_result_is_the_agents_next_step", () => {
    const h = live([started("http.get"), done("http.get"), started("email.send")]);
    expect(h.moments).toEqual({ "cap-tool-email.send": "call" });
    expect(pair(h, "http.get")).toEqual({ call: undefined, result: undefined, moment: undefined });
  });

  test("a_failed_call_brings_back_a_red_result_that_stays_red_until_a_call_of_it_works", () => {
    const back = live([started("email.send"), failed("email.send")]);
    expect(pair(back, "email.send")).toEqual({ call: undefined, result: "failed", moment: "result" });
    // Taken in: no longer the moment, still red (the node says Failed too).
    const after = live([started("email.send"), failed("email.send"), llm()]);
    expect(pair(after, "email.send")).toEqual({ call: undefined, result: "failed", moment: undefined });
    // A later call of it that worked clears the red.
    expect(pair(live([started("email.send"), failed("email.send"), llm(), started("email.send"), done("email.send")]), "email.send")).toEqual({
      call: undefined,
      result: "live",
      moment: "result",
    });
  });

  test("a_completion_without_its_start_is_a_result_moment_alone", () => {
    expect(pair(live([done("http.get")]), "http.get")).toEqual({ call: undefined, result: "live", moment: "result" });
  });

  test("the_runs_end_ends_every_moment_even_before_the_run_reads_over", () => {
    for (const end of ["run.run.succeeded", "run.run.failed", "run.run.cancelled", "run.run.timed_out", "run.box.lost", "run.box.exited"]) {
      expect(live([started("http.get"), started("email.send"), done("email.send"), event(end, {})]).moments).toEqual({});
    }
    // A call the run ended under: both edges quiet once the run is over.
    expect(pair(live([started("http.get")], "cancelled"), "http.get")).toEqual({ call: undefined, result: undefined, moment: undefined });
  });

  test("a_sub_agent_and_knowledge_have_the_pair_too", () => {
    const data: AgentDiagramData = { ...DATA, capabilities: [node("cap-knowledge"), node("cap-child-agt_2")] };
    const at = (events: RunEvent[]) => runHighlight(data, { run: run("running"), events })!;
    expect(at([event("run.child.started", { child_run_id: "run_c" })]).edges["agent>cap-child-agt_2"]).toBe("live");
    const resolved = at([event("run.child.started", { child_run_id: "run_c" }), event("run.child.resolved", { child_run_id: "run_c", outcome: "failed" })]);
    expect(resolved.moments).toEqual({ "cap-child-agt_2": "result" });
    expect(resolved.edges["cap-child-agt_2>agent"]).toBe("failed");
    const search = at([started("knowledge.search"), done("knowledge.search")]);
    expect(search.moments).toEqual({ "cap-knowledge": "result" });
    expect(search.edges["cap-knowledge>agent"]).toBe("live");
  });

  test("toolMoments_skips_events_of_nodes_not_drawn", () => {
    const moments = toolMoments([started("x"), done("x")], () => null, false);
    expect(moments).toEqual({ moments: {}, failed: {} });
  });
});

test("the_store_tells_its_readers_each_new_read_once", () => {
  const store = createRunTraceStore();
  const heard = vi.fn();
  const stop = store.subscribe(heard);
  const trace = { run: run("running"), events: [] };
  store.set(trace);
  store.set({ ...trace });
  expect(heard).toHaveBeenCalledTimes(1);
  expect(store.get()).toBe(trace);
  store.set(null);
  stop();
  store.set(trace);
  expect(heard).toHaveBeenCalledTimes(2);
});

describe("every run is seen live for a moment (oaf-ui#141, A9)", () => {
  test("a_run_already_over_when_first_heard_of_shows_working_for_the_minimum_then_as_it_ended", () => {
    vi.useFakeTimers();
    try {
      const store = createRunTraceStore(2000);
      const heard = vi.fn();
      store.subscribe(heard);
      const done = { run: run("succeeded"), events: [] };
      store.set(done);
      // Held as working: the edge in is live, as a run that is still going.
      expect(store.get()?.run.status).toBe("running");
      expect(runHighlight(DATA, store.get())?.edges["in-conversation>agent"]).toBe("live");
      // Another read of the same ended run does not end the wait early.
      vi.advanceTimersByTime(1500);
      store.set({ run: { ...done.run }, events: [] });
      expect(store.get()?.run.status).toBe("running");
      vi.advanceTimersByTime(600);
      expect(store.get()?.run.status).toBe("succeeded");
      expect(runHighlight(DATA, store.get())?.edges["agent>out-reply"]).toBe("run");
      expect(heard).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  test("a_run_seen_working_long_enough_shows_its_end_at_once_and_a_cleared_trace_stops_the_wait", () => {
    vi.useFakeTimers();
    try {
      const store = createRunTraceStore(2000);
      store.set({ run: run("running"), events: [] });
      vi.advanceTimersByTime(2500);
      const failed = { run: run("failed"), events: [] };
      store.set(failed);
      expect(store.get()).toBe(failed);

      store.set({ run: { id: "run_2", status: "succeeded" } as Run, events: [] });
      expect(store.get()?.run.status).toBe("running");
      store.set(null);
      expect(store.get()).toBeNull();
      vi.advanceTimersByTime(3000);
      expect(store.get()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

test("the_store_measures_the_clock_offset_from_events_that_arrive_new_never_from_history", () => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  try {
    const store = createRunTraceStore(0);
    const at = (time: string) => ({ ...started("http.get"), time }) as RunEvent;
    const live = { ...run("running"), started_at: "2026-12-16T10:00:00Z" } as Run;
    // This browser is 30 s ahead of the service. The first read is history: nothing measured.
    vi.setSystemTime(new Date("2026-12-16T10:01:00Z"));
    const first = [at("2026-12-16T10:00:10Z")];
    store.set({ run: live, events: first });
    expect(store.get()?.clockOffsetMs).toBeUndefined();
    // A new event arrives 1 s after the service wrote it: offset 31 s (30 skew + 1 delay).
    vi.setSystemTime(new Date("2026-12-16T10:01:01Z"));
    store.set({ run: live, events: [...first, at("2026-12-16T10:00:30Z")] });
    expect(store.get()?.clockOffsetMs).toBe(31_000);
    // A quicker one wins: the smallest reading is the closest to the skew.
    vi.setSystemTime(new Date("2026-12-16T10:01:10.200Z"));
    store.set({ run: live, events: [...first, at("2026-12-16T10:00:40Z")] });
    expect(store.get()?.clockOffsetMs).toBe(30_200);
    // And the timers read on this clock.
    const h = runHighlight(DATA, store.get())!;
    expect(h.nodes.agent.since).toBe(Date.parse("2026-12-16T10:00:00Z") + 30_200);
  } finally {
    vi.useRealTimers();
  }
});

describe("the newest run keeps the diagram (oaf-ui#150)", () => {
  const ended = (id: string, order?: number, status: Run["status"] = "succeeded") => ({ run: { ...run(status), id }, events: [] as RunEvent[], order });

  test("two_ended_runs_heard_again_in_turn_never_show_working_again", () => {
    vi.useFakeTimers();
    try {
      const store = createRunTraceStore(2000);
      // The input form's run, then a Chat run: both ended, each past its minimum live time.
      store.set(ended("run_form", 1));
      vi.advanceTimersByTime(2500);
      const chat = ended("run_chat", 2, "failed");
      store.set(chat);
      vi.advanceTimersByTime(2500);
      expect(store.get()?.run).toMatchObject({ id: "run_chat", status: "failed" });
      const heard = vi.fn();
      store.subscribe(heard);
      // A re-render hears both cards again, in turn, with fresh reads: the older run is left out.
      for (let i = 0; i < 3; i++) {
        store.set(ended("run_form", 1));
        store.set({ ...chat });
        expect(store.get()?.run).toMatchObject({ id: "run_chat", status: "failed" });
      }
      expect(heard).toHaveBeenCalledTimes(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test("a_first_read_of_an_older_run_that_arrives_after_a_newer_run_ended_is_left_out", () => {
    vi.useFakeTimers();
    try {
      const store = createRunTraceStore(2000);
      // The form run started first (order 1), but its first read is held; the Chat run (order 2) is read and ends.
      store.set({ run: { ...run("running"), id: "run_chat" }, events: [], order: 2 });
      vi.advanceTimersByTime(2500);
      const end = ended("run_chat", 2);
      store.set(end);
      expect(store.get()).toMatchObject({ run: { id: "run_chat", status: "succeeded" } });
      // Then the form run's first read arrives, ended: it never shows, as working or otherwise.
      store.set(ended("run_form", 1));
      expect(store.get()?.run).toMatchObject({ id: "run_chat", status: "succeeded" });
      // Nor after a new message clears the trace.
      store.set(null);
      store.set(ended("run_form", 1));
      expect(store.get()).toBeNull();
      // A newer run shows, working for its moment.
      store.set(ended("run_next", 3));
      expect(store.get()?.run).toMatchObject({ id: "run_next", status: "running" });
    } finally {
      vi.useRealTimers();
    }
  });

  test("writes_without_an_order_follow_each_pick_even_back_to_an_earlier_run", () => {
    // The run picker: each pick clears the store and writes the picked run, with no order.
    const store = createRunTraceStore(0);
    for (const id of ["run_timed_out", "run_done", "run_timed_out"]) {
      store.set(null);
      store.set(ended(id));
      expect(store.get()?.run.id).toBe(id);
    }
  });
});
