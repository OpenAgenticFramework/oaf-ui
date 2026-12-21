// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The draft is for people who may edit and test the agent** (oaf-api#159), over `FakeApi`: Copy
 * copies the draft, and the diagram's knowledge read is the draft's knowledge, so neither is offered
 * or asked for by someone who may only use the agent. The page relies on the service's answer for
 * the rest: a refused draft read still degrades quietly.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, menuActions } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const CALM = { pollMs: 5, ...AUTOSAVE };

/**
 * A person whose role lets them copy and delete agents but neither edit nor test them: the role list
 * the service answers, with those two actions taken out of every role's.
 */
function useOnly(fake: FakeApi): void {
  fake.on(
    "GET",
    "/v1/roles",
    async (req) => {
      const roles = (await (await fake.answerUnheld(req)).json()) as { role: string; actions: string[] }[];
      const kept = roles.map((r) => ({ ...r, actions: r.actions.filter((a) => a !== "agent.edit" && a !== "agent.test") }));
      return new Response(JSON.stringify(kept), { status: 200, headers: { "content-type": "application/json" } });
    },
    Infinity,
  );
}

const knowledgeReads = (fake: FakeApi, agentId: string) => fake.requestsTo(`/v1/agents/${agentId}/knowledge`, "GET");

test("someone who may only use the agent is not offered Copy, and the diagram does not read its knowledge", async () => {
  const fake = new FakeApi();
  useOnly(fake);
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  await screen.findByTestId("chat-memory");
  const user = userEvent.setup();
  const actions = await menuActions(user);
  expect(actions).toContain("Delete");
  expect(actions).not.toContain("Copy");
  expect(knowledgeReads(fake, agent.id)).toHaveLength(0);
});

test("someone who may edit and test the agent is offered Copy, and the diagram reads its knowledge", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  expect(await menuActions(userEvent.setup())).toContain("Copy");
  await waitFor(() => expect(knowledgeReads(fake, agent.id)).toHaveLength(1));
});

test("a refused knowledge read leaves the page as it was, with no error shown", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Triage bot" });
  fake.failNext("GET", `/v1/agents/${agent.id}/knowledge`, 403, "auth.forbidden");
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...CALM} />);
  await screen.findByRole("heading", { level: 1, name: "Triage bot" });
  await waitFor(() => expect(knowledgeReads(fake, agent.id)).toHaveLength(1));
  await screen.findByRole("region", { name: "Agent diagram" });
  expect(screen.queryByRole("alert")).toBeNull();
});

test("inside the builder, the Copy button on a published agent is for people who may edit and test", async () => {
  const drafter = new FakeApi();
  const shown = drafter.publishAgent({ name: "Triage bot" });
  const first = await renderSignedIn(drafter, () => <AgentProfile agentId={shown.id} liveFill={{ reloadKey: 0 }} {...CALM} />);
  expect(await screen.findByRole("button", { name: "Copy" })).toBeVisible();
  first.unmount();

  const user = new FakeApi();
  useOnly(user);
  const hidden = user.publishAgent({ name: "Triage bot" });
  await renderSignedIn(user, () => <AgentProfile agentId={hidden.id} liveFill={{ reloadKey: 0 }} {...CALM} />);
  expect(await screen.findByRole("button", { name: "Delete" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Copy" })).toBeNull();
});
