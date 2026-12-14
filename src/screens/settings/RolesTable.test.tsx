// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { Routes } from "../../App";
import { FakeApi } from "../../api/fake";
import { useMe, useMyActions } from "../../api/react";
import { renderScreen, renderSignedIn } from "../harness";
import People from "./People";

const ROLES = ["viewer", "operator", "builder", "admin", "owner"];

test("the table says from which role up each thing is allowed, as the server's list has it", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "viewer" };
  await renderSignedIn(fake, () => <People />);

  // Somebody who may not invite still gets the table.
  const section = await screen.findByRole("region", { name: "What each role can do" });
  const rows = (await within(section).findAllByRole("row")).slice(1);
  const from = Object.fromEntries(
    rows.map((row) => {
      const marks = within(row).getAllByRole("cell").map((c) => c.textContent);
      const first = marks.indexOf("Yes");
      // Each role can do all the one before it can.
      expect(marks).toEqual(ROLES.map((_, i) => (first >= 0 && i >= first ? "Yes" : "No")));
      return [within(row).getByRole("rowheader").textContent, ROLES[first]];
    }),
  );
  expect(from).toEqual({
    "See agents, workflows and their runs": "viewer",
    "Ask the assistant questions": "viewer",
    "Run agents, chat with them, and stop a run": "operator",
    "Approve or reject actions that wait for a person": "operator",
    "Try out a trigger": "operator",
    "Create and change agents and workflows": "builder",
    "Publish and stop agents and workflows": "builder",
    "Set up schedules and webhooks": "builder",
    "See, add and use connections": "builder",
    "Approve or reject from a chat or email link": "builder",
    "Set up AI providers and their keys": "admin",
    "Manage stored secrets": "admin",
    "See usage, alerts and the activity log": "admin",
    "Invite people and change their roles": "admin",
    "Export or delete the workspace": "owner",
  });
  expect(within(section).getByText(/server operator/)).toBeVisible();
});

function Role() {
  return (
    <p>
      {useMe().role} {useMyActions().has("agent.edit") ? "edits" : "reads"}
    </p>
  );
}

test("a role changed while the page is open shows when the person comes back to it", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "viewer" };
  await renderSignedIn(fake, () => <Role />);
  expect(await screen.findByText("viewer reads")).toBeVisible();

  fake.me = { ...fake.me, role: "builder" };
  act(() => void document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));

  expect(await screen.findByText("builder edits")).toBeVisible();
});

test("a refusal makes the page ask who it is for, and what was read before is read again", async () => {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "admin" };
  fake.refreshCookie = true;
  window.history.replaceState(null, "", "/settings/people");
  const { session } = renderScreen(fake, (s) => <Routes session={s} apiBaseUrl={fake.baseUrl} />);
  expect(await screen.findByRole("button", { name: "Send invite" }, { timeout: 8_000 })).toBeVisible();
  const before = fake.requestsTo("/v1/tenant", "GET").length;

  // Taken down to viewer by somebody else; the page is past the few seconds a fresh answer is trusted.
  fake.me = { ...fake.me, role: "viewer" };
  const now = Date.now();
  const clock = vi.spyOn(Date, "now").mockReturnValue(now + 10_000);
  const response = await session.fetch(new Request(`${fake.baseUrl}/v1/invitations?state=pending`));
  expect(response.status).toBe(403);

  expect(await screen.findByText("Only admins and owners can invite people.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Send invite" })).toBeNull();
  await waitFor(() => expect(fake.requestsTo("/v1/tenant", "GET").length).toBeGreaterThan(before));
  clock.mockRestore();
}, 20_000);
