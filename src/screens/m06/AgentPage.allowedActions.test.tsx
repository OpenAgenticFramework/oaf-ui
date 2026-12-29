// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The agent page offers what `getAgent` says this person may do** (`allowed_actions`,
 * oaf-api#160), over `FakeApi`, rather than what their role would allow: a share narrows a role, and
 * the role cannot tell. The answer outlives the writes, which carry no list.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { allSaved, AUTOSAVE, fillIn, menuActions, openSection } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const CALM = { pollMs: 5, ...AUTOSAVE };

const knowledgeReads = (fake: FakeApi, agentId: string) => fake.requestsTo(`/v1/agents/${agentId}/knowledge`, "GET");

test("a builder with only a use share is offered Run and nothing that would be refused", async () => {
  // The case the role got wrong (oaf-ui#244): a builder's role holds edit, test, copy and delete.
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.agentAllowedActions.set(agent.id, ["run"]);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  await screen.findByTestId("chat-memory");
  const actions = await menuActions(userEvent.setup());
  for (const refused of ["Copy", "Delete", "Unpublish", "Export"]) expect(actions).not.toContain(refused);
  expect(screen.queryByRole("tab", { name: "Edit" })).toBeNull();
  expect(knowledgeReads(fake, agent.id)).toHaveLength(0);
});

test("a person who may only test the agent sees its draft and may copy it, but not edit, publish or delete it", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.agentAllowedActions.set(agent.id, ["test", "draft", "run", "copy"]);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  const actions = await menuActions(userEvent.setup());
  expect(actions).toContain("Copy");
  for (const refused of ["Delete", "Unpublish", "Export"]) expect(actions).not.toContain(refused);
  expect(screen.queryByRole("tab", { name: "Edit" })).toBeNull();
  await waitFor(() => expect(knowledgeReads(fake, agent.id)).toHaveLength(1));
});

test("the answer outlives a save, whose own answer carries no list", async () => {
  // An editor by share: edit and the draft, not delete, which their builder role would offer.
  const fake = new FakeApi();
  const draft = fake.draftAgent("Open draft");
  fake.agentAllowedActions.set(draft.id, ["edit", "draft", "copy"]);
  await renderSignedIn(fake, () => <AgentProfile agentId={draft.id} {...CALM} />);
  await openSection(userEvent.setup(), "Configuration");
  await screen.findByRole("heading", { level: 1, name: "Open draft" });
  const user = userEvent.setup();
  expect(await menuActions(user)).not.toContain("Delete");
  await fillIn(user, screen.getByLabelText("Instructions"), "Saved once.");
  await allSaved();
  expect(fake.requestsTo(`/v1/agents/${draft.id}`, "PATCH").length).toBeGreaterThan(0);
  const after = await menuActions(user);
  expect(after).toContain("Copy");
  expect(after).not.toContain("Delete");
  // Holding the lock takes edit, not publish: the list has no publish, so Publish is not offered.
  expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
});

test("the list offers what it holds even where the role would not", async () => {
  // A role with no agent action at all: everything offered here comes from the list.
  const fake = new FakeApi();
  fake.on(
    "GET",
    "/v1/roles",
    async (req) => {
      const roles = (await (await fake.answerUnheld(req)).json()) as { role: string; actions: string[] }[];
      const kept = roles.map((r) => ({ ...r, actions: r.actions.filter((a) => !a.startsWith("agent.")) }));
      return new Response(JSON.stringify(kept), { status: 200, headers: { "content-type": "application/json" } });
    },
    Infinity,
  );
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.agentAllowedActions.set(agent.id, ["edit", "test", "draft", "run", "publish", "stop", "copy", "delete"]);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  const actions = await menuActions(userEvent.setup());
  for (const offered of ["Copy", "Delete", "Unpublish", "Export"]) expect(actions).toContain(offered);
  expect(screen.getByRole("tab", { name: "Edit" })).toBeVisible();
  await waitFor(() => expect(knowledgeReads(fake, agent.id)).toHaveLength(1));
});

test("without the field (an older API), the role decides as before", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  const actions = await menuActions(userEvent.setup());
  expect(actions).toContain("Copy");
  expect(actions).toContain("Delete");
});
