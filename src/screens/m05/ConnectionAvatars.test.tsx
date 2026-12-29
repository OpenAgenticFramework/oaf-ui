// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A connection's agents start with their own avatar (TOKENS.md "Agent avatars"): in "What uses it" and in
 * "Who may use this", with the uploaded picture when the agent has one, and never the generic agent glyph.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { robotFeatures } from "../../ds/avatar";
import { renderSignedIn } from "../harness";
import ConnectionPage from "./ConnectionPage";
import { connectionPage, renderConnections } from "./connectionsTesting";

const realCreate = URL.createObjectURL;
beforeEach(() => {
  URL.createObjectURL = (() => "blob:picture") as typeof URL.createObjectURL;
});
afterEach(() => {
  URL.createObjectURL = realCreate;
});

const hue = (id: string) => String(robotFeatures(id).hue);

test("What uses it names each agent after its avatar, with its picture, and no generic agent glyph", async () => {
  const fake = new FakeApi();
  const weather = fake.connections.plant({ name: "Weather API", kind: "http_api_key", status: "ok" });
  const forecaster = fake.publishAgent({ name: "Forecaster" });
  const pictured = fake.publishAgent({ name: "Pictured" });
  fake.plantAgentPicture(pictured.id);
  for (const id of [forecaster.id, pictured.id]) fake.agents.find((a) => a.id === id)!.connections = [weather.id];
  await renderConnections(fake, `/connections/services/${weather.id}`);
  const page = await connectionPage("Weather API");
  const agents = within(page.getByRole("region", { name: "What uses it" }).querySelector("[data-testid=connection-used-by]") as HTMLElement).getByRole("list", { name: "Agents" });
  const rows = within(agents).getAllByRole("listitem");
  expect(rows).toHaveLength(2);
  for (const [row, agent] of [
    [rows.find((r) => r.textContent === "Forecaster")!, forecaster],
    [rows.find((r) => r.textContent === "Pictured")!, pictured],
  ] as const) {
    await waitFor(() => expect(within(row).getByTestId("agent-avatar")).toHaveAttribute("data-hue", hue(agent.avatar_seed)));
    expect(within(row).getByRole("link")).toHaveAccessibleName(agent.name);
  }
  expect(await within(rows.find((r) => r.textContent === "Pictured")!).findByTestId("agent-avatar-picture", undefined, { timeout: 8_000 })).toHaveAttribute("alt", "");
  expect(agents.parentElement!.querySelector("svg.lucide-bot")).toBeNull();
}, 20_000);

test("Who may use this names an assigned agent after its avatar, and the Add choice shows each agent's", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Forecaster" });
  const other = fake.publishAgent({ name: "Planner" });
  const weather = fake.connections.plant({ name: "Weather API", kind: "http_api_key", status: "ok", assignment_required: true });
  fake.connections.plantAssignment(weather.id, { target_kind: "agent", target_id: agent.id });
  await renderSignedIn(fake, () => <ConnectionPage connectionId={weather.id} />);
  const block = within(await screen.findByRole("region", { name: "Who may use this" }));
  const list = await block.findByRole("list", { name: "Agents and workflows that may use it" });
  const row = within(list).getAllByRole("listitem")[0];
  expect(row).toHaveTextContent(/^Agent · Forecaster/);
  expect(within(row).getByTestId("agent-avatar")).toHaveAttribute("data-hue", hue(agent.id));

  await userEvent.setup().click(block.getByRole("combobox", { name: "Agent or workflow" }));
  const option = await screen.findByRole("option", { name: "Agent: Planner" });
  expect(within(option).getByTestId("agent-avatar")).toHaveAttribute("data-hue", hue(other.id));
  expect(option.querySelector("svg.lucide-bot")).toBeNull();
}, 20_000);
