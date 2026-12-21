// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import PlatformHealth, { waitText } from "./PlatformHealth";

/** An operator whose second factor is recent, which is what `getPlatformHealth` asks for. */
function operatorFake(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  return fake;
}

/** The value beside `label` in the card named `card`. */
function fact(card: string, label: string): string {
  const section = screen.getByRole("region", { name: card });
  const term = within(section).getByText(label, { selector: "dt" });
  return term.nextElementSibling?.textContent ?? "";
}

test("operator_health_shows_runner_capacity_queue_and_failing_boxes", async () => {
  const fake = operatorFake();
  fake.platformHealth = { ...fake.platformHealth, runners: { capacity: 8, busy: 3 }, failing_boxes: 2, queue_depth: 4, queue_oldest_wait_s: 95, purges_overdue: 1 };
  await renderSignedIn(fake, () => <PlatformHealth />);

  expect(await screen.findByRole("heading", { name: "Server", level: 1 })).toBeVisible();
  await screen.findByRole("region", { name: "Runners" });
  expect(fact("Runners", "Box capacity")).toBe("8");
  expect(fact("Runners", "Boxes running")).toBe("3");
  expect(fact("Runners", "Failing boxes")).toBe("2");
  expect(fact("Run queue", "Runs waiting")).toBe("4");
  expect(fact("Run queue", "Oldest wait")).toBe("95 seconds");
  expect(fact("Housekeeping", "Overdue file purges")).toBe("1");
  // The installation-wide egress note (ruling R30) is a warning in words, never a bare code.
  const warnings = screen.getByRole("list", { name: "Needs attention" });
  expect(warnings).toHaveTextContent("Some egress allowlist entries are reachable from every workspace.");
  expect(warnings).not.toHaveTextContent("health.");
  // A warning is drawn in the warning tone, not the danger one (feedback states, F-047).
  expect(warnings.closest("section")).toHaveAttribute("data-tone", "warning");
  // The isolation check is offered, and not run on arrival: it starts containers.
  expect(screen.getByRole("button", { name: "Run the check" })).toBeVisible();
  expect(fake.requestsTo("/v1/setup/runner-check")).toEqual([]);
});

test("a part nobody reported reads Not reported, never zero", async () => {
  const fake = operatorFake();
  fake.platformHealth = { ...fake.platformHealth, runners: {}, failing_boxes: null, queue_depth: null, queue_oldest_wait_s: null, purges_overdue: null, warnings: [] };
  await renderSignedIn(fake, () => <PlatformHealth />);

  await screen.findByRole("region", { name: "Runners" });
  for (const [card, label] of [
    ["Runners", "Box capacity"],
    ["Runners", "Boxes running"],
    ["Runners", "Failing boxes"],
    ["Run queue", "Runs waiting"],
    ["Run queue", "Oldest wait"],
    ["Housekeeping", "Overdue file purges"],
  ] as const) {
    expect(fact(card, label), `${card} / ${label}`).toBe("Not reported");
  }
  // Sign-up keys are always reported (M3 answers a number), so a real 0 is still 0.
  expect(fact("Housekeeping", "Sign-up keys waiting over 5 minutes")).toBe("0");
  expect(screen.queryByRole("list", { name: "Needs attention" })).toBeNull();
});

test("an empty queue has nothing waiting, which is not the same as not reported", async () => {
  const fake = operatorFake();
  fake.platformHealth = { ...fake.platformHealth, queue_depth: 0, queue_oldest_wait_s: null };
  await renderSignedIn(fake, () => <PlatformHealth />);

  await screen.findByRole("region", { name: "Run queue" });
  expect(fact("Run queue", "Runs waiting")).toBe("0");
  expect(fact("Run queue", "Oldest wait")).toBe("Nothing waiting");
});

test("a refused report is shown by its key, and checking again reads it afresh", async () => {
  const fake = operatorFake();
  fake.failNext("GET", "/v1/operator/health", 503, "platform.unavailable");
  await renderSignedIn(fake, () => <PlatformHealth />);

  expect(await screen.findByRole("alert")).toHaveTextContent("The service is not available right now.");
  expect(screen.queryByRole("region", { name: "Runners" })).toBeNull();

  await userEvent.setup().click(screen.getByRole("button", { name: "Check again" }));
  expect(await screen.findByRole("region", { name: "Runners" })).toBeVisible();
  expect(screen.queryByText("The service is not available right now.", { exact: false })).toBeNull();
});

test("a warning this screen has no words for is named by its code, not dropped", async () => {
  const fake = operatorFake();
  fake.platformHealth = { ...fake.platformHealth, warnings: ["health.something_new"] };
  await renderSignedIn(fake, () => <PlatformHealth />);

  expect(await screen.findByRole("list", { name: "Needs attention" })).toHaveTextContent("health.something_new");
});

test("waits read in seconds, then minutes, then hours", () => {
  expect(waitText(1, "en")).toBe("1 second");
  expect(waitText(119.4, "en")).toBe("119 seconds");
  expect(waitText(600, "en")).toBe("10 minutes");
  expect(waitText(5400, "es")).toBe("90 minutos");
  expect(waitText(9000, "en")).toBe("2.5 hours");
});
