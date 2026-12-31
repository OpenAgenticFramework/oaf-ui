// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The agent builder's route gate (oaf-ui#7): `/agents/build/<id>` asks for the actions the builder's
 * other start points ask for, `agent.edit` and `assistant.converse` (`mayBuildAgent`). A role without
 * them reads the refusal in words, with no conversation read and no write control; a permitted role
 * still gets the whole builder.
 */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { ShellRoutes } from "../../App";
import { renderSignedIn } from "../harness";
import { forgetUnstored } from "./assistant";

vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  forgetUnstored();
  window.history.pushState(null, "", "/");
});

async function post(fake: FakeApi, path: string, body: unknown) {
  const r = await fake.fetch(`${fake.baseUrl}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${fake.mintToken()}`, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  return (await r.json()) as { id: string; run_id: string };
}

/** A finished build, as its owner left it, and the route that opens it. */
async function builtAndQuiet() {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.enableAgentAssistant();
  const conversation = await post(fake, "/v1/assistant/conversations", { mode: "build_agent" });
  await post(fake, `/v1/assistant/conversations/${conversation.id}/messages`, { text: "Answer questions about our refund policy." });
  for (const action of fake.pendingActions) Object.assign(action, { status: "cancelled" });
  return { fake, conversation };
}

/** The role the person signs in with, granted only `actions`. */
function grant(fake: FakeApi, actions: string[]) {
  fake.on("GET", "/v1/roles", () => new Response(JSON.stringify([{ role: "owner", actions }]), { status: 200, headers: { "content-type": "application/json" } }), Infinity);
}

async function open(fake: FakeApi, conversationId: string) {
  const path = `/agents/build/${conversationId}`;
  window.history.pushState(null, "", path);
  await renderSignedIn(fake, () => <ShellRoutes path={path} />);
}

const refusal = "Your role can't build agents with the assistant.";

test("a role that reads the assistant but may not converse is refused in words, with nothing to write with", async () => {
  const { fake, conversation } = await builtAndQuiet();
  grant(fake, ["provider.read", "assistant.read", "agent.read", "agent.edit"]);
  await open(fake, conversation.id);
  expect(await screen.findByTestId("builder-not-allowed", {}, { timeout: 5_000 })).toHaveTextContent(refusal);
  expect(screen.getByRole("heading", { level: 1, name: "The agent builder" })).toBeVisible();
  expect(screen.getByRole("link", { name: /agents/i })).toHaveAttribute("href", "/agents");
  // No canvas, no Publish, no menu, no box; and the conversation is never read.
  expect(screen.queryByTestId("builder-canvas")).toBeNull();
  expect(screen.queryByTestId("builder-publish")).toBeNull();
  expect(screen.queryByRole("button", { name: "More actions" })).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(fake.requestsTo(`/v1/assistant/conversations/${conversation.id}`, "GET")).toHaveLength(0);
});

test("a role that may converse but not edit agents is refused too: the gate is the same one /agents/build asked", async () => {
  const { fake, conversation } = await builtAndQuiet();
  grant(fake, ["provider.read", "assistant.read", "assistant.converse", "agent.read"]);
  await open(fake, conversation.id);
  expect(await screen.findByTestId("builder-not-allowed", {}, { timeout: 5_000 })).toHaveTextContent(refusal);
  expect(screen.queryByTestId("builder-canvas")).toBeNull();
  expect(fake.requestsTo(`/v1/assistant/conversations/${conversation.id}`, "GET")).toHaveLength(0);
});

test("a permitted role still gets the whole builder: Publish, the box and the menu", async () => {
  const { fake, conversation } = await builtAndQuiet();
  grant(fake, ["provider.read", "assistant.read", "assistant.converse", "agent.read", "agent.edit", "agent.delete"]);
  await open(fake, conversation.id);
  expect(await screen.findByTestId("builder-publish", {}, { timeout: 8_000 })).toBeEnabled();
  expect(screen.getByTestId("builder-canvas")).toBeVisible();
  expect(screen.getByRole("button", { name: "More actions" })).toBeVisible();
  expect(screen.queryByTestId("builder-not-allowed")).toBeNull();
  await waitFor(() => expect(fake.requestsTo(`/v1/assistant/conversations/${conversation.id}`, "GET").length).toBeGreaterThan(0));
});
