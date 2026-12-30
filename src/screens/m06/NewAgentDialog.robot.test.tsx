// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * New agent's robot row (mockup `robot-reroll-1229` section 1): Blank, a template and a copy show the robot the agent
 * will have, a free one of the workspace, with Another robot and Back to the previous one; the assistant shows a line
 * instead. A robot another agent took just before is replaced by the API, and the agent's page says so.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { robotKey } from "../../ds/avatar";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import NewAgentDialog, { type NewAgentDialogProps } from "./NewAgentDialog";
import { forgetAllRobots, looksOther, useRemembered } from "./robotSeeds";

beforeEach(() => forgetAllRobots());
afterEach(async () => {
  window.history.replaceState(null, "", "/");
  sessionStorage.clear();
  await i18n.changeLanguage("en");
});

async function open(fake: FakeApi, props: Partial<NewAgentDialogProps> = {}) {
  await renderSignedIn(fake, () => <NewAgentDialog onClose={vi.fn()} {...props} />);
  const dialog = await screen.findByRole("dialog", { name: "New agent" });
  return { dialog, user: userEvent.setup() };
}

const shown = (dialog: HTMLElement) => within(dialog).getByTestId("robot-row-robot").getAttribute("data-seed") ?? "";
const nameBox = (dialog: HTMLElement) => within(dialog).getByRole("textbox", { name: /^Name/ });

test("Blank, a template and a copy show the robot row; the assistant shows a line instead", async () => {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  const { dialog, user } = await open(fake);
  expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked();
  expect(within(dialog).queryByTestId("robot-row")).toBeNull();
  expect(within(dialog).getByText("The assistant creates the agent; you will see its robot as soon as it exists and can change it on its page.")).toBeVisible();
  for (const way of ["Blank", "From a template", "Copy an agent"]) {
    await user.click(within(dialog).getByRole("radio", { name: way }));
    const row = within(dialog).getByRole("group", { name: "Robot" });
    expect(within(row).getByRole("button", { name: "Another robot" })).toBeVisible();
    expect(within(row).getByText(/No other agent in the workspace has this robot\./)).toBeVisible();
  }
});

test("the first robot is a free one of the workspace, and Another robot changes it, with the way back", async () => {
  const fake = new FakeApi();
  const kept = fake.publishAgent({ name: "Support bot" });
  const { dialog, user } = await open(fake, { initialWay: "blank" });
  await waitFor(() => expect(shown(dialog)).not.toBe(""), { timeout: 8_000 });
  const first = shown(dialog);
  expect(first).toMatch(/^rbt_[0-9a-f]{16}$/);
  expect(robotKey(first)).not.toBe(robotKey(kept.avatar_seed));
  const another = within(dialog).getByRole("button", { name: "Another robot" });
  await user.click(another);
  const second = shown(dialog);
  expect(second).not.toBe(first);
  expect(looksOther(second, first)).toBe(true);
  expect(within(dialog).getByText("You picked another robot.")).toBeInTheDocument();
  expect(another).toHaveFocus();
  await user.click(another);
  await user.click(within(dialog).getByRole("button", { name: "Back to the previous one" }));
  expect(shown(dialog)).toBe(second);
  await user.click(within(dialog).getByRole("button", { name: "Back to the previous one" }));
  expect(shown(dialog)).toBe(first);
  expect(within(dialog).queryByRole("button", { name: "Back to the previous one" })).toBeNull();
  expect(another).toHaveFocus();
  expect(within(dialog).getByText("Back to the previous robot.")).toBeInTheDocument();

  await user.type(nameBox(dialog), "Invoice reader");
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  await waitFor(() => expect(fake.agents.at(-1)!.name).toBe("Invoice reader"));
  expect(fake.agents.at(-1)!.avatar_seed).toBe(first);
}, 20_000);

/** Whether the made agent's page will say its robot was taken. */
function TakenProbe({ agentId }: { agentId: string }) {
  return <span data-testid="probe">{useRemembered(agentId).taken ? "taken" : "free"}</span>;
}

test("a robot another agent took just before is replaced, and the agent's page is told", async () => {
  const fake = new FakeApi();
  const { dialog, user } = await open(fake, { initialWay: "blank" });
  await waitFor(() => expect(shown(dialog)).not.toBe(""), { timeout: 8_000 });
  const sent = shown(dialog);
  fake.robotTakenNext = true;
  await user.type(nameBox(dialog), "Invoice reader");
  await user.click(within(dialog).getByRole("button", { name: "Create draft" }));
  await waitFor(() => expect(fake.agents.at(-1)?.name).toBe("Invoice reader"));
  const made = fake.agents.at(-1)!;
  expect(made.avatar_seed).not.toBe(sent);
  await renderSignedIn(fake, () => <TakenProbe agentId={made.id} />);
  expect(screen.getByTestId("probe")).toHaveTextContent("taken");
}, 20_000);

test("the row's words follow the language chosen here", async () => {
  await i18n.changeLanguage("es");
  const fake = new FakeApi();
  await renderSignedIn(fake, () => <NewAgentDialog onClose={vi.fn()} initialWay="blank" />);
  const dialog = await screen.findByRole("dialog", { name: "Nuevo agente" });
  const row = within(dialog).getByRole("group", { name: "Robot" });
  expect(within(row).getByRole("button", { name: "Otro robot" })).toBeVisible();
  expect(within(row).getByText(/Ningún otro agente del espacio de trabajo tiene este robot\./)).toBeVisible();
});
