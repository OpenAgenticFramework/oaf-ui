// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The agent step's agent, chosen by name from the agents the person may read (workflow-2). */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { FAKE_NODE_KINDS } from "../../api/fake.workflows";
import type { WorkflowNode } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import { NodePanel } from "./NodePanel";

async function panel(fake: FakeApi, settings: Record<string, unknown>, editable = true) {
  const node: WorkflowNode = { id: "triage", kind: { slug: "agent.published", version: 1 }, settings, position: { x: 0, y: 0 }, mode: "per_item" };
  const changed: WorkflowNode[] = [];
  await renderSignedIn(fake, () => (
    <NodePanel node={node} kind={FAKE_NODE_KINDS.find((k) => k.slug === "agent.published")} problems={[]} editable={editable} onChange={(n) => changed.push(n)} onClose={() => {}} />
  ));
  return changed;
}

test("choosing a published agent by name writes its id to agent_id and keeps the other settings", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  fake.draftAgent("Weekly report");
  const changed = await panel(fake, { thread_key: "item.data.id" });
  const button = await screen.findByRole("button", { name: "Agent Choose an agent" });
  await user.click(button);
  const list = await screen.findByRole("listbox", { name: "Agent" });
  expect(within(list).getByRole("option", { name: /Weekly report/ })).toHaveAttribute("aria-disabled", "true");
  await user.click(within(list).getByRole("option", { name: /Lead triage/ }));
  expect(changed.at(-1)!.settings).toEqual({ thread_key: "item.data.id", agent_id: lead.id });
  // The id is no longer typed: no text box named Agent.
  expect(screen.queryByRole("textbox", { name: "Agent" })).toBeNull();
});

test("a saved agent shows by name and its published version", async () => {
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  await panel(fake, { agent_id: lead.id });
  expect(await screen.findByRole("button", { name: "Agent Lead triage" })).toHaveTextContent("Published v1");
});

test("a saved id the list does not hold stays, shown as not found", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Lead triage" });
  const changed = await panel(fake, { agent_id: "agt_gone" });
  const button = await screen.findByRole("button", { name: "Agent Agent not found" });
  expect(button).toHaveTextContent("agt_gone");
  expect(screen.getByText("That agent was deleted or you cannot see it. Choose another; the rest of the step stays as it is.")).toBeVisible();
  expect(changed).toEqual([]);
});

test("when the list cannot be read, the field stays the text box it was", async () => {
  const fake = new FakeApi();
  fake.failNext("GET", "/v1/agents", 500, "internal");
  await panel(fake, { agent_id: "agt_1" });
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Agent" })).toHaveValue("agt_1"));
});

test("read-only, the agent is shown and cannot be changed", async () => {
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  await panel(fake, { agent_id: lead.id }, false);
  expect(await screen.findByRole("button", { name: "Agent Lead triage" })).toBeDisabled();
});
