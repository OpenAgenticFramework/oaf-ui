// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import PlatformHealth from "./PlatformHealth";
import { statusOf, withOwnReport } from "./Versions";

const API_DIGEST = "ghcr.io/x/oaf-api@sha256:" + "a".repeat(64);
const RUNNER_DIGEST = "ghcr.io/x/oaf-runner@sha256:" + "b".repeat(64);

function operatorFake(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  return fake;
}

function row(name: string): HTMLElement {
  const table = screen.getByRole("table", { name: "Versions" });
  const found = within(table)
    .getAllByRole("row")
    .find((r) => r.getAttribute("data-piece") === name);
  if (!found) throw new Error(`no row for ${name}`);
  return found;
}

test("versions_show_the_release_pins_and_only_what_a_piece_reports_as_running", async () => {
  const fake = operatorFake();
  fake.installationVersion = {
    ...fake.installationVersion,
    release: "2026.12.7",
    pieces: [
      { name: "api", pinned_version: "0.8.7+8a39a00", pinned_image: API_DIGEST, reported_version: "0.8.7", reported_commit: "8a39a00" + "0".repeat(33), status: "matches" },
      { name: "runner", pinned_version: "0.0.1+2599981", pinned_image: RUNNER_DIGEST, reported_version: null, reported_commit: null, status: "not_reported" },
    ],
  };
  await renderSignedIn(fake, () => <PlatformHealth />);

  expect(await screen.findByText("Release 2026.12.7")).toBeVisible();
  expect(await screen.findByRole("columnheader", { name: "Release pin" })).toBeVisible();
  expect(row("api")).toHaveTextContent("Matches the release");
  expect(row("api")).toHaveTextContent("8a39a00");
  // The runner's pin is in the pin column only: its running cell says Not reported, never 0.0.1.
  const runnerCells = within(row("runner")).getAllByRole("cell");
  expect(runnerCells[1]).toHaveTextContent("0.0.1+2599981");
  expect(runnerCells[2]).toHaveTextContent("Not reported");
  expect(runnerCells[2]).not.toHaveTextContent("0.0.1");
});

test("versions_show_the_differs_mark_the_service_sends", async () => {
  const fake = operatorFake();
  fake.installationVersion = {
    ...fake.installationVersion,
    release: "2026.12.7",
    pieces: [{ name: "api", pinned_version: "0.8.7+8a39a00", pinned_image: API_DIGEST, reported_version: "0.8.5", reported_commit: "7649a36" + "0".repeat(33), status: "differs" }],
  };
  await renderSignedIn(fake, () => <PlatformHealth />);
  await screen.findByRole("table", { name: "Versions" });
  expect(row("api")).toHaveTextContent("Differs from the release");
});

test("versions_without_a_release_list_say_so_and_show_no_table", async () => {
  await renderSignedIn(operatorFake(), () => <PlatformHealth />);
  expect(await screen.findByText("This server was not told which release it was installed from, so there is nothing to compare.")).toBeVisible();
  expect(screen.queryByRole("table", { name: "Versions" })).toBeNull();
});

test("the ui row is filled from the bundle's own commit, compared like the service does", () => {
  const pieces = [{ name: "ui", pinned_version: "0.2.14+d62100d", pinned_image: "ghcr.io/x/oaf-ui@sha256:" + "c".repeat(64), reported_version: null, reported_commit: null, status: "not_reported" as const }];
  expect(withOwnReport(pieces, "d62100d" + "1".repeat(33))[0].status).toBe("matches");
  expect(withOwnReport(pieces, "378dec8" + "1".repeat(33))[0].status).toBe("differs");
  // A local build knows no commit: the row is not reported, never matched by its pin, and a report
  // the service sent for ui is replaced, not shown as this bundle's.
  expect(withOwnReport(pieces, null)[0].status).toBe("not_reported");
  const claimed = [{ ...pieces[0], reported_commit: "d62100d" + "1".repeat(33), status: "matches" as const }];
  expect(withOwnReport(claimed, null)[0]).toMatchObject({ reported_commit: null, status: "not_reported" });
  expect(statusOf("0.2.14+d6", null, "d62100d" + "1".repeat(33))).toBe("differs");
  expect(statusOf("0.8.7", "0.8.7", null)).toBe("matches");
  expect(statusOf("0.8.7", "0.8.5", null)).toBe("differs");
});
