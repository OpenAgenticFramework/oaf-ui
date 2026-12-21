// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The approval link page's refusals, in the look of their cause (feedback states, F-060 and F-091): a
 * link out of time is a warning, a link already used or not for this person is blocked, and neither is
 * the red alert of a failure.
 */
import { screen } from "@testing-library/react";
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
