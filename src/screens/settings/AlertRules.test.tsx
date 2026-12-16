// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi, type FakeMe } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AlertRules from "./AlertRules";
import Settings from "./Settings";

const WATCHER = `trg_${"0123456789abcdef".repeat(2)}`;

function fakeAs(role: FakeMe["role"]): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  return fake;
}

async function choose(user: ReturnType<typeof userEvent.setup>, name: string, option: string) {
  await user.click(screen.getByRole("combobox", { name }));
  await user.click(await screen.findByRole("option", { name: option }));
}

function ruleRows() {
  return within(screen.getByRole("table", { name: "Alert rules in this workspace" })).getAllByRole("row").slice(1);
}

test("admin_creates_watcher_stopped_email_rule", async () => {
  const fake = fakeAs("admin");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AlertRules />);

  expect(await screen.findByText("No alert rules yet")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Add a rule" }));
  await choose(user, "When", "A watcher stopped");
  await user.type(screen.getByLabelText("Only for (optional)"), WATCHER);
  // Email is the only channel: said, not offered as a choice.
  expect(screen.getByText(/^Sent by email\./)).toBeVisible();
  // Owner and admin are ticked to start with; the builder is added, the owner taken off.
  await user.click(screen.getByRole("checkbox", { name: "Builder" }));
  await user.click(screen.getByRole("checkbox", { name: "Owner" }));
  await user.click(screen.getByRole("button", { name: "Create rule" }));

  await waitFor(() => expect(ruleRows()).toHaveLength(1));
  const posts = fake.requestsTo("/v1/alert-rules", "POST");
  expect(posts).toHaveLength(1);
  // Role order whatever order they were ticked in.
  expect(posts[0].body).toEqual({ condition: "watcher_stopped", channel: "email", target: ["admin", "builder"], filter: WATCHER });
  expect(ruleRows()[0]).toHaveTextContent("A watcher stopped");
  expect(ruleRows()[0]).toHaveTextContent(WATCHER);
  expect(ruleRows()[0]).toHaveTextContent("Email: Admin, Builder");
  expect(ruleRows()[0]).toHaveTextContent("On");
  expect(screen.queryByRole("region", { name: "New alert rule" })).toBeNull();
});

test("a rule with no role is not sent, and an empty filter means every one", async () => {
  const fake = fakeAs("owner");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AlertRules />);

  await user.click(await screen.findByRole("button", { name: "Add a rule" }));
  await user.click(screen.getByRole("checkbox", { name: "Owner" }));
  await user.click(screen.getByRole("checkbox", { name: "Admin" }));
  expect(screen.getByText("Pick at least one role.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Create rule" })).toBeDisabled();
  expect(fake.requestsTo("/v1/alert-rules", "POST")).toEqual([]);

  await user.click(screen.getByRole("checkbox", { name: "Viewer" }));
  await user.click(screen.getByRole("button", { name: "Create rule" }));
  await waitFor(() => expect(ruleRows()).toHaveLength(1));
  expect(fake.requestsTo("/v1/alert-rules", "POST")[0].body).toMatchObject({ target: ["viewer"], filter: null });
  expect(ruleRows()[0]).toHaveTextContent("Any");
});

