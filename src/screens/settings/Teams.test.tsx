// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { FakeApi, type FakeMe, type FakeMember } from "../../api/fake";
import { i18n } from "../../i18n";
import { usePath } from "../../shell/router";
import { renderSignedIn } from "../harness";
import Settings from "./Settings";

const NINA: FakeMember = { user_id: "usr_nina", membership_id: "mem_nina", name: "Nina Ortiz", email: "nina@example.test", role: "builder", language: "en" };
const OLGA: FakeMember = { user_id: "usr_olga", membership_id: "mem_olga", name: "Olga Ruiz", email: "olga@example.test", role: "viewer", language: "en" };

function fakeAs(role: FakeMe["role"], language: "en" | "es" = "en"): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role, language };
  fake.members.push({ ...NINA }, { ...OLGA });
  return fake;
}

/** The settings page at the address the browser is on, so a link or a step that moves on is followed. */
function SettingsHere() {
  return <Settings path={usePath()} />;
}

async function openAt(fake: FakeApi, path: string) {
  window.history.replaceState(null, "", path);
  return renderSignedIn(fake, () => <SettingsHere />);
}

afterEach(() => window.history.replaceState(null, "", "/"));

/** The section's live region says `sentence` (it is mounted empty and filled a moment later). */
async function said(testId: string, sentence: string) {
  await waitFor(() => expect(screen.getByTestId(testId)).toHaveTextContent(sentence));
}

test("Teams is a section for admins and owners, after Notifications; for anybody else it is left out and its address opens General", async () => {
  const admin = await openAt(fakeAs("admin"), "/settings/teams");
  const sections = await screen.findByRole("navigation", { name: "Settings sections" });
  const names = within(sections).getAllByRole("link").map((l) => l.textContent);
  expect(names.indexOf("Teams")).toBe(names.indexOf("Notifications") + 1);
  expect(names.indexOf("API keys")).toBe(names.indexOf("Teams") + 1);
  expect(within(sections).getByRole("link", { name: "Teams" })).toHaveAttribute("aria-current", "page");
  admin.unmount();

  for (const role of ["builder", "operator", "viewer"] as const) {
    const fake = fakeAs(role);
    const view = await openAt(fake, "/settings/teams/team_1");
    expect(await screen.findByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Teams" })).toBeNull();
    expect(fake.requestsTo("/v1/teams")).toEqual([]);
    view.unmount();
  }
});

test("a team is made with a name; a taken name is said under the field; the new team's page opens, ready to add somebody", async () => {
  const fake = fakeAs("admin");
  fake.teams.plant("Support");
  const user = userEvent.setup();
  await openAt(fake, "/settings/teams");

  await user.click(await screen.findByRole("button", { name: "New team" }));
  // Create team without a name says what is missing and sends nothing.
  await user.click(screen.getByRole("button", { name: "Create team" }));
  expect(await screen.findByText("Give the team a name.")).toBeVisible();
  expect(fake.requestsTo("/v1/teams", "POST")).toEqual([]);

  await user.type(screen.getByLabelText("Name"), "Support");
  await user.click(screen.getByRole("button", { name: "Create team" }));
  const taken = await screen.findByText("A team with this name already exists.");
  expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByLabelText("Name").getAttribute("aria-describedby")).toContain(taken.closest("p")!.id);

  await user.clear(screen.getByLabelText("Name"));
  await user.type(screen.getByLabelText("Name"), "  Sales ");
  expect(screen.queryByText("A team with this name already exists.")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Create team" }));

  expect(await screen.findByRole("heading", { level: 2, name: "Sales" })).toBeVisible();
  const made = fake.access.teams.find((t) => t.name === "Sales")!;
  expect(window.location.pathname).toBe(`/settings/teams/${made.team_id}`);
  await said("team-said", "You created the team “Sales”.");
  expect(screen.getByRole("heading", { name: "Nobody in “Sales” yet" })).toBeVisible();
  // The next thing to do is to add somebody: the choice has the focus.
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Add a person" })).toHaveFocus());
  expect(screen.getByRole("link", { name: "Teams" })).toHaveAttribute("aria-current", "page");
});

test("the list says how many people each team has and who, and a row opens its team", async () => {
  const fake = fakeAs("owner");
  fake.teams.plant("Support", ["mem_1", "mem_nina", "mem_olga"]);
  fake.teams.plant("Finance", ["mem_olga"]);
  fake.teams.plant("Testing");
  const user = userEvent.setup();
  await openAt(fake, "/settings/teams");

  const table = await screen.findByRole("table", { name: "Teams in this workspace" });
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows.map((r) => within(r).getByRole("link").textContent)).toEqual(["Finance", "Support", "Testing"]);
  await waitFor(() => expect(rows[1]).toHaveTextContent("3 people"));
  expect(rows[1]).toHaveTextContent(/Ana.*, Nina Ortiz and 1 more/);
  expect(rows[0]).toHaveTextContent("1 person");
  expect(rows[0]).toHaveTextContent("Olga Ruiz");
  expect(rows[2]).toHaveTextContent("Nobody yet");

  await user.click(within(rows[0]).getByRole("link", { name: "Finance" }));
  expect(await screen.findByRole("heading", { level: 2, name: "Finance" })).toBeVisible();
  expect(screen.getByRole("link", { name: "All teams" })).toHaveAttribute("href", "/settings/teams");
});

