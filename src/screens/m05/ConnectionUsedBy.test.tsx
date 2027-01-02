// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What uses a connection (oaf-ui#138): the page names the agents and workflows that use it, with
 * links, and counts the ones the person cannot see; Remove asks with that impact, read as it opens.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { connectionPage, renderConnections } from "./connectionsTesting";

function usedWeatherKey(fake: FakeApi) {
  const weather = fake.connections.plant({ name: "Weather API", kind: "http_api_key", status: "ok" });
  const forecaster = fake.publishAgent({ name: "Forecaster" });
  const payroll = fake.publishAgent({ name: "Payroll" });
  fake.agents.find((a) => a.id === forecaster.id)!.connections = [weather.id];
  fake.agents.find((a) => a.id === payroll.id)!.connections = [weather.id];
  fake.targetAccess.set(`agent:${payroll.id}`, "hidden");
  const flow = fake.workflows.draft("Morning report", {
    nodes: [{ id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { connection_id: weather.id }, position: { x: 0, y: 0 }, mode: "per_item" }],
    edges: [],
  });
  return { weather, forecaster, flow };
}

test("the page names what uses the connection, each a link, and counts what the person cannot see", async () => {
  const fake = new FakeApi();
  const { weather, forecaster, flow } = usedWeatherKey(fake);
  await renderConnections(fake, `/connections/services/${weather.id}`);
  const page = await connectionPage("Weather API");
  const block = within(page.getByRole("region", { name: "What uses it" }));
  expect(block.getByRole("link", { name: "Forecaster" })).toHaveAttribute("href", `/agents/${forecaster.id}`);
  expect(block.getByRole("link", { name: "Morning report" })).toHaveAttribute("href", `/workflows/${flow.id}`);
  expect(block.getByRole("list", { name: "Agents" })).toBeVisible();
  expect(block.getByRole("list", { name: "Workflows" })).toBeVisible();
  expect(block.getByText("+1 you cannot see")).toBeVisible();
  expect(block.queryByText("Payroll")).toBeNull();
});

test("a connection nothing uses says so, and Remove says nothing stops", async () => {
  const fake = new FakeApi();
  const { id } = fake.connections.plant({ name: "Spare key", kind: "serpapi", status: "ok" });
  await renderConnections(fake, `/connections/services/${id}`);
  const page = await connectionPage("Spare key");
  expect(within(page.getByRole("region", { name: "What uses it" })).getByText("No agent or workflow uses it yet.")).toBeVisible();
  const user = userEvent.setup();
  await user.click(page.getByRole("button", { name: "Remove this connection" }));
  const confirm = await screen.findByRole("dialog", { name: "Remove Spare key?" });
  expect(await within(confirm).findByText("No agent or workflow uses it.")).toBeVisible();
  // It opens on itself, never on Cancel (oaf-ui#437, HIG `alerts.md`), and its confirm is the normal primary.
  await waitFor(() => expect(confirm).toHaveFocus());
  expect(within(confirm).getByRole("button", { name: "Cancel" })).not.toHaveFocus();
  expect(within(confirm).getByRole("button", { name: "Remove it" })).toHaveClass("bg-accent");
});

test("Remove asks with the impact as it is now, read as the confirm opens", async () => {
  const fake = new FakeApi();
  const { weather } = usedWeatherKey(fake);
  await renderConnections(fake, `/connections/services/${weather.id}`);
  const page = await connectionPage("Weather API");
  // Somebody adds the key to another workflow after the page was read.
  fake.workflows.draft("Evening report", {
    nodes: [{ id: "fetch", kind: { slug: "tool.call", version: 1 }, settings: { connection_id: weather.id }, position: { x: 0, y: 0 }, mode: "per_item" }],
    edges: [],
  });
  const user = userEvent.setup();
  await user.click(page.getByRole("button", { name: "Remove this connection" }));
  const confirm = await screen.findByRole("dialog", { name: "Remove Weather API?" });
  const impact = within(await within(confirm).findByTestId("connection-remove-impact"));
  expect(impact.getByText("These 4 use it, and stop working until they get another connection:")).toBeVisible();
  const named = impact.getAllByRole("listitem").map((li) => li.textContent);
  expect(named).toEqual(["Forecaster · agent", "Morning report · workflow", "Evening report · workflow"]);
  expect(impact.getByText("+1 you cannot see")).toBeVisible();
  // The confirm leads nowhere else: names, no links.
  expect(impact.queryAllByRole("link")).toEqual([]);
  expect(fake.requests.filter((r) => r.method === "DELETE")).toEqual([]);
});

test("a read of what uses it that fails is said as such, never as unused", async () => {
  const fake = new FakeApi();
  const { weather } = usedWeatherKey(fake);
  await renderConnections(fake, `/connections/services/${weather.id}`);
  const page = await connectionPage("Weather API");
  fake.failNext("GET", `/v1/connections/${weather.id}`, 503, "platform.unavailable");
  const user = userEvent.setup();
  await user.click(page.getByRole("button", { name: "Remove this connection" }));
  const confirm = await screen.findByRole("dialog", { name: "Remove Weather API?" });
  expect(await within(confirm).findByText("What uses it could not be read just now.")).toBeVisible();
  expect(within(confirm).queryByText("No agent or workflow uses it.")).toBeNull();
  // The page itself stays.
  expect(screen.getByRole("heading", { level: 1, name: "Weather API", hidden: true })).toBeInTheDocument();
});

test("the words are in Spanish for a person who reads Spanish", async () => {
  const fake = new FakeApi();
  fake.me.language = "es";
  const { weather } = usedWeatherKey(fake);
  await i18n.changeLanguage("es");
  try {
    await renderConnections(fake, `/connections/services/${weather.id}`);
    const page = await connectionPage("Weather API");
    const block = within(page.getByRole("region", { name: "Qué la usa" }));
    expect(block.getByRole("list", { name: "Flujos de trabajo" })).toBeVisible();
    expect(block.getByText("+1 que no puedes ver")).toBeVisible();
  } finally {
    await i18n.changeLanguage("en");
  }
});
