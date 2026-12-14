// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import TryAgent from "./TryAgent";
import "./agentPageTest";

/** Picks `label` from a Radix select, which is a listbox of options rather than a `<select>`. */
async function choose(user: ReturnType<typeof userEvent.setup>, name: string, option: string | RegExp) {
  await user.click(screen.getByRole("combobox", { name }));
  await user.click(await screen.findByRole("option", { name: option }));
}

function withProvider(): FakeApi {
  const fake = new FakeApi();
  fake.addProvider({ kind: "anthropic", name: "Anthropic prod", status: "ok", last_tested_at: new Date().toISOString() });
  return fake;
}

test("test_try_an_agent_publishes_a_draft_and_starts_a_run", async () => {
  const fake = withProvider();
  await renderSignedIn(fake, () => <TryAgent />);
  const user = userEvent.setup();
  expect(await screen.findByRole("heading", { name: "Try an agent" })).toBeVisible();

  await choose(user, "Provider", "Anthropic prod");
  await choose(user, "Model", "model-2");
  await user.click(screen.getByRole("button", { name: "Create and publish" }));

  // Created, the model written to the draft, then published — in that order.
  await waitFor(() => expect(fake.agents).toHaveLength(1));
  const agent = fake.agents[0];
  expect(agent.state).toBe("published");
  expect(agent.current_version).toBe(1);
  expect(agent.model).toEqual({ provider_id: fake.providers[0].id, model_name: "model-2" });
  // Conversation memory is switched on, so the agent's own page can hold a follow-up (S37).
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")[0].body).toMatchObject({ memory: { conversation: true } });
  expect(agent.memory).toEqual({ conversation: true, notes: false, notes_scope: "agent" });
  const writes = fake.requests.filter((r) => r.path.startsWith("/v1/agents")).map((r) => `${r.method} ${r.path}`);
  expect(writes).toEqual(["POST /v1/agents", `PATCH /v1/agents/${agent.id}`, `POST /v1/agents/${agent.id}/publish`]);

  // Both draft writes named the revision they were made against, and the fake refuses any other
  // (412 `agent.stale_draft`), so reaching `published` at all is most of this claim. The rest is
  // that the revision was **re-read between the two writes**: publish carried the one the patch
  // answered with, which is not the one the create answered with. Publish itself moves the revision
  // on (as the service's does), so the one it carried is the one before the current.
  const sent = (path: string) => fake.requestsTo(path).at(-1)!.headers.get("if-match");
  expect(sent(`/v1/agents/${agent.id}/publish`)).toBe(fake.revisionTag(agent.revision - 1));
  expect(sent(`/v1/agents/${agent.id}`)).not.toBe(sent(`/v1/agents/${agent.id}/publish`));

  // Then the question starts a run of exactly that version, with an idempotency key.
  await user.type(await screen.findByLabelText("Your question"), "What is the capital of Peru?");
  await user.click(screen.getByRole("button", { name: "Ask" }));

  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  const started = fake.requestsTo("/v1/runs", "POST")[0];
  expect(started.headers.get("idempotency-key")).toMatch(/\S/);
  expect(started.body).toMatchObject({ definition: { kind: "agent", id: agent.id, version: 1 }, input: { message: "What is the capital of Peru?" } });
  // A run with no parent leaves `awaited` out: the orchestrator refuses it without `parent_run_id`.
  expect(started.body).not.toHaveProperty("awaited");

  // And the person is taken to the run.
  const runId = [...fake.runs.keys()][0];
  await waitFor(() => expect(window.location.pathname).toBe(`/runs/${runId}`));
});

