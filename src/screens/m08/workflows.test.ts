// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `ApiDraftSource` over `FakeApi`'s M08 operations: what reaches `updateWorkflowDraft` (`If-Match`
 * from the revision, the graph alone), what comes back (the graph, the revision, the problems), and
 * each refusal by the API's own code.
 */
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { createApiClient } from "../../api/client";
import { DraftSaveError } from "../../ds/canvas/draft";
import type { WorkflowGraph } from "../../ds/canvas/graph";
import { newSession } from "../harness";
import { ApiDraftSource, listAllNodeKinds } from "./workflows";

async function setup() {
  const fake = new FakeApi();
  const session = newSession(fake);
  await session.resume();
  const client = createApiClient(fake.baseUrl, session);
  return { fake, client };
}

const manual: WorkflowGraph = {
  nodes: [{ id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" }],
  edges: [],
};

test("load reads getWorkflow's graph, revision and problems", async () => {
  const { fake, client } = await setup();
  const wf = fake.workflows.draft("Intake", { nodes: [{ ...manual.nodes[0], kind: { slug: "logic.if", version: 1 }, mode: "per_item" }], edges: [] });
  const seen: string[] = [];
  const snap = await new ApiDraftSource(client, wf.id, (w) => seen.push(w.id)).load();
  expect(snap.revision).toBe(1);
  expect(snap.graph.nodes.map((n) => n.id)).toEqual(["start"]);
  // An If with no trigger and no condition: the save check's problems come back as they are.
  expect(snap.problems.map((p) => p.reason).sort()).toEqual(["no_entry_trigger", "settings_invalid"]);
  expect(seen).toEqual([wf.id]);
});

test("save sends If-Match from the revision and the graph alone, and returns the next revision", async () => {
  const { fake, client } = await setup();
  const wf = fake.workflows.draft("Intake");
  fake.workflows.row(wf.id)!.description = "kept";
  await client.POST("/v1/workflows/{workflow_id}/lock", { params: { path: { workflow_id: wf.id } } });
  const source = new ApiDraftSource(client, wf.id);
  const snap = await source.save(manual, 1);
  const patch = fake.requestsTo(`/v1/workflows/${wf.id}`, "PATCH").at(-1)!;
  expect(patch.headers.get("if-match")).toBe('"1"');
  expect(Object.keys(patch.body as object)).toEqual(["graph"]);
  expect(snap.revision).toBe(2);
  expect(snap.problems).toEqual([]);
  expect(fake.workflows.row(wf.id)!.description).toBe("kept");
  // The next save names the revision the last one returned.
  await source.save(manual, snap.revision);
  expect(fake.requestsTo(`/v1/workflows/${wf.id}`, "PATCH").at(-1)!.headers.get("if-match")).toBe('"2"');
});

test("refusals come back as DraftSaveError with the API's code", async () => {
  const { fake, client } = await setup();
  const wf = fake.workflows.draft("Intake");
  const source = new ApiDraftSource(client, wf.id);
  const code = (p: Promise<unknown>) => p.then(() => "saved", (e: unknown) => (e instanceof DraftSaveError ? e.code : "other"));

  expect(await code(source.save(manual, 1))).toBe("workflow.lock_not_held");
  fake.workflows.plantLock(wf.id, "usr_2");
  expect(await code(source.save(manual, 1))).toBe("workflow.locked");
  fake.workflows.locks.delete(wf.id);
  await client.POST("/v1/workflows/{workflow_id}/lock", { params: { path: { workflow_id: wf.id } } });
  fake.workflows.saveAsHolder(wf.id, manual);
  expect(await code(source.save(manual, 1))).toBe("workflow.stale_draft");
  expect(await code(source.save(manual, 2))).toBe("saved");
});

test("listAllNodeKinds reads every page", async () => {
  const { fake, client } = await setup();
  const base = fake.workflows.kinds[0];
  fake.workflows.kinds = Array.from({ length: 450 }, (_, i) => ({ ...base, version: i + 1 }));
  const kinds = await listAllNodeKinds(client);
  expect(kinds).toHaveLength(450);
  expect(fake.requestsTo("/v1/node-kinds", "GET")).toHaveLength(3);
});
