// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The agent picker (workflow-2): states, the list, drafts never chosen, keys, and both languages. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../../i18n";
import { AgentPicker, type AgentChoice } from "./AgentPicker";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

const AGENTS: AgentChoice[] = [
  { id: "agt_web", name: "Web researcher", published: true, version: 3 },
  { id: "agt_weekly", name: "Weekly report", published: false, version: null },
  { id: "agt_lead", name: "Lead triage", published: true, version: 1 },
  { id: "agt_support", name: "Support replies", published: true, version: 2 },
];

function Harness({ start, agents = AGENTS, picked = [], pageSize, disabled }: { start?: string; agents?: AgentChoice[]; picked?: string[]; pageSize?: number; disabled?: boolean }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <AgentPicker
        label="Agent"
        value={value}
        agents={agents}
        pageSize={pageSize}
        disabled={disabled}
        onChange={(id) => {
          picked.push(id);
          setValue(id);
        }}
      />
      <button type="button">Outside</button>
    </>
  );
}

const button = () => screen.getByRole("button", { name: /^Agent / });

test("the chosen agent shows its name and its published version, named with the label", () => {
  render(<Harness start="agt_lead" />);
  expect(button()).toHaveAccessibleName("Agent Lead triage Published v1");
  expect(button()).toHaveTextContent("Published v1");
  expect(screen.getByText("Required. Published agents only.")).toBeVisible();
  expect(button()).toHaveAttribute("aria-haspopup", "listbox");
  expect(button()).toHaveAttribute("aria-expanded", "false");
});

test("with none chosen it asks for one, as an error the button points at", () => {
  render(<Harness />);
  expect(button()).toHaveTextContent("Choose an agent");
  expect(button()).toHaveAttribute("aria-invalid", "true");
  expect(button()).toHaveAccessibleDescription("Required. Choose an agent so the step can run.");
});

test("a saved id the list does not hold is kept and shown with the id and what to do", () => {
  render(<Harness start="agt_7662f0c1" />);
  expect(button()).toHaveTextContent("Agent not found");
  expect(button()).toHaveTextContent("agt_7662f0c1");
  expect(button()).toHaveAccessibleName("Agent Agent not found agt_7662f0c1");
  expect(button()).toHaveAccessibleDescription("That agent was deleted or you cannot see it. Choose another; the rest of the step stays as it is.");
});

test("open, the list shows published agents by name, then drafts greyed and not choosable, and the count", async () => {
  const user = userEvent.setup();
  const picked: string[] = [];
  render(<Harness start="agt_lead" picked={picked} />);
  await user.click(button());
  expect(button()).toHaveAttribute("aria-expanded", "true");
  const search = screen.getByRole("combobox", { name: "Find an agent" });
  expect(search).toHaveFocus();
  const list = screen.getByRole("listbox", { name: "Agent" });
  const published = within(within(list).getByRole("group", { name: "Published" })).getAllByRole("option");
  expect(published.map((o) => o.textContent)).toEqual(["Lead triage Published v1", "Support replies Published v2", "Web researcher Published v3"]);
  expect(published[0]).toHaveAttribute("aria-selected", "true");
  const draft = within(within(list).getByRole("group", { name: "Drafts: publish them to use them here" })).getByRole("option");
  expect(draft).toHaveAttribute("aria-disabled", "true");
  expect(draft).toHaveTextContent("Weekly report Draft");
  await user.click(draft);
  expect(picked).toEqual([]);
  expect(screen.getByText("4 of 4 agents")).toBeVisible();
});

test("keys: the chosen one is active first, arrows move over published agents only, Enter picks and focus returns", async () => {
  const user = userEvent.setup();
  const picked: string[] = [];
  render(<Harness start="agt_support" picked={picked} />);
  await user.click(button());
  const search = screen.getByRole("combobox");
  const active = () => document.getElementById(search.getAttribute("aria-activedescendant")!)!;
  expect(active()).toHaveTextContent("Support replies");
  await user.keyboard("{ArrowDown}");
  expect(active()).toHaveTextContent("Web researcher");
  // The draft below is skipped: the last choosable one stays active.
  await user.keyboard("{ArrowDown}");
  expect(active()).toHaveTextContent("Web researcher");
  await user.keyboard("{Home}");
  expect(active()).toHaveTextContent("Lead triage");
  await user.keyboard("{End}{Enter}");
  expect(picked).toEqual(["agt_web"]);
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(button()).toHaveFocus();
  expect(button()).toHaveAccessibleName("Agent Web researcher Published v3");
});

