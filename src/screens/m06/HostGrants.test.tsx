// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * An agent's sites allowed from a run (oaf-ui#222, OpenAgenticFramework#55): each with where it came
 * from, the run linked and the person by name; removed by whoever may edit the agent, and by nobody
 * else; shown beside the listed sites on the agent's page.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import { AUTOSAVE, openSection } from "./agentPageTest";
import { HostGrants } from "./HostGrants";

function withGrants(role: FakeApi["me"]["role"] = "builder") {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "admin", language: "en" });
  const agent = fake.draftAgent("Website Articles to CSV");
  agent.allowed_hosts = ["example.com"];
  fake.plantHostGrant(agent.id, "mistral.ai", { fromRunId: "run_41", by: "usr_2", at: "2026-12-17T10:00:00.000Z" });
  fake.plantHostGrant(agent.id, "docs.mistral.ai", { fromRunId: "run_42", by: "usr_2", at: "2026-12-18T10:00:00.000Z" });
  return { fake, agent };
}

const rows = () => screen.queryAllByTestId("host-grant").map((row) => row.getAttribute("data-host"));

test("each grant says where it came from, by name, with its run linked", async () => {
  const { fake, agent } = withGrants();
  await renderSignedIn(fake, () => <HostGrants agentId={agent.id} />);

  await waitFor(() => expect(rows()).toEqual(["mistral.ai", "docs.mistral.ai"]));
  const first = screen.getAllByTestId("host-grant")[0];
  await waitFor(() => expect(first).toHaveTextContent("allowed from run run_41 by Bruno Díaz on Dec 17, 2026"));
  expect(within(first).getByRole("link", { name: "run_41" })).toHaveAttribute("href", "/runs/run_41");
  expect(screen.getByRole("list", { name: "Also allowed from a run" })).toBeVisible();
});

test("someone who may edit the agent removes a grant at once", async () => {
  const { fake, agent } = withGrants("builder");
  await renderSignedIn(fake, () => <HostGrants agentId={agent.id} />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Remove permission for mistral.ai" }));
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/host-grants/mistral.ai`, "DELETE")).toHaveLength(1));
  await waitFor(() => expect(rows()).toEqual(["docs.mistral.ai"]));
  expect(fake.hostGrants.map((g) => g.host)).toEqual(["docs.mistral.ai"]);
  expect(screen.getByRole("status")).toHaveTextContent("mistral.ai removed.");
});

test("someone who may not edit the agent sees the grants and no remove button", async () => {
  const { fake, agent } = withGrants("viewer");
  await renderSignedIn(fake, () => <HostGrants agentId={agent.id} />);

  await waitFor(() => expect(rows()).toEqual(["mistral.ai", "docs.mistral.ai"]));
  expect(screen.queryByRole("button", { name: /Remove permission/ })).toBeNull();
});

test("an agent with no grants shows nothing for them", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Page reader");
  await renderSignedIn(fake, () => <HostGrants agentId={agent.id} />);
  await waitFor(() => expect(fake.requestsTo(`/v1/agents/${agent.id}/host-grants`, "GET").length).toBeGreaterThan(0));
  expect(screen.queryByTestId("host-grants")).toBeNull();
});

test("the agent's page shows the grants beside its listed sites", async () => {
  const { fake, agent } = withGrants();
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} pollMs={5} {...AUTOSAVE} />);
  const user = userEvent.setup();
  await screen.findByRole("heading", { level: 1, name: "Website Articles to CSV" });
  await openSection(user, "AI & Tools");

  const section = await screen.findByRole("region", { name: "Where and how it runs" });
  expect(within(section).getAllByTestId("allowed-host").map((r) => r.textContent?.replace(/Remove.*/, "").trim())).toEqual(["example.com"]);
  await waitFor(() => expect(within(section).getAllByTestId("host-grant").map((r) => r.getAttribute("data-host"))).toEqual(["mistral.ai", "docs.mistral.ai"]));
});

test("the grant being removed is busy and the removal is said as a success, its check drawn", async () => {
  const { fake, agent } = withGrants("builder");
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  fake.on("DELETE", `/v1/agents/${agent.id}/host-grants/mistral.ai`, async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <HostGrants agentId={agent.id} />);
  const user = userEvent.setup();
  const remove = await screen.findByRole("button", { name: "Remove permission for mistral.ai" });
  await user.click(remove);
  expect(remove).toHaveAttribute("aria-busy", "true");
  expect(remove.querySelector("[data-spinner]")).not.toBeNull();
  expect(screen.getByRole("button", { name: "Remove permission for docs.mistral.ai" })).toBeDisabled();
  release();
  await waitFor(() => expect(rows()).toEqual(["docs.mistral.ai"]));
  const status = screen.getByTestId("host-grant-removed");
  expect(status).toHaveTextContent("mistral.ai removed.");
  expect(status).toHaveClass("text-success");
  expect(status.querySelector("svg")).toHaveClass("fb-draw");
});
