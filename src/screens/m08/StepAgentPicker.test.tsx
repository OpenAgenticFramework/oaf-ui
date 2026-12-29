// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The agent step's agent, chosen by name from the agents the person may read (workflow-2). */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { FAKE_NODE_KINDS } from "../../api/fake.workflows";
import type { WorkflowNode } from "../../ds/canvas/graph";
import { renderSignedIn } from "../harness";
import AgentsList from "../m06/AgentsList";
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

test("an agent published a moment ago is choosable the next time the step's panel shows (review 314 P2-1)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.publishAgent({ name: "Lead triage" });
  const draft = fake.draftAgent("Weekly report");
  await panel(fake, {});
  await user.click(await screen.findByRole("button", { name: "Agent Choose an agent" }));
  expect(within(await screen.findByRole("listbox", { name: "Agent" })).getByRole("option", { name: /Weekly report/ })).toHaveAttribute("aria-disabled", "true");
  cleanup();
  // Published within the directory's 60 s: the shared copy is still fresh, the picker reads it again anyway.
  fake.publishDraft(draft.id);
  await panel(fake, {});
  await user.click(await screen.findByRole("button", { name: "Agent Choose an agent" }));
  const list = await screen.findByRole("listbox", { name: "Agent" });
  await waitFor(() => expect(within(list).getByRole("option", { name: /Weekly report/ })).not.toHaveAttribute("aria-disabled"));
});

test("a saved agent shows by name and its published version", async () => {
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  await panel(fake, { agent_id: lead.id });
  expect(await screen.findByRole("button", { name: "Agent Lead triage Published v1" })).toHaveTextContent("Published v1");
});

test("a saved id the list does not hold stays, shown as not found", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Lead triage" });
  const changed = await panel(fake, { agent_id: "agt_gone" });
  const button = await screen.findByRole("button", { name: /^Agent Agent not found/ });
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

test("a failed re-read keeps the picker and the list it already holds (review 314b P3-1)", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  await panel(fake, { agent_id: lead.id });
  await screen.findByRole("button", { name: "Agent Lead triage Published v1" });
  cleanup();
  // The panel shows again and reads the list again; that read fails, the copy already read is still good.
  fake.failNext("GET", "/v1/agents", 500, "internal");
  await panel(fake, { agent_id: lead.id });
  await waitFor(() => expect(fake.requestsTo("/v1/agents", "GET").length).toBeGreaterThanOrEqual(2));
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.queryByRole("textbox", { name: "Agent" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Agent Lead triage Published v1" }));
  expect(within(await screen.findByRole("listbox", { name: "Agent" })).getByRole("option", { name: /Lead triage/ })).toBeVisible();
});

test("read-only, the agent is shown and cannot be changed", async () => {
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  await panel(fake, { agent_id: lead.id }, false);
  expect(await screen.findByRole("button", { name: "Agent Lead triage Published v1" })).toBeDisabled();
});

test("each row and the button show the same avatar as the agent's card: its robot, or its uploaded picture, drafts too", async () => {
  const realCreate = URL.createObjectURL;
  URL.createObjectURL = (() => "blob:picture-1") as typeof URL.createObjectURL;
  try {
    const user = userEvent.setup();
    const fake = new FakeApi();
    const lead = fake.publishAgent({ name: "Lead triage" });
    const support = fake.publishAgent({ name: "Support replies" });
    const draft = fake.draftAgent("Weekly report");
    fake.plantAgentPicture(support.id);
    const node: WorkflowNode = { id: "triage", kind: { slug: "agent.published", version: 1 }, settings: { agent_id: lead.id }, position: { x: 0, y: 0 }, mode: "per_item" };
    await renderSignedIn(fake, () => (
      <>
        <AgentsList />
        <NodePanel node={node} kind={FAKE_NODE_KINDS.find((k) => k.slug === "agent.published")} problems={[]} editable onChange={() => {}} onClose={() => {}} />
      </>
    ));
    const cards = await screen.findByRole("list", { name: "Agents" });
    const card = (name: string) => within(cards).getAllByRole("listitem").find((item) => within(item).queryByRole("link", { name }))!;
    const avatarIn = (scope: HTMLElement) => within(scope).getByTestId("agent-avatar");
    const robotOf = (avatar: HTMLElement) => ({ hue: avatar.dataset.hue, drawing: avatar.querySelector("[data-testid=agent-avatar-robot]")?.innerHTML });

    const button = await screen.findByRole("button", { name: "Agent Lead triage Published v1" });
    await waitFor(() => expect(card("Lead triage")).toBeTruthy());
    expect(robotOf(avatarIn(button))).toEqual(robotOf(avatarIn(card("Lead triage"))));

    await user.click(button);
    const list = await screen.findByRole("listbox", { name: "Agent" });
    for (const name of ["Lead triage", "Support replies", "Weekly report"]) {
      const row = within(list).getByRole("option", { name: new RegExp(name) });
      expect(robotOf(avatarIn(row))).toEqual(robotOf(avatarIn(card(name))));
    }
    // The uploaded picture is the one the card shows, on the row as well.
    const supportRow = within(list).getByRole("option", { name: /Support replies/ });
    await waitFor(() => expect(within(supportRow).getByTestId("agent-avatar-picture")).toHaveAttribute("src", "blob:picture-1"));
    await waitFor(() => expect(within(card("Support replies")).getByTestId("agent-avatar-picture")).toHaveAttribute("src", "blob:picture-1"));
    expect(within(list).getByRole("option", { name: /Weekly report/ })).toHaveAttribute("aria-disabled", "true");
    expect(draft.id).toMatch(/^agt_/);
  } finally {
    URL.createObjectURL = realCreate;
  }
});

test("a saved id not in the list shows the robot that id draws, as the canvas tile does", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Lead triage" });
  await panel(fake, { agent_id: "agt_gone" });
  const button = await screen.findByRole("button", { name: /^Agent Agent not found/ });
  expect(within(button).getByTestId("agent-avatar")).toBeInTheDocument();
});

test("the panel head shows the agent's own avatar and names it, never the generic agent glyph", async () => {
  const fake = new FakeApi();
  const lead = fake.publishAgent({ name: "Lead triage" });
  await panel(fake, { agent_id: lead.id });
  const heading = await screen.findByRole("heading", { name: "triage (Agent · Lead triage)" });
  const head = heading.parentElement!;
  expect(within(head).getByTestId("agent-avatar")).toBeInTheDocument();
  expect(head.querySelector("svg.lucide-bot")).toBeNull();
});

test("the head of a step whose agent is gone says so, with the robot its id draws", async () => {
  const fake = new FakeApi();
  fake.publishAgent({ name: "Lead triage" });
  await panel(fake, { agent_id: "agt_gone" });
  const heading = await screen.findByRole("heading", { name: "triage (Agent · not found)" });
  expect(within(heading.parentElement!).getByTestId("agent-avatar")).toBeInTheDocument();
});
