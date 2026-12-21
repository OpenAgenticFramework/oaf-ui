// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi, type FakeUpgradeCheck } from "../../api/fake";
import { i18n } from "../../i18n";
import { renderSignedIn } from "../harness";
import Maintenance from "./UpgradeCheck";

/** An operator whose second factor is recent, which is what `getLastUpgradeCheck` asks for. */
function operatorFake(check: FakeUpgradeCheck | null): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  fake.lastUpgradeCheck = check;
  return fake;
}

const FAILED: FakeUpgradeCheck = {
  ran_at: "2026-11-14T10:00:00.000Z",
  passed: false,
  target_version: "0.3.0",
  durations: { backup: 12.5 },
  problems: [
    { code: "insufficient_space", message_key: "upgrade_check.insufficient_space", params: { free_bytes: "1048576", required_bytes: "4194304" } },
    // oaf-api drops an empty param, so `module` is missing here and the sentence must not show `{module}`.
    { code: "migrate_failed", message_key: "upgrade_check.migrate_failed", params: { step: "migrate" } },
  ],
};

const PASSED: FakeUpgradeCheck = { ran_at: "2026-11-14T10:00:00.000Z", passed: true, target_version: "0.3.0", durations: {}, problems: [] };

test("operator_sees_what_would_break_before_upgrade", async () => {
  const fake = operatorFake(FAILED);
  await renderSignedIn(fake, () => <Maintenance />);

  expect(await screen.findByRole("heading", { name: "Server", level: 1 })).toBeVisible();
  expect(await screen.findByText("Did not pass")).toBeVisible();
  const broken = screen.getByRole("list", { name: "What would break" });
  expect(broken).toHaveTextContent("Not enough free space on the database volume: 1,048,576 bytes free, 4,194,304 needed.");
  expect(broken).toHaveTextContent("Migrating the copy failed at step migrate.");
  expect(broken).not.toHaveTextContent("{");
  expect(screen.getByText("0.3.0")).toBeVisible();
  // The refused upgrade is said in the blocked look: a lock in the blocked tone beside the words (F-091).
  const refused = document.querySelector("[data-blocked-reason]");
  expect(refused).toHaveTextContent("The upgrade is refused until a check passes.");
  expect(refused?.querySelector("svg")).toHaveClass("text-blocked");

  // The way forward is a command, never a button: fix, check again, and the rollback stays to hand.
  expect(screen.getByText(/^oaf-admin upgrade-check --to 0\.3\.0/)).toBeVisible();
  expect(screen.getByText(/^oaf-admin rollback --project/)).toBeVisible();
  expect(screen.queryByText(/^oaf-admin upgrade --to/)).toBeNull();
  expect(screen.queryByRole("button", { name: /upgrade|roll back/i })).toBeNull();
  // A read, and only a read: nothing on this screen writes, and the read did happen.
  expect(fake.requestsTo("/v1/operator/upgrade-check", "GET").length).toBeGreaterThan(0);
  expect(fake.requests.filter((r) => r.method !== "GET" && r.path.startsWith("/v1/operator/"))).toEqual([]);
});

test("a passing check shows the exact upgrade command for its version", async () => {
  await renderSignedIn(operatorFake(PASSED), () => <Maintenance />);

  expect(await screen.findByText("Passed")).toBeVisible();
  expect(screen.getByText(/^oaf-admin upgrade --to 0\.3\.0 --out /)).toBeVisible();
  expect(screen.getByText(/^oaf-admin rollback --project/)).toBeVisible();
  expect(screen.queryByRole("list", { name: "What would break" })).toBeNull();
});

test("a check that says passed but names a problem is not shown as a pass", async () => {
  const check = { ...PASSED, problems: [{ code: "guard_finding", message_key: "upgrade_check.guard_finding", params: { finding: "m03.keys lost its policy" } }] };
  await renderSignedIn(operatorFake(check), () => <Maintenance />);

  expect(await screen.findByText("Did not pass")).toBeVisible();
  expect(screen.queryByText("Passed")).toBeNull();
  expect(screen.getByText("Safety check finding: m03.keys lost its policy")).toBeVisible();
  expect(screen.queryByText(/^oaf-admin upgrade --to/)).toBeNull();
});