test("on a team's page a person is added from the workspace's people, and removed with an Undo instead of a question", async () => {
  const fake = fakeAs("admin");
  const team = fake.teams.plant("Support", ["mem_nina"]);
  const user = userEvent.setup();
  await openAt(fake, `/settings/teams/${team.team_id}`);

  expect(await screen.findByRole("heading", { level: 3, name: "In this team (1)" })).toBeVisible();
  // Only people not in it yet are offered.
  await user.click(screen.getByRole("combobox", { name: "Add a person" }));
  const offered = (await screen.findAllByRole("option")).map((o) => o.textContent);
  expect(offered.some((o) => o!.startsWith("Nina Ortiz"))).toBe(false);
  expect(offered.some((o) => o!.startsWith("Olga Ruiz"))).toBe(true);
  await user.click(screen.getByRole("option", { name: /Olga Ruiz/ }));
  await user.click(screen.getByRole("button", { name: "Add" }));

  expect(await screen.findByRole("heading", { level: 3, name: "In this team (2)" })).toBeVisible();
  expect(fake.requestsTo(`/v1/teams/${team.team_id}/members/mem_olga`, "PUT")).toHaveLength(1);
  await said("team-said", "You added Olga Ruiz to Support.");

  await user.click(screen.getByRole("button", { name: "Remove Nina Ortiz from the team" }));
  expect(await screen.findByRole("heading", { level: 3, name: "In this team (1)" })).toBeVisible();
  // No dialog: it is said, with the way back.
  expect(screen.queryByRole("dialog")).toBeNull();
  await said("team-said", "You removed Nina Ortiz from Support.");
  expect(fake.teams.membersOf(team.team_id)).toEqual(["mem_olga"]);

  await user.click(screen.getByRole("button", { name: "Undo" }));
  expect(await screen.findByRole("heading", { level: 3, name: "In this team (2)" })).toBeVisible();
  // Undo is gone with its note: the focus is on the team's heading, not on the page.
  await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Support" })).toHaveFocus());
  expect(fake.teams.membersOf(team.team_id)).toEqual(["mem_olga", "mem_nina"]);
});

test("a rename to a taken name is said under the field; a new name is saved and said", async () => {
  const fake = fakeAs("owner");
  const team = fake.teams.plant("Support");
  fake.teams.plant("Finance");
  const user = userEvent.setup();
  await openAt(fake, `/settings/teams/${team.team_id}`);

  await user.click(await screen.findByRole("button", { name: "Rename" }));
  const field = screen.getByLabelText("Team name");
  expect(field).toHaveValue("Support");
  await user.clear(field);
  await user.type(field, "Finance");
  await user.click(screen.getByRole("button", { name: "Save name" }));
  expect(await screen.findByText("A team with this name already exists.")).toBeVisible();

  await user.clear(screen.getByLabelText("Team name"));
  await user.type(screen.getByLabelText("Team name"), "Customer care");
  await user.click(screen.getByRole("button", { name: "Save name" }));
  expect(await screen.findByRole("heading", { level: 2, name: "Customer care" })).toBeVisible();
  await said("team-said", "The team is now called “Customer care”.");
  expect(fake.access.teams.find((t) => t.team_id === team.team_id)!.name).toBe("Customer care");
});