test("Escape closes and gives focus back; a click outside closes", async () => {
  const user = userEvent.setup();
  render(<Harness start="agt_lead" />);
  await user.click(button());
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(button()).toHaveFocus();
  await user.keyboard("{ArrowDown}");
  expect(screen.getByRole("listbox")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Outside" }));
  expect(screen.queryByRole("listbox")).toBeNull();
});

test("search narrows by name and says when nothing matches", async () => {
  const user = userEvent.setup();
  render(<Harness start="agt_lead" />);
  await user.click(button());
  await user.keyboard("rep");
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Support replies Published v2", "Weekly report Draft"]);
  expect(screen.getByText("2 of 2 agents")).toBeVisible();
  await user.keyboard("zzz");
  expect(screen.queryAllByRole("option")).toHaveLength(0);
  expect(screen.getByText("No agent matches “repzzz”.")).toBeVisible();
});

test("Show more shows the next rows", async () => {
  const user = userEvent.setup();
  render(<Harness start="agt_lead" pageSize={2} />);
  await user.click(button());
  expect(screen.getAllByRole("option")).toHaveLength(2);
  expect(screen.getByText("2 of 4 agents")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Show more" }));
  expect(screen.getByText("4 of 4 agents")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
});

test("from Show more, Escape still closes; Show more by keys puts focus back in the search field (review 314 P1-1)", async () => {
  const user = userEvent.setup();
  render(<Harness start="agt_lead" pageSize={2} />);
  await user.click(button());
  await user.tab();
  expect(screen.getByRole("button", { name: "Show more" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(button()).toHaveFocus();
  await user.keyboard("{ArrowDown}");
  await user.tab();
  // The last page: the button goes, focus never drops to the page.
  await user.keyboard("{Enter}");
  expect(screen.getByText("4 of 4 agents")).toBeVisible();
  expect(screen.getByRole("combobox", { name: "Find an agent" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(button()).toHaveFocus();
});

test("a press inside the list that is not on a row (the count, the search icon) keeps it open (review 314 P2-3)", async () => {
  const user = userEvent.setup();
  render(<Harness start="agt_lead" />);
  await user.click(button());
  await user.click(screen.getByText("4 of 4 agents"));
  expect(screen.getByRole("listbox")).toBeVisible();
  await user.click(screen.getByTestId("agent-picker-list").querySelector(".oaf-agent-picker__search svg")!);
  expect(screen.getByRole("listbox")).toBeVisible();
  expect(screen.getByRole("combobox", { name: "Find an agent" })).toHaveFocus();
});

test("no agents at all says where to make one", async () => {
  const user = userEvent.setup();
  render(<Harness agents={[]} />);
  await user.click(button());
  expect(screen.getByText("No agents yet. Make one in Agents and publish it.")).toBeVisible();
});

test("read-only, the button shows the agent and does not open", () => {
  render(<Harness start="agt_lead" disabled />);
  expect(button()).toBeDisabled();
  expect(button()).toHaveTextContent("Lead triage");
});

test("Spanish", async () => {
  await i18n.changeLanguage("es");
  const user = userEvent.setup();
  render(<Harness />);
  expect(screen.getByRole("button", { name: /^Agent / })).toHaveTextContent("Elige un agente");
  expect(screen.getByText("Obligatorio. Elige un agente para que el paso pueda ejecutarse.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: /^Agent / }));
  expect(screen.getByRole("combobox", { name: "Buscar un agente" })).toBeVisible();
  expect(screen.getByRole("group", { name: "Publicados" })).toHaveTextContent("Publicado v1");
  expect(screen.getByRole("group", { name: "Borradores: publícalos para usarlos aquí" })).toHaveTextContent("Borrador");
  expect(screen.getByText("4 de 4 agentes")).toBeVisible();
});
