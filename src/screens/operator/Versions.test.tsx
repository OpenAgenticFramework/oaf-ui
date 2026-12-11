// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import PlatformHealth from "./PlatformHealth";
import { runningText, statusOf, withOwnReport } from "./Versions";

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
  // Running reads like the pin: version+short commit.
  expect(within(row("api")).getAllByRole("cell")[2]).toHaveTextContent(/^0\.8\.7\+8a39a00$/);
  // The runner's pin is in the pin column only: its running cell says Not reported, never 0.0.1.
  const runnerCells = within(row("runner")).getAllByRole("cell");
  expect(runnerCells[1]).toHaveTextContent("0.0.1+2599981");
  // A dash for Running; Not reported is said once, in Status.
  expect(runnerCells[2]).toHaveTextContent(/^—$/);
  expect(runnerCells[3]).toHaveTextContent("Not reported");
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

test("a report is written like a pin, or as the half that was reported", () => {
  expect(runningText("0.8.7", "1da1f52" + "0".repeat(33))).toBe("0.8.7+1da1f52");
  expect(runningText(null, "50cc787" + "0".repeat(33))).toBe("50cc787");
  expect(runningText("0.8.7", null)).toBe("0.8.7");
  expect(runningText(null, null)).toBe("—");
});

const digest = (c: string) => "sha256:" + c.repeat(64);

test("services_show_the_digest_they_run_and_boxes_whether_they_are_on_the_host", async () => {
  const fake = operatorFake();
  fake.installationVersion = {
    ...fake.installationVersion,
    release: "2026.12.13",
    pieces: [
      { name: "runner", pinned_version: "0.0.1+2599981", pinned_image: RUNNER_DIGEST, reported_version: null, reported_commit: null, reported_digest: digest("b"), status: "matches" },
      { name: "orchestrator", pinned_version: "0.0.1+f09d66a", pinned_image: "ghcr.io/x/oaf-orchestrator@" + digest("d"), reported_version: null, reported_commit: null, reported_digest: digest("9"), status: "differs" },
      { name: "box-workflow", pinned_version: "0.7.4+f14ccc1", pinned_image: "ghcr.io/x/oaf-workflow@" + digest("e"), reported_version: null, reported_commit: null, reported_digest: digest("e"), status: "on_host" },
      { name: "engines-minimal", pinned_version: "0.5.0+ae519e3", pinned_image: "ghcr.io/x/oaf-engines-minimal@" + digest("f"), reported_version: null, reported_commit: null, reported_digest: null, status: "missing" },
    ],
  };
  await renderSignedIn(fake, () => <PlatformHealth />);
  await screen.findByRole("table", { name: "Versions" });

  // A service whose digest is the pin's runs that version: the version and the digest it runs.
  const runner = within(row("runner")).getAllByRole("cell");
  expect(runner[2]).toHaveTextContent(/^0\.0\.1\+2599981sha256:bbbbbbbbbbbb$/);
  expect(runner[3]).toHaveTextContent("Matches the release");
  // A service on another image: only the digest it runs, never the pin's version.
  const orchestrator = within(row("orchestrator")).getAllByRole("cell");
  expect(orchestrator[2]).toHaveTextContent(/^sha256:999999999999$/);
  expect(orchestrator[3]).toHaveTextContent("Differs from the release");
  // A box runs only during a run: Running is a dash, and Status says whether the image is there.
  const box = within(row("box-workflow")).getAllByRole("cell");
  expect(box[2]).toHaveTextContent(/^—$/);
  expect(box[3]).toHaveTextContent("Image on the host");
  const engine = within(row("engines-minimal")).getAllByRole("cell");
  expect(engine[2]).toHaveTextContent(/^—$/);
  expect(engine[3]).toHaveTextContent("Image missing from the host");
});

test("the ui row keeps the service's digest answer and falls back to the bundle commit", () => {
  const base = { name: "ui", pinned_version: "0.2.14+d62100d", pinned_image: "ghcr.io/x/oaf-ui@" + digest("c"), reported_version: null, reported_commit: null };
  const seen = [{ ...base, reported_digest: digest("9"), status: "differs" as const }];
  expect(withOwnReport(seen, "d62100d" + "1".repeat(33))[0]).toMatchObject({ reported_digest: digest("9"), status: "differs" });
  const unseen = [{ ...base, reported_digest: null, status: "not_reported" as const }];
  expect(withOwnReport(unseen, "d62100d" + "1".repeat(33))[0].status).toBe("matches");
});

test("a running digest is shown only for matches or differs, and a digestless service differs with a dash", async () => {
  const fake = operatorFake();
  fake.installationVersion = {
    ...fake.installationVersion,
    release: "2026.12.13",
    pieces: [
      { name: "box-diagnostic", pinned_version: "0.1.0+f14ccc1", pinned_image: "ghcr.io/x/oaf-box-diagnostic@" + digest("e"), reported_version: null, reported_commit: null, reported_digest: digest("e"), status: "on_host" },
      { name: "caddy", pinned_version: "2.10-alpine", pinned_image: "caddy:2.10-alpine", reported_version: null, reported_commit: null, reported_digest: digest("7"), status: "not_reported" },
      { name: "triggers", pinned_version: "0.0.1+7e29045", pinned_image: "ghcr.io/x/oaf-triggers@" + digest("8"), reported_version: null, reported_commit: null, reported_digest: null, status: "differs" },
    ],
  };
  await renderSignedIn(fake, () => <PlatformHealth />);
  await screen.findByRole("table", { name: "Versions" });

  for (const name of ["box-diagnostic", "caddy"]) {
    const cells = within(row(name)).getAllByRole("cell");
    expect(cells[2]).toHaveTextContent(/^—$/);
    expect(cells[2]).not.toHaveTextContent("sha256:");
  }
  const triggers = within(row("triggers")).getAllByRole("cell");
  expect(triggers[2]).toHaveTextContent(/^—$/);
  expect(triggers[3]).toHaveTextContent("Differs from the release");
});
