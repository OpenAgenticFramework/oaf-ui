// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Input fields with defaults (OpenAgenticFramework#601, the maintainer's 28 Nov scope): the field editor writes
 * the agent's `input_schema` with a per-field default, the Run form starts from the defaults, and a run
 * that arrives without a value gets the default filled in by the platform (`FakeApi` models M9's fill).
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
// Also compiles the profile's lazy sections while the file is collected, not inside the first test.
import { AUTOSAVE, allSaved, fillIn, openSection } from "./agentPageTest";

afterEach(() => window.history.pushState(null, "", "/"));

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5, ...AUTOSAVE };
const STARS = {
  type: "object",
  properties: { org: { type: "string", default: "SemClone" }, limit: { type: "integer", default: 10 } },
  required: ["org"],
  additionalProperties: false,
};

// Pastes rather than types and keeps the lock's own timers: each keystroke re-renders the whole
// profile, and a lock renewed every 40 ms adds a request and a render more. Together they took this
// test past the 5 s budget under a full suite's load; it is about the schema written, not about
// typing or the lock (both are tested on their own).
test("the Input section saves a field with a default as input_schema", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Star checker");
  const user = userEvent.setup({ delay: null });
  const fill = (field: HTMLElement, text: string) => fillIn(user, field, text);
  // Autosave at test speed; no Edit button since slice C3b: the first change takes the lock.
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...AUTOSAVE} />);
  await openSection(userEvent.setup(), "Configuration");
  const input = await screen.findByTestId("agent-input");
  expect(within(input).getByRole("radio", { name: /No input/ })).toBeChecked();
  await user.click(within(input).getByRole("radio", { name: /Input fields/ }));
  await fill(within(input).getByLabelText("Field name"), "org");
  await fill(within(input).getByLabelText("Default"), "SemClone");
  await user.click(within(input).getByRole("button", { name: "Add a field" }));
  const list = within(input).getByRole("list", { name: "Input fields" });
  await fill(within(list).getAllByLabelText("Field name")[1], "limit");
  await user.click(within(within(list).getAllByRole("listitem")[1]).getByRole("combobox", { name: "Type" }));
  await user.click(await screen.findByRole("option", { name: "Whole number" }));
  await fill(within(list).getAllByLabelText("Default")[1], "2.5");
  expect(within(input).getByText("Enter a whole number.")).toBeVisible();
  await waitFor(() => expect(screen.getByTestId("save-state")).toHaveAttribute("data-state", "invalid"));
  await fill(within(list).getAllByLabelText("Default")[1], "10");
  await user.click(within(list).getAllByRole("checkbox", { name: "Always there" })[1]);

  await allSaved();
  // Saved along the way as it became valid; what was written last is the whole schema.
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH").at(-1)!.body).toEqual({ input_schema: STARS }));
  expect(fake.agents.find((a) => a.id === agent.id)!.input_schema).toEqual(STARS);
});

test("an input schema with defaults reads back into fields, and the output editor offers no default", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Star checker");
  agent.input_schema = STARS;
  agent.output_schema = { type: "object", properties: { total: { type: "integer" } }, required: ["total"], additionalProperties: false };
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await openSection(userEvent.setup(), "Configuration");
  const input = await screen.findByTestId("agent-input");
  expect(within(input).getAllByLabelText("Default").map((e) => (e as HTMLInputElement).value)).toEqual(["SemClone", "10"]);
  expect(within(screen.getByTestId("agent-output")).queryByLabelText("Default")).toBeNull();
  // Nothing typed, nothing saved (reading the schema back into fields is no change).
  await new Promise((r) => setTimeout(r, 60));
  expect(fake.requestsTo(`/v1/agents/${agent.id}`, "PATCH")).toHaveLength(0);
  expect(screen.getByTestId("save-state")).not.toHaveAttribute("data-state", "pending");
});

test("the Run form starts from the defaults, and a run sent without a value is filled by the platform", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Star checker", inputSchema: STARS });
  const user = userEvent.setup({ delay: null });
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  // An agent with an input form keeps its Run button, named for the form (slice C3b).
  const run = await screen.findByRole("button", { name: "Run with the input form" });
  await waitFor(() => expect(run).toBeEnabled());
  await user.click(run);
  const dialog = await screen.findByRole("dialog", { name: "Run Star checker" });
  expect(within(dialog).getByLabelText("org (required)")).toHaveValue("SemClone");
  expect(within(dialog).getByLabelText("limit")).toHaveValue("10");
  await user.click(within(dialog).getByRole("button", { name: "Start the run" }));
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1));
  expect(fake.requestsTo("/v1/runs", "POST")[0].body).toMatchObject({ input: { org: "SemClone", limit: 10 } });
  // The form's dialog closes; the run is a turn in Chat with what was sent (decision 20).
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(await screen.findByTestId("form-run-turn")).toHaveTextContent(/org: SemClone\s*limit: 10/);

  // A schedule or webhook sends nothing: the run's input still shows the default.
  const response = await fake.fetch("http://api.test/v1/runs", {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": "sched-1", authorization: `Bearer ${fake.lastToken}` },
    body: JSON.stringify({ definition: { kind: "agent", id: agent.id, version: 1 }, test: false }),
  });
  const started = (await response.json()) as { id: string; input: Record<string, unknown> };
  expect(started.input).toEqual({ org: "SemClone", limit: 10 });
});
