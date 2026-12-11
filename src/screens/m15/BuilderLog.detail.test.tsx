// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A builder log line's detail shows the call it was** (oaf-ui#57).
 *
 * Every event here is in the shape the box writes (`assistant_tools/executor.py`, `_line`): a
 * `run.tool_call.started` whose `input` is the request (`query` or `body`, then `path`), and a
 * `run.tool_call.completed` whose `output` is the API's answer, with `error` null or a catalogued
 * code. The UI used to read `payload.input` on the completion and `payload.output.operation` /
 * `payload.output.result`, none of which the box has ever written, so every detail on the tester
 * opened as `{ "operation": "", "input": null, "output": null }`.
 */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import type { RunEvent } from "../../api/runs";
import { renderSignedIn } from "../harness";
import { BuilderLog, logLinesOf } from "./BuilderLog";

let seq = 0;

/** One `run.tool_call.started`, as the box writes it: the request and nothing else. */
const started = (tool: string, request: Record<string, unknown>): RunEvent =>
  ({ id: `ev_${++seq}`, seq, type: "run.tool_call.started", payload: { tool_id: tool, schema_version: 1, input: request, untrusted: false } }) as unknown as RunEvent;

/** One `run.tool_call.completed`: the API's answer, or a catalogued code when it was refused. */
const completed = (tool: string, output: unknown, error: { code: string } | null = null): RunEvent =>
  ({ id: `ev_${++seq}`, seq, type: "run.tool_call.completed", payload: { tool_id: tool, schema_version: 1, output, untrusted: false, error } }) as unknown as RunEvent;

/** The log's one open detail, as text. */
async function detail(events: RunEvent[]): Promise<string[]> {
  const user = userEvent.setup();
  await renderSignedIn(new FakeApi(), () => <BuilderLog lines={logLinesOf(events)} changes={[]} onUndone={() => undefined} />);
  for (const toggle of await screen.findAllByRole("button", { name: "Show details" })) await user.click(toggle);
  return [...document.querySelectorAll("pre")].map((pre) => pre.textContent ?? "");
}

test("a line's detail is the request its start carried and the answer its completion carried", async () => {
  const [open] = await detail([
    started("agents.get", { path: "/v1/agents/agt_1" }),
    completed("agents.get", { id: "agt_1", name: "Refunds", revision: 3 }),
  ]);
  const shown = JSON.parse(open) as { request: Record<string, unknown>; output: Record<string, unknown> };
  expect(shown.request).toEqual({ path: "/v1/agents/agt_1" });
  expect(shown.output).toEqual({ id: "agt_1", name: "Refunds", revision: 3 });
  // The defect this test is about: the keys the UI used to read, and the empty detail they gave.
  expect(open).not.toContain('"operation"');
  expect(open).not.toContain('"input": null');
  expect(open).not.toContain('"output": null');
});

test("a write's body and a read's query are in the detail, because the request is", async () => {
  const [write, read] = await detail([
    started("agents.update_draft", { body: { prompt: "Be brief." }, path: "/v1/agents/agt_1" }),
    completed("agents.update_draft", { revision: 4 }),
    started("tools.find", { query: { q: "email" }, path: "/v1/tools" }),
    completed("tools.find", { items: [{ tool_id: "gmail.read" }] }),
  ]);
  expect(JSON.parse(write).request).toEqual({ body: { prompt: "Be brief." }, path: "/v1/agents/agt_1" });
  expect(JSON.parse(read).request).toEqual({ query: { q: "email" }, path: "/v1/tools" });
});

test("a refused call shows its error code, not an empty answer", async () => {
  const [open] = await detail([
    started("agents.update_draft", { body: { prompt: "Be brief." }, path: "/v1/agents/agt_1" }),
    completed("agents.update_draft", null, { code: "agent.locked" }),
  ]);
  expect(open).toContain("agent.locked");
  expect(JSON.parse(open)).toEqual({ request: { body: { prompt: "Be brief." }, path: "/v1/agents/agt_1" }, error: { code: "agent.locked" } });
});

test("each completion takes its own tool's oldest open start, so repeated calls do not swap requests", () => {
  const lines = logLinesOf([
    started("agents.get", { path: "/v1/agents/agt_1" }),
    completed("agents.get", { revision: 1 }),
    started("agents.get", { path: "/v1/agents/agt_2" }),
    started("tools.find", { query: { q: "" }, path: "/v1/tools" }),
    completed("tools.find", { items: [] }),
    completed("agents.get", { revision: 2 }),
  ]);
  expect(lines.map((l) => l.request?.path)).toEqual(["/v1/agents/agt_1", "/v1/tools", "/v1/agents/agt_2"]);
});

test("a start with no completion is not a line yet, and a completion with no start is still one", () => {
  const lines = logLinesOf([started("agents.get", { path: "/v1/agents/agt_1" }), started("tools.find", { path: "/v1/tools" }), completed("tools.find", { items: [] })]);
  expect(lines).toHaveLength(1);
  expect(lines[0].request).toEqual({ path: "/v1/tools" });
  // A stream read from the middle: the start is behind the `after` position, and the answer still shows.
  const orphan = logLinesOf([completed("agents.get", { revision: 9 })]);
  expect(orphan).toHaveLength(1);
  expect(orphan[0].request).toBeNull();
});