test("deleting a team asks first, says what happens to its shares, and lands on the list; its shares are gone", async () => {
  const fake = fakeAs("admin");
  const team = fake.teams.plant("Support", ["mem_nina", "mem_olga"]);
  fake.access.shares.set("agent:agt_1", [
    { team_id: team.team_id, actions: ["agent.read", "agent.run"] },
    { user_id: "usr_nina", actions: ["agent.read"] },
  ]);
  const user = userEvent.setup();
  await openAt(fake, `/settings/teams/${team.team_id}`);

  await screen.findByRole("heading", { level: 3, name: "In this team (2)" });
  await user.click(screen.getByRole("button", { name: "Delete team" }));
  const dialog = await screen.findByRole("dialog", { name: "Delete the team “Support”?" });
  expect(dialog).toHaveTextContent("Its 2 people stay in the workspace. What was shared with the team is no longer shared with them");
  expect(dialog).toHaveTextContent("This cannot be undone.");
  // It opens on itself, not on Cancel or the confirm (oaf-ui#437, HIG `alerts.md`); the confirm is the normal primary.
  await waitFor(() => expect(dialog).toHaveFocus());
  expect(within(dialog).getByRole("button", { name: "Cancel" })).not.toHaveFocus();
  expect(within(dialog).getByRole("button", { name: "Delete team" })).toHaveClass("bg-accent");
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  // Back on the button that opened it, after Cancel and after Escape alike.
  await waitFor(() => expect(screen.getByRole("button", { name: "Delete team" })).toHaveFocus());
  await user.click(screen.getByRole("button", { name: "Delete team" }));
  await screen.findByRole("dialog");
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(screen.getByRole("button", { name: "Delete team" })).toHaveFocus());
  expect(fake.requestsTo(`/v1/teams/${team.team_id}`, "DELETE")).toEqual([]);

  await user.click(screen.getByRole("button", { name: "Delete team" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete team" }));
  expect(await screen.findByText("You deleted the team “Support”.", { selector: "span" })).toBeVisible();
  await said("teams-said", "You deleted the team “Support”.");
  // The list's heading has the focus, so it is not lost to the page.
  expect(screen.getByRole("heading", { level: 2, name: "Teams" })).toHaveFocus();
  expect(window.location.pathname).toBe("/settings/teams");
  expect(screen.getByRole("heading", { name: "No teams yet" })).toBeVisible();
  expect(fake.access.shares.get("agent:agt_1")).toEqual([{ user_id: "usr_nina", actions: ["agent.read"] }]);
});

test("a team that no longer exists says so, with the way back to the list", async () => {
  const fake = fakeAs("admin");
  await openAt(fake, "/settings/teams/team_gone");
  expect(await screen.findByText("This team no longer exists. It may have been deleted.")).toBeVisible();
  expect(screen.getByRole("link", { name: "All teams" })).toBeVisible();
});

test("People points admins and owners to Teams, and nobody else", async () => {
  const People = (await import("./People")).default;
  const admin = await renderSignedIn(fakeAs("admin"), () => <People />);
  expect(await screen.findByRole("link", { name: "Settings, Teams" })).toHaveAttribute("href", "/settings/teams");
  admin.unmount();
  for (const role of ["builder", "operator", "viewer"] as const) {
    const view = await renderSignedIn(fakeAs(role), () => <People />);
    expect(await screen.findByText("Only admins and owners can invite people.")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Settings, Teams" }), role).toBeNull();
    view.unmount();
  }
});

test("in Spanish: the list, the team's page and the delete dialog", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = fakeAs("owner", "es");
    const team = fake.teams.plant("Soporte", ["mem_nina"]);
    const user = userEvent.setup();
    await openAt(fake, "/settings/teams");

    const sections = await screen.findByRole("navigation", { name: "Secciones de la configuración" });
    expect(within(sections).getByRole("link", { name: "Equipos" })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByRole("button", { name: "Nuevo equipo" })).toBeVisible();
    await waitFor(() => expect(screen.getByRole("table", { name: "Equipos de este espacio de trabajo" })).toHaveTextContent("1 persona"));
    await user.click(screen.getByRole("link", { name: "Soporte" }));
    expect(await screen.findByRole("heading", { level: 3, name: "En este equipo (1)" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Quitar a Nina Ortiz del equipo" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Eliminar equipo" }));
    const dialog = await screen.findByRole("dialog", { name: "¿Eliminar el equipo «Soporte»?" });
    expect(dialog).toHaveTextContent("La persona del equipo sigue en el espacio de trabajo.");
    await waitFor(() => expect(dialog).toHaveFocus());
    expect(team.team_id).toBe("team_1");
  } finally {
    await i18n.changeLanguage("en");
  }
});