test("one question starts one run however many times the button is pressed", async () => {
  const fake = withProvider();
  await renderSignedIn(fake, () => <TryAgent />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Try an agent" });
  await choose(user, "Provider", "Anthropic prod");
  await choose(user, "Model", "model-1");
  await user.click(screen.getByRole("button", { name: "Create and publish" }));
  await user.type(await screen.findByLabelText("Your question"), "Twice?");

  const ask = screen.getByRole("button", { name: "Ask" });
  await user.click(ask);
  await user.click(ask);

  await waitFor(() => expect(fake.runs.size).toBe(1));
  // Whether the second press reached the service or not, it started nothing: either the button was
  // already busy, or the key it carried was the one the first press used.
  const keys = new Set(fake.requestsTo("/v1/runs", "POST").map((r) => r.headers.get("idempotency-key")));
  expect(keys.size).toBe(1);
});

test("with no provider configured it says so and offers the screen that adds one", async () => {
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <TryAgent />);

  expect(await screen.findByText("No AI providers yet")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Create and publish" })).toBeNull();
  await userEvent.setup().click(screen.getByRole("button", { name: "Add a provider" }));
  expect(window.location.pathname).toBe("/connections");
});

test("a provider whose key was refused offers no model, and says why", async () => {
  const fake = new FakeApi();
  fake.rejectedKeys.add("refused");
  fake.addProvider({ kind: "openai", name: "OpenAI spare", status: "failing" }, "refused");
  await renderSignedIn(fake, () => <TryAgent />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Try an agent" });

  await choose(user, "Provider", "OpenAI spare");
  expect(await screen.findByText("This provider reported no models. Test its key on the connections screen.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Create and publish" })).toBeDisabled();
});

test("a refusal is shown by its message key, and the question box stays shut", async () => {
  const fake = withProvider();
  fake.failNext("POST", "/v1/agents", 404, "agent.specialisation_not_found");
  await renderSignedIn(fake, () => <TryAgent />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Try an agent" });

  await choose(user, "Provider", "Anthropic prod");
  await choose(user, "Model", "model-1");
  await user.click(screen.getByRole("button", { name: "Create and publish" }));

  const alert = await screen.findByRole("alert");
  expect(within(alert).getByText("That specialisation is not one this server offers.")).toBeVisible();
  expect(screen.queryByLabelText("Your question")).toBeNull();
});

test("a publish that is refused leaves the draft unpublished and says so", async () => {
  const fake = withProvider();
  await renderSignedIn(fake, () => <TryAgent />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Try an agent" });
  await choose(user, "Provider", "Anthropic prod");
  await choose(user, "Model", "model-1");
  fake.on("POST", "/v1/agents/agt_1/publish", () =>
    new Response(JSON.stringify({ error: { code: "agent.tests_failed", message: "", message_key: "errors.agent.tests_failed", details: {}, request_id: "req_1" } }), {
      status: 409,
      headers: { "content-type": "application/json" },
    }),
  );
  await user.click(screen.getByRole("button", { name: "Create and publish" }));

  expect(await screen.findByText("The agent's tests did not pass, so it was not published.")).toBeVisible();
  expect(fake.agents[0].state).toBe("draft");
  expect(screen.queryByLabelText("Your question")).toBeNull();
});

test("a refused model catalogue is shown, not left as an empty list", async () => {
  const fake = withProvider();
  fake.failNext("GET", `/v1/providers/${fake.providers[0].id}/models`, 404, "provider.not_found");
  await renderSignedIn(fake, () => <TryAgent />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Try an agent" });

  await choose(user, "Provider", "Anthropic prod");

  const alert = await screen.findByRole("alert");
  expect(within(alert).getByText("The provider was not found.")).toBeVisible();
  // And nothing can be published against a model that was never offered.
  expect(screen.getByRole("button", { name: "Create and publish" })).toBeDisabled();
});

test("test_a_draft_write_against_a_stale_revision_is_refused_and_nothing_is_published", async () => {
  const fake = withProvider();
  // Somebody else saves the draft between the create and the patch. The revision the screen holds is
  // then stale, and the write must be refused rather than applied — which is also what makes the
  // revision assertions in the test above load-bearing: with the fake's guard removed, that test
  // would still pass and this one would not.
  const inner = fake.fetch;
  Object.defineProperty(fake, "fetch", {
    configurable: true,
    value: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = input instanceof Request ? input : new Request(input, init);
      const response = await inner(input, init);
      if (request.method === "POST" && new URL(request.url).pathname === "/v1/agents") {
        fake.agentRevisions.set(fake.agents[0].id, '"somebody-else"');
      }
      return response;
    },
  });
  await renderSignedIn(fake, () => <TryAgent />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Try an agent" });

  await choose(user, "Provider", "Anthropic prod");
  await choose(user, "Model", "model-1");
  await user.click(screen.getByRole("button", { name: "Create and publish" }));

  expect(await screen.findByText("Somebody changed this agent while you were working. Reload and try again.")).toBeVisible();
  expect(fake.agents[0].state).toBe("draft");
  expect(fake.requestsTo(`/v1/agents/${fake.agents[0].id}/publish`)).toHaveLength(0);
  expect(screen.queryByLabelText("Your question")).toBeNull();
});

test("test_an_answer_with_no_revision_in_it_is_reported_rather_than_guessed", async () => {
  const fake = withProvider();
  // A 200 with no ETag leaves the client with no revision for the next write. Reusing the previous
  // one is the single value guaranteed to be wrong, and it would have been reported to the person as
  // "somebody changed this agent" — a confident lie about what happened.
  fake.on("PATCH", "/v1/agents/agt_1", () => new Response(JSON.stringify(fake.agents[0]), { status: 200, headers: { "content-type": "application/json" } }));
  await renderSignedIn(fake, () => <TryAgent />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Try an agent" });

  await choose(user, "Provider", "Anthropic prod");
  await choose(user, "Model", "model-1");
  await user.click(screen.getByRole("button", { name: "Create and publish" }));

  // There is no request id to quote, and the screen says so rather than showing "{request_id}".
  expect(await screen.findByText(/^Something went wrong, and there is no reference for it/)).toBeVisible();
  expect(fake.requestsTo("/v1/agents/agt_1/publish")).toHaveLength(0);
  expect(fake.agents[0].state).toBe("draft");
});

test("test_every_page_of_a_provider_s_models_is_offered", async () => {
  const fake = withProvider();
  const providerId = fake.providers[0].id;
  // A provider with more than one page of models: everything past the first page was unselectable,
  // and some providers publish hundreds.
  fake.on(
    "GET",
    `/v1/providers/${providerId}/models`,
    (req) => {
      const cursor = req.query.get("cursor");
      const page = cursor === null ? { items: [{ model_name: "first-page-model", provider_id: providerId }], next_cursor: "m2" } : { items: [{ model_name: "second-page-model", provider_id: providerId }], next_cursor: null };
      return new Response(JSON.stringify(page), { status: 200, headers: { "content-type": "application/json" } });
    },
    Infinity,
  );
  await renderSignedIn(fake, () => <TryAgent />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { name: "Try an agent" });

  await choose(user, "Provider", "Anthropic prod");
  await choose(user, "Model", "second-page-model");
  await user.click(screen.getByRole("button", { name: "Create and publish" }));

  await waitFor(() => expect(fake.agents[0].state).toBe("published"));
  expect(fake.agents[0].model).toEqual({ provider_id: providerId, model_name: "second-page-model" });
});