test("a filter the service refuses is shown, and the form keeps what was typed", async () => {
  const fake = fakeAs("admin");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AlertRules />);

  await user.click(await screen.findByRole("button", { name: "Add a rule" }));
  // A workflow id for a watcher condition: the wrong kind.
  await user.type(screen.getByLabelText("Only for (optional)"), `wf_${"a".repeat(32)}`);
  await user.click(screen.getByRole("button", { name: "Create rule" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("The request is not valid.");
  expect(screen.getByLabelText("Only for (optional)")).toHaveValue(`wf_${"a".repeat(32)}`);
  expect(fake.alertRules).toEqual([]);
});

test("a channel the service will not deliver on is shown by its key", async () => {
  const fake = fakeAs("admin");
  fake.failNext("POST", "/v1/alert-rules", 400, "alert.channel_unavailable");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AlertRules />);

  await user.click(await screen.findByRole("button", { name: "Add a rule" }));
  await user.click(screen.getByRole("button", { name: "Create rule" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("That way of sending alerts is not available yet.");
});

test("an admin turns a rule off and removes it", async () => {
  const fake = fakeAs("admin");
  const rule = fake.plantAlertRule({ condition: "workflow_failed" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AlertRules />);

  await screen.findByRole("table", { name: "Alert rules in this workspace" });
  await user.click(screen.getByRole("button", { name: "Turn off" }));
  await waitFor(() => expect(ruleRows()[0]).toHaveTextContent("Off"));
  expect(fake.requestsTo(`/v1/alert-rules/${rule.id}`, "PATCH")[0].body).toEqual({ enabled: false });

  await user.click(screen.getByRole("button", { name: "Remove the rule “A workflow run failed”" }));
  const dialog = await screen.findByRole("dialog", { name: "Remove the rule “A workflow run failed”?" });
  await user.click(within(dialog).getByRole("button", { name: "Remove rule" }));
  expect(await screen.findByText("No alert rules yet")).toBeVisible();
  expect(fake.alertRules).toEqual([]);
});

test("a refused removal keeps the dialog open with the refusal", async () => {
  const fake = fakeAs("admin");
  const rule = fake.plantAlertRule({ condition: "workflow_failed" });
  fake.failNext("DELETE", `/v1/alert-rules/${rule.id}`, 404, "alert.rule_not_found");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AlertRules />);

  await user.click(await screen.findByRole("button", { name: "Remove the rule “A workflow run failed”" }));
  const dialog = await screen.findByRole("dialog");
  await user.click(within(dialog).getByRole("button", { name: "Remove rule" }));
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Alert rule not found.");
});

test("recent alerts show the condition, the subject id, the count and whether the email went out", async () => {
  const fake = fakeAs("admin");
  const rule = fake.plantAlertRule({ condition: "watcher_stopped" });
  fake.plantAlert(rule, { subjectId: WATCHER, times: 3, delivery: "no_recipient" });
  await renderSignedIn(fake, () => <AlertRules />);

  const table = await screen.findByRole("table", { name: "Alerts raised in this workspace, newest first" });
  const row = within(table).getAllByRole("row")[1];
  expect(row).toHaveTextContent("A watcher stopped");
  expect(row).toHaveTextContent(WATCHER);
  expect(row).toHaveTextContent("3");
  expect(row).toHaveTextContent("Not sent: nobody has those roles");
});

test("a refused alerts read is shown, not an empty list", async () => {
  const fake = fakeAs("admin");
  fake.failNext("GET", "/v1/alerts", 503, "platform.unavailable");
  await renderSignedIn(fake, () => <AlertRules />);

  expect(await screen.findByRole("alert")).toHaveTextContent("The service is not available right now.");
  expect(screen.queryByText("No alerts have been raised.")).toBeNull();
});

test("workspace settings link to Alerts for an admin and not for a builder, whose address opens General", async () => {
  const admin = await renderSignedIn(fakeAs("admin"), () => <Settings path="/settings" />);
  const sections = await screen.findByRole("navigation", { name: "Settings sections" });
  expect(within(sections).getByRole("link", { name: "Alerts" })).toHaveAttribute("href", "/settings/alerts");
  admin.unmount();

  const builder = fakeAs("builder");
  await renderSignedIn(builder, () => <Settings path="/settings/alerts" />);
  expect(await screen.findByRole("heading", { name: "Workspace settings" })).toBeVisible();
  expect(screen.getByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
  expect(screen.queryByRole("link", { name: "Alerts" })).toBeNull();
  expect(builder.requestsTo("/v1/alert-rules")).toEqual([]);
});

test("a refetch that fails after a change is shown, and the list says it may be out of date", async () => {
  const fake = fakeAs("admin");
  fake.plantAlertRule({ condition: "workflow_failed" });
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <AlertRules />);

  await screen.findByRole("table", { name: "Alert rules in this workspace" });
  // The change is accepted; the read that would show it is refused.
  fake.failNext("GET", "/v1/alert-rules", 503, "platform.unavailable");
  await user.click(screen.getByRole("button", { name: "Turn off" }));

  expect(await screen.findByText("The service is not available right now.", { exact: false })).toBeVisible();
  expect(screen.getByText(/may be out of date/)).toBeVisible();
  expect(screen.getByRole("table", { name: "Alert rules in this workspace" })).toHaveAttribute("data-stale", "true");
  expect(fake.alertRules[0].enabled).toBe(false);
});
