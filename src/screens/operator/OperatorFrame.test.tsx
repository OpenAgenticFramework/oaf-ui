// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import OperatorConsole from "./OperatorConsole";
import { OPERATOR_SECTIONS, operatorSection } from "./OperatorFrame";

function operatorFake(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  return fake;
}

const LINKS = ["Health", "Maintenance", "Run limits", "Telemetry", "Trust", "Sign-in", "Addresses", "Email", "Egress", "Keys", "Workspaces", "Users"];

test("every server section is one page, Server, with the twelve sections as links in order", async () => {
  const fake = operatorFake();
  await renderSignedIn(fake, () => <OperatorConsole path="/operator/maintenance" />);

  expect(await screen.findByRole("heading", { name: "Server", level: 1 })).toBeVisible();
  const nav = screen.getByRole("navigation", { name: "Server sections" });
  const links = within(nav).getAllByRole("link");
  expect(links.map((a) => a.textContent)).toEqual(LINKS);
  expect(links.map((a) => a.getAttribute("href"))).toEqual(OPERATOR_SECTIONS.map((s) => s.path));
  // Only the open section is current.
  expect(within(nav).getByRole("link", { name: "Maintenance" })).toHaveAttribute("aria-current", "page");
  expect(links.filter((a) => a.hasAttribute("aria-current"))).toHaveLength(1);
  // Chat notifications is reachable from nowhere today, so it is no section.
  expect(within(nav).queryByRole("link", { name: /notifications/i })).toBeNull();
});

test("each address opens its own section, at the width its main component asks for", async () => {
  const widths: Record<string, string> = {};
  for (const section of OPERATOR_SECTIONS) {
    const fake = operatorFake();
    const { unmount } = await renderSignedIn(fake, () => <OperatorConsole path={section.path} />);
    const nav = await screen.findByRole("navigation", { name: "Server sections" });
    expect(within(nav).getByRole("link", { current: "page" })).toHaveAttribute("href", section.path);
    // The frame is the list width on every section, so the title and the links stay put; the section
    // inside it keeps to its own width.
    expect(document.querySelector("[data-page]")).toHaveAttribute("data-width", "list");
    widths[section.id] = document.querySelector("[data-section]")?.getAttribute("data-width") ?? "";
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    unmount();
  }
  // Decision 25: forms and reading pages at the content width, the four table pages at the list width.
  expect(widths).toEqual({
    health: "content",
    maintenance: "content",
    run_limits: "content",
    telemetry: "content",
    trust: "list",
    sign_up: "content",
    addresses: "content",
    email: "content",
    egress: "list",
    keys: "content",
    workspaces: "list",
    users: "list",
  });
});

test("an address under /operator that is no section opens Health", async () => {
  expect(operatorSection("/operator/nowhere")).toBeUndefined();
  const fake = operatorFake();
  await renderSignedIn(fake, () => <OperatorConsole path="/operator/nowhere" />);
  const nav = await screen.findByRole("navigation", { name: "Server sections" });
  expect(within(nav).getByRole("link", { name: "Health" })).toHaveAttribute("aria-current", "page");
});

test("the isolation check is on Health only; Maintenance links to it", async () => {
  const fake = operatorFake();
  const health = await renderSignedIn(fake, () => <OperatorConsole path="/operator/health" />);
  expect(await screen.findByRole("button", { name: "Run the check" })).toBeVisible();
  health.unmount();

  await renderSignedIn(operatorFake(), () => <OperatorConsole path="/operator/maintenance" />);
  expect(await screen.findByRole("link", { name: "Run it on Health" })).toHaveAttribute("href", "/operator/health");
  expect(screen.queryByRole("button", { name: "Run the check" })).toBeNull();
});
