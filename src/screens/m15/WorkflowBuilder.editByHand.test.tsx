// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The builder's "Edit by hand" (oaf-ui#153, finding W4 of #147's review) over `FakeApi`: the builder's
 * pending change is saved before it closes, and the workflow page's Edit takes the lock only after the
 * builder's release has landed, so the person ends on the page holding the lock with the last edit kept.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { usePath } from "../../shell/router";
import { renderSignedIn } from "../harness";
import NewWorkflowDialog from "../m08/NewWorkflowDialog";
import WorkflowPage from "../m08/WorkflowPage";
import WorkflowBuilder from "./WorkflowBuilder";

afterEach(() => window.history.pushState(null, "", "/"));
vi.setConfig({ testTimeout: 30_000 });

function builderFake(): FakeApi {
  const fake = new FakeApi();
  fake.makeAssistantReady();
  fake.onboardingProfile().completed = true;
  fake.enableWorkflowAssistant();
  return fake;
}

/** Starts a build from `sentence` in New workflow's "With the assistant", as WorkflowBuilder.test.tsx does. */
async function startBuild(fake: FakeApi, sentence: string): Promise<string> {
  const user = userEvent.setup();
  const { unmount } = await renderSignedIn(fake, () => <NewWorkflowDialog onClose={() => {}} initialWay="assistant" />);
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(within(dialog).getByRole("radio", { name: "With the assistant" })).toBeChecked());
  await user.type(within(dialog).getByRole("textbox", { name: /^Describe the workflow in one sentence/ }), sentence);
  await user.click(within(dialog).getByRole("button", { name: "Start with the assistant" }));
  await waitFor(() => expect(window.location.pathname).toMatch(/^\/workflows\/build\/asc_/));
  unmount();
  return decodeURIComponent(window.location.pathname.split("/").at(-1)!);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The builder and the workflow page, by path, as the app's routes hand them over. */
function Routes({ conversationId, workflowId }: { conversationId: string; workflowId: () => string }) {
  const path = usePath();
  return path.startsWith("/workflows/build/") ? (
    // A save that has not left yet when the builder closes: the change is still waiting for its delay.
    <WorkflowBuilder conversationId={conversationId} pollMs={30} saveDelayMs={60_000} lockRenewMs={40} lockPollMs={25} />
  ) : (
    <WorkflowPage workflowId={workflowId()} lockRenewMs={40} lockPollMs={25} saveDelayMs={5} />
  );
}

test("Edit by hand keeps the last edit and ends with the person holding the lock on the workflow page (#153)", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const wf = () => fake.workflowAssistant.workflowOf(id)!;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Routes conversationId={id} workflowId={wf} />);
  // Hand edits wait while a request does (#624): say no to the test first.
  await user.click(within(await screen.findByTestId("approval-card")).getByRole("button", { name: "Reject" }));
  await waitFor(() => expect(screen.getByTestId("builder-canvas")).toHaveAttribute("data-busy", "no"), { timeout: 5_000 });
  await waitFor(() => expect(screen.getByTestId("add-step")).toBeEnabled(), { timeout: 5_000 });
  await waitFor(() => expect(fake.workflows.locks.get(wf())?.holder).toBe(fake.me.user_id));
  await user.click(screen.getByTestId("add-step"));
  await user.click(await screen.findByRole("button", { name: "Add Wait" }));
  expect((fake.workflows.row(wf())!.graph.nodes ?? []).some((n) => n.id === "wait")).toBe(false);

  // The builder's release is slow on the wire: the page's take must not overtake it. What the service
  // answered, in the order it answered.
  const lockPath = `/v1/workflows/${wf()}/lock`;
  const answered: string[] = [];
  fake.on("DELETE", lockPath, async (req) => {
    await wait(1_000);
    const res = await fake.answerUnheld(req);
    answered.push("release");
    return res;
  });
  fake.on(
    "POST",
    lockPath,
    async (req) => {
      const res = await fake.answerUnheld(req);
      answered.push("take");
      return res;
    },
    10,
  );
  await user.click(screen.getByRole("button", { name: "More actions" }));
  await user.click(await screen.findByRole("menuitem", { name: "Edit by hand" }));
  await waitFor(() => expect(window.location.pathname).toBe(`/workflows/${wf()}`));

  // The last edit was saved on the way out.
  expect((fake.workflows.row(wf())!.graph.nodes ?? []).some((n) => n.id === "wait")).toBe(true);
  // The page holds the lock and keeps it through several renewals, past the moment the release landed.
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  await wait(1_500);
  expect(fake.workflows.locks.get(wf())?.holder).toBe(fake.me.user_id);
  expect(screen.getByTestId("save-status")).toBeVisible();
  expect(screen.queryByTestId("workflow-lock")).toBeNull();
  // The release landed first, and the page never lost the lock (a lost lock would release it again).
  expect(answered[0]).toBe("release");
  expect(fake.requestsTo(lockPath, "DELETE")).toHaveLength(1);
});