test("no check yet keeps the title and says how to run one", async () => {
  await renderSignedIn(operatorFake(null), () => <Maintenance />);

  expect(await screen.findByRole("heading", { name: "No upgrade check yet", level: 2 })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Server", level: 1 })).toBeVisible();
  expect(screen.getByRole("heading", { level: 1 }).closest("[data-page]")).not.toBeNull();
  expect(screen.getByText(/^oaf-admin upgrade-check --to /)).toBeVisible();
  // `maintenance.not_found` is the empty state here, not an error.
  expect(screen.queryByRole("alert")).toBeNull();
});

test("every template renders with its placeholders missing, and none shows a brace", async () => {
  const codes = [
    "not_finished", "interrupted", "roles_not_this_release", "insufficient_space", "free_space_unknown", "migrate_failed",
    "guard_failed", "checks_did_not_run", "guard_finding", "module_edge_finding", "scratch_database_left_behind", "failed",
  ];
  const check: FakeUpgradeCheck = { ...FAILED, problems: codes.map((code) => ({ code, message_key: `upgrade_check.${code}`, params: {} })) };
  await renderSignedIn(operatorFake(check), () => <Maintenance />);

  const items = (await screen.findByRole("list", { name: "What would break" })).querySelectorAll("li");
  expect(items).toHaveLength(codes.length);
  for (const item of items) {
    expect(item.textContent).not.toMatch(/[{}]|\(\s*\)|\s{2}|\s[.,:]/);
    expect(item.textContent?.trim()).not.toBe("");
  }
  expect(items[10]).toHaveTextContent("The scratch database could not be dropped. Drop it by hand.");
  expect(items[5]).toHaveTextContent("Migrating the copy failed at step.");
});

test("a problem code this UI has no words for is still named", async () => {
  const check = { ...FAILED, problems: [{ code: "brand_new", message_key: "upgrade_check.brand_new", params: {} }] };
  await renderSignedIn(operatorFake(check), () => <Maintenance />);

  expect(await screen.findByText("The check found a problem this screen has no description for: brand_new. See the report.")).toBeVisible();
});

test("somebody who is not the operator is told so by message key", async () => {
  const fake = new FakeApi();
  fake.lastUpgradeCheck = FAILED;
  await renderSignedIn(fake, () => <Maintenance />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Only the operator of this server can do this.");
  expect(screen.getByRole("heading", { name: "Server", level: 1 }).closest("[data-page]")).not.toBeNull();
  expect(screen.queryByText("Did not pass")).toBeNull();
});

test("says it in Spanish too", async () => {
  await i18n.changeLanguage("es");
  try {
    const fake = operatorFake(FAILED);
    fake.me = { ...fake.me, language: "es" };
    await renderSignedIn(fake, () => <Maintenance />);
    expect(await screen.findByRole("heading", { name: "Servidor", level: 1 })).toBeVisible();
    expect(await screen.findByText("No pasó")).toBeVisible();
    expect(screen.getByRole("list", { name: "Qué se rompería" })).toHaveTextContent(
      "No hay suficiente espacio libre en el volumen de la base de datos: 1.048.576 bytes libres, se necesitan 4.194.304.",
    );
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("the service's own text reaches the reader unchanged, brackets and spacing included", async () => {
  const finding = "module edge: function m05.enqueue() (m05) -> m09.runs  in its body .";
  const check = { ...FAILED, problems: [{ code: "module_edge_finding", message_key: "upgrade_check.module_edge_finding", params: { finding } }] };
  await renderSignedIn(operatorFake(check), () => <Maintenance />);

  const item = (await screen.findByRole("list", { name: "What would break" })).querySelector("li");
  expect(item?.textContent).toBe(`Module boundary finding: ${finding}`);
});

test("the isolation check is not run here: Maintenance links to Platform health, where it is", async () => {
  const fake = operatorFake(null);
  await renderSignedIn(fake, () => <Maintenance />);

  expect(await screen.findByRole("heading", { name: "Isolation check", level: 2 })).toBeVisible();
  expect(screen.getByRole("link", { name: "Run it on Health" })).toHaveAttribute("href", "/operator/health");
  // One place for each thing (oaf-ui#109): no second Run the check button.
  expect(screen.queryByRole("button", { name: "Run the check" })).toBeNull();
});
