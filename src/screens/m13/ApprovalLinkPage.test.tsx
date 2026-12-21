// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The approval link page's refusals, in the look of their cause (feedback states, F-060 and F-091): a
 * link out of time is a warning, a link already used or not for this person is blocked, and neither is
 * the red alert of a failure.
 */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderScreen } from "../harness";
import ApprovalLinkPage from "./ApprovalLinkPage";

test("a page that lost the link's key is blocked: a lock in the blocked tone, no alert", async () => {
  const fake = new FakeApi();
  renderScreen(fake, (session) => <ApprovalLinkPage actionId="pact_any" credential={null} session={session} />);
  const notice = await screen.findByTestId("approval-link-refused");
  expect(notice).toHaveAttribute("data-tone", "blocked");
  expect(notice).toHaveAttribute("role", "status");
  expect(notice.querySelector("svg")).toHaveClass("text-blocked");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a link out of time is a warning, with a stopped timer", async () => {
  const fake = new FakeApi();
  const credential = fake.issueApprovalLink("pact_any", { expired: true });
  renderScreen(fake, (session) => <ApprovalLinkPage actionId="pact_any" credential={credential} session={session} />);
  const notice = await screen.findByTestId("approval-link-refused");
  expect(notice).toHaveTextContent("This link has expired.");
  expect(notice).toHaveAttribute("data-tone", "warning");
  expect(notice.querySelector("svg")).toHaveClass("text-warning");
});

test("a link that is not for this person is blocked, not a failure", async () => {
  const fake = new FakeApi();
  const credential = fake.issueApprovalLink("pact_any", { revoked: true });
  renderScreen(fake, (session) => <ApprovalLinkPage actionId="pact_any" credential={credential} session={session} />);
  const notice = await screen.findByTestId("approval-link-refused");
  expect(notice).toHaveTextContent("or it isn't for you");
  expect(notice).toHaveAttribute("data-tone", "blocked");
});

// A site card (`host_access`, OpenAgenticFramework#55) opened from an email or chat link: a link
// answers once only, since Always for this agent stores a grant under the person's own session.
function siteLink(fake: FakeApi, opts: { workflowId?: string } = {}) {
  const agent = fake.draftAgent("Website Articles to CSV");
  const { actionId } = fake.plantSiteCard({ agentId: agent.id, host: "mistral.ai", workflowId: opts.workflowId });
  return { actionId, credential: fake.issueApprovalLink(actionId) };
}

test("a site card from a link offers Deny and Allow once, says a deny is the default, and points to the workspace for always", async () => {
  const fake = new FakeApi();
  const { actionId, credential } = siteLink(fake);
  renderScreen(fake, (session) => <ApprovalLinkPage actionId={actionId} credential={credential} session={session} />);
  expect(await screen.findByRole("button", { name: "Allow once" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Deny" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Always for this agent" })).toBeNull();
  expect(screen.getByTestId("approval-deadline")).toHaveTextContent("If nobody does, it is denied.");
  const note = screen.getByTestId("approval-site-always-note");
  expect(note).toHaveTextContent("To allow it every time for this agent");
  expect(within(note).getByRole("link")).toHaveAttribute("href", `/runs/pending/${actionId}`);
});

test("Allow once from a link approves with no scope, which the service reads as once", async () => {
  const fake = new FakeApi();
  const { actionId, credential } = siteLink(fake);
  renderScreen(fake, (session) => <ApprovalLinkPage actionId={actionId} credential={credential} session={session} />);
  await userEvent.click(await screen.findByRole("button", { name: "Allow once" }));
  expect(await screen.findByTestId("approval-done")).toHaveTextContent("Allowed. You can close this page.");
  const sent = fake.requestsTo(`/v1/pending-actions/${actionId}/approve`, "POST").map((r) => r.body);
  expect(sent).toEqual([{ comment: null }]);
});

test("Deny from a link rejects and says the agent will not open it", async () => {
  const fake = new FakeApi();
  const { actionId, credential } = siteLink(fake);
  renderScreen(fake, (session) => <ApprovalLinkPage actionId={actionId} credential={credential} session={session} />);
  await userEvent.click(await screen.findByRole("button", { name: "Deny" }));
  expect(await screen.findByTestId("approval-done")).toHaveTextContent("Denied. The agent will not open it. You can close this page.");
  expect(fake.requestsTo(`/v1/pending-actions/${actionId}/reject`, "POST")).toHaveLength(1);
});

test("a workflow run's site card from a link has no always note: always is for an agent only", async () => {
  const fake = new FakeApi();
  const { actionId, credential } = siteLink(fake, { workflowId: "wf_1" });
  renderScreen(fake, (session) => <ApprovalLinkPage actionId={actionId} credential={credential} session={session} />);
  expect(await screen.findByRole("button", { name: "Allow once" })).toBeInTheDocument();
  expect(screen.queryByTestId("approval-site-always-note")).toBeNull();
});