test("Edit by hand stays in the builder when the save on the way out is refused, and the save status says so (#153)", async () => {
  const fake = builderFake();
  const id = await startBuild(fake, "Answer open support tickets.");
  const wf = () => fake.workflowAssistant.workflowOf(id)!;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Routes conversationId={id} workflowId={wf} />);
  await user.click(within(await screen.findByTestId("approval-card")).getByRole("button", { name: "Reject" }));
  await waitFor(() => expect(screen.getByTestId("builder-canvas")).toHaveAttribute("data-busy", "no"), { timeout: 5_000 });
  await waitFor(() => expect(screen.getByTestId("add-step")).toBeEnabled(), { timeout: 5_000 });
  await user.click(screen.getByTestId("add-step"));
  await user.click(await screen.findByRole("button", { name: "Add Wait" }));

  // Somebody saved meanwhile: the builder's save is refused as stale.
  fake.failNext("PATCH", `/v1/workflows/${wf()}`, 412, "workflow.stale_draft");
  const builderPath = window.location.pathname;
  await user.click(screen.getByRole("button", { name: "More actions" }));
  await user.click(await screen.findByRole("menuitem", { name: "Edit by hand" }));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "error"), { timeout: 5_000 });
  await wait(200);
  expect(window.location.pathname).toBe(builderPath);
  expect(screen.getByTestId("builder-canvas")).toBeVisible();
  expect((fake.workflows.row(wf())!.graph.nodes ?? []).some((n) => n.id === "wait")).toBe(false);
});

test("Add step in the builder whose take is refused adds nothing when the lock comes later by Take over (#153)", async () => {
  const fake = builderFake();
  fake.me.role = "owner";
  fake.members.push({ user_id: "usr_2", membership_id: "mem_9", name: "Bruno Díaz", email: "bruno@example.test", role: "builder", language: "es" });
  const id = await startBuild(fake, "Answer open support tickets.");
  const wf = () => fake.workflowAssistant.workflowOf(id)!;
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Routes conversationId={id} workflowId={wf} />);
  await user.click(within(await screen.findByTestId("approval-card")).getByRole("button", { name: "Reject" }));
  await waitFor(() => expect(screen.getByTestId("builder-canvas")).toHaveAttribute("data-busy", "no"), { timeout: 5_000 });
  await waitFor(() => expect(fake.workflows.locks.get(wf())?.holder).toBe(fake.me.user_id));
  const nodes = () => fake.workflows.row(wf())!.graph.nodes ?? [];
  const before = nodes().length;

  // Somebody takes the draft, then lets it go: the builder is left viewing a free draft, Edit not open.
  fake.workflows.plantLock(wf(), "usr_2");
  expect(await screen.findByTestId("workflow-lock", undefined, { timeout: 5_000 })).toBeVisible();
  fake.workflows.locks.delete(wf());
  await waitFor(() => expect(screen.queryByTestId("workflow-lock")).toBeNull(), { timeout: 5_000 });
  await waitFor(() => expect(screen.getByTestId("add-step")).toBeEnabled(), { timeout: 5_000 });

  // Add step opens Edit, whose take is refused: Bruno opened it again first.
  fake.on("POST", `/v1/workflows/${wf()}/lock`, (req) => {
    fake.workflows.plantLock(wf(), "usr_2");
    return fake.answerUnheld(req);
  });
  await user.click(screen.getByTestId("add-step"));
  await user.click(await screen.findByRole("button", { name: "Add Wait" }));
  expect(await screen.findByTestId("workflow-lock", undefined, { timeout: 5_000 })).toBeVisible();

  await user.click(screen.getByRole("button", { name: "Take over" }));
  await waitFor(() => expect(fake.workflows.locks.get(wf())?.holder).toBe(fake.me.user_id));
  await waitFor(() => expect(screen.getByTestId("save-status")).toHaveAttribute("data-status", "saved"), { timeout: 5_000 });
  await wait(300);
  expect(nodes()).toHaveLength(before);
  expect(nodes().some((n) => n.id === "wait")).toBe(false);
});
