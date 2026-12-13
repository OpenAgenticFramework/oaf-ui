// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** What a workflow remembers (oaf-ui#81), over `FakeApi`: shown when there is any, cleared after asking. */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import { WorkflowMemory } from "./WorkflowMemory";

vi.setConfig({ testTimeout: 20_000 });

const PAGE = "https://rival.example/prices?a=1&b=2";
const kept = (key: string, preview: string) => ({ key, preview, characters: 12_345, run_id: "run_1", saved_at: "2026-12-12T09:00:00Z" });

function watched(fake: FakeApi) {
  const wf = fake.workflows.draft("Watch");
  fake.workflows.memory.set(wf.id, [kept(PAGE, "Plan A 10 USD"), kept("other", "two")]);
  return wf.id;
}

test("a_person_clears_one_thing_or_everything_after_being_asked", async () => {
  const user = userEvent.setup();
  const fake = new FakeApi();
  fake.me.role = "builder";
  const id = watched(fake);
  await renderSignedIn(fake, () => <WorkflowMemory workflowId={id} />);

  const list = await screen.findByRole("list", { name: "What this workflow remembers" });
  expect(within(list).getByText("Plan A 10 USD")).toBeVisible();
  expect(within(list).getAllByRole("link", { name: "Saved by this run" })[0]).toHaveAttribute("href", "/runs/run_1");

  await user.click(within(list).getByRole("button", { name: `Clear ${PAGE}` }));
  const one = await screen.findByRole("dialog", { name: `Clear ${PAGE}?` });
  expect(fake.workflows.memory.get(id)).toHaveLength(2);
  await user.click(within(one).getByRole("button", { name: "Clear" }));
  await waitFor(() => expect(screen.queryByText("Plan A 10 USD")).toBeNull());
  expect(fake.workflows.memory.get(id)!.map((e) => e.key)).toEqual(["other"]);

  await user.click(screen.getByRole("button", { name: "Clear all" }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Clear all" }));
  await waitFor(() => expect(screen.queryByTestId("workflow-memory")).toBeNull());
  expect(fake.workflows.memory.get(id)).toEqual([]);
});

test("nothing_is_shown_when_nothing_is_kept_and_a_viewer_cannot_clear", async () => {
  const fake = new FakeApi();
  fake.me.role = "viewer";
  const empty = fake.workflows.draft("Empty").id;
  const id = watched(fake);
  await renderSignedIn(fake, () => (
    <>
      <WorkflowMemory workflowId={empty} />
      <WorkflowMemory workflowId={id} />
    </>
  ));
  await screen.findByText("Plan A 10 USD");
  await waitFor(() => expect(fake.requestsTo(`/v1/workflows/${empty}/memory`, "GET")).toHaveLength(1));
  expect(screen.getAllByTestId("workflow-memory")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: /Clear/ })).toBeNull();
});
