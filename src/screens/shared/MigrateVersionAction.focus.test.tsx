// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Where the keyboard focus lands when the "Move to the current release" dialog closes (oaf-ui#455, WCAG
 * 2.4.3): back on the button that opened it, after Cancel, Esc and Move alike, for an agent's version and a
 * workflow's. When the move takes that button away (the list now knows the version is on the current
 * release), the focus goes to the move's status line above the list, never to the body.
 */
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { FAKE_CURRENT_GENERATION, FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import VersionsPanel from "../m06/VersionsPanel";
import { WorkflowVersions } from "../m08/WorkflowVersions";
import { MigrateVersionAction, OnCurrentRelease } from "./MigrateVersionAction";
import { MigrationProgress } from "./MigrationProgress";
import { resetMigrations } from "./migrationStore";

vi.setConfig({ testTimeout: 20_000 });
afterEach(() => {
  cleanup();
  resetMigrations();
});

const MOVE = "Move to the current release";
const OLD = `sha256:${"c".repeat(64)}`;
const sample = {
  nodes: [
    { id: "start", kind: { slug: "trigger.manual", version: 1 }, settings: {}, position: { x: 0, y: 0 }, mode: "all_items" as const },
    { id: "notify", kind: { slug: "output.message", version: 1 }, settings: { subject: "Order synced" }, position: { x: 280, y: 0 }, mode: "per_item" as const },
  ],
  edges: [{ from_node: "start", from_port: "main", to_node: "notify", to_port: "main" }],
};

function agentPanel(fake: FakeApi) {
  const agent = fake.publishAgent({ name: "Triage bot" });
  return () => <VersionsPanel agent={fake.agents.find((a) => a.id === agent.id)!} />;
}

function workflowPanel(fake: FakeApi) {
  fake.me.role = "owner";
  const wf = fake.workflows.draft("Order sync", sample);
  fake.workflows.publishAsSomebody(wf.id);
  return () => <WorkflowVersions workflow={fake.workflows.row(wf.id)!} />;
}

const opener = async () => (await screen.findAllByRole("button", { name: MOVE }))[0];
const dialog = () => screen.findByRole("dialog", { name: "Move version 1 to the current release?" });

for (const [what, panel] of [
  ["an_agents_version", agentPanel],
  ["a_workflows_version", workflowPanel],
] as const) {
  test(`${what}_gives_the_focus_back_to_its_move_button_after_cancel_escape_and_confirm`, async () => {
    const user = userEvent.setup();
    const fake = new FakeApi();
    await renderSignedIn(fake, panel(fake));

    const button = await opener();
    await user.click(button);
    await user.click(within(await dialog()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());

    await user.click(button);
    await dialog();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());

    await user.click(button);
    await user.click(within(await dialog()).getByRole("button", { name: MOVE }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  });
}

test("a_move_that_takes_its_button_away_leaves_the_focus_on_the_status_line_not_the_body", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.currentReleaseGeneration = FAKE_CURRENT_GENERATION;
  const target = "agent:focus-test";
  // The move is held until the dialog has closed and the focus is back on the button: only then does the list drop it.
  let finish: (outcome: { version: number }) => void = () => {};
  const made = new Promise<{ version: number }>((resolve) => (finish = resolve));

  function List() {
    // The list learns, once the move is made, that the version is on the current release: its button goes.
    const [generation, setGeneration] = useState(OLD);
    return (
      <div>
        <MigrationProgress target={target} />
        <OnCurrentRelease releaseGeneration={generation} currentGeneration={FAKE_CURRENT_GENERATION} />
        <MigrateVersionAction
          target={target}
          version={1}
          releaseGeneration={generation}
          currentGeneration={FAKE_CURRENT_GENERATION}
          migrate={() => made}
          onMade={() => setGeneration(FAKE_CURRENT_GENERATION)}
        />
      </div>
    );
  }
  await renderSignedIn(fake, () => <List />);

  const button = await opener();
  await user.click(button);
  await user.click(within(await dialog()).getByRole("button", { name: MOVE }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(button).toHaveFocus());

  finish({ version: 2 });
  await waitFor(() => expect(screen.queryByRole("button", { name: MOVE })).toBeNull());
  await waitFor(() => expect(document.getElementById("migration-title-agent-focus-test")).toHaveFocus());
  expect(document.body).not.toHaveFocus();
});
