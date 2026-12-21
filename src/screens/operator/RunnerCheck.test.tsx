// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The operator console's isolation check (P2-9b), on Platform health only (oaf-ui#109): the same `runRunnerCheck` setup step 6 runs,
 * offered after the install so a change to the Docker host can be checked without reinstalling.
 */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import PlatformHealth from "./PlatformHealth";

/** The badge, not the screen reader's line that says the same words. */
const BADGE_ONLY = { ignore: "[data-testid=runner-check-said], script, style" };

/** An operator whose second factor is recent, on an installation whose setup is finished. */
function operatorFake(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true };
  fake.stepUpDone = true;
  return fake;
}

test("nothing is checked until the operator asks, because the check starts containers", async () => {
  const fake = operatorFake();
  await renderSignedIn(fake, () => <PlatformHealth />);

  expect(await screen.findByRole("heading", { name: "Isolation check", level: 2 })).toBeVisible();
  expect(screen.getByText("This check has not run since you opened this page.")).toBeVisible();
  expect(fake.requestsTo("/v1/setup/runner-check", "POST")).toHaveLength(0);
});

test("a host where isolation works says so", async () => {
  const fake = operatorFake();
  await renderSignedIn(fake, () => <PlatformHealth />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Run the check" }));

  expect(await screen.findByText("Isolation works.", BADGE_ONLY)).toBeVisible();
  expect(screen.queryByRole("list", { name: "What needs fixing" })).toBeNull();
  expect(screen.getByRole("button", { name: "Run the check again" })).toBeVisible();
  // Said once, as it arrives (feedback states, F-015).
  expect(screen.getByTestId("runner-check-said")).toHaveTextContent("Isolation works.");
  expect(screen.getByTestId("runner-check-said")).toHaveAttribute("role", "status");
});

test("while the check runs its button is busy, focus stays on it, and the section shows the activity bar", async () => {
  const fake = operatorFake();
  // Hold the check's answer until the busy look has been looked at.
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const real = fake.fetch;
  Object.defineProperty(fake, "fetch", {
    value: async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input instanceof Request ? input.url : input).endsWith("/v1/setup/runner-check")) await held;
      return real(input, init);
    },
  });
  await renderSignedIn(fake, () => <PlatformHealth />);
  const user = userEvent.setup();

  const button = await screen.findByRole("button", { name: "Run the check" });
  await user.click(button);
  // Busy at once, before the service answers: aria-busy, not disabled, so focus is not lost.
  expect(button).toHaveAttribute("aria-busy", "true");
  expect(button).not.toBeDisabled();
  expect(button.closest("section")?.querySelector("[data-loading-bar]")).not.toBeNull();
  release();
  expect(await screen.findByText("Isolation works.", BADGE_ONLY)).toBeVisible();
  expect(button).not.toHaveAttribute("aria-busy");
});

test("operator_runner_check_names_each_problem_and_changes_no_setup_step", async () => {
  const fake = operatorFake();
  fake.runnerProblems = ["isolated_network_unavailable"];
  const before = { ...fake.setupSteps };
  await renderSignedIn(fake, () => <PlatformHealth />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Run the check" }));

  expect(await screen.findByRole("list", { name: "What needs fixing" })).toHaveTextContent(
    "This host cannot create isolated box networks; add the firewall rule from the install guide.",
  );
  // After setup, the latest check records nothing (phase 2 plan ruling G22): a failing check here
  // must not reopen a step on an installation that is already set up and running.
  expect(fake.setupSteps).toEqual(before);
  expect(fake.requestsTo("/v1/setup", "GET")).toHaveLength(0);
});

test("a runner that cannot be asked is said plainly, and nothing is claimed about isolation", async () => {
  const fake = operatorFake();
  fake.runnerUnavailable = true;
  await renderSignedIn(fake, () => <PlatformHealth />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Run the check" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("The service is not available right now.");
  expect(screen.queryByText("Isolation works.")).toBeNull();
  expect(screen.queryByRole("list", { name: "What needs fixing" })).toBeNull();
});

test("a pass after a failure replaces it rather than being shown beside it", async () => {
  const fake = operatorFake();
  fake.runnerProblems = ["box_image_missing"];
  await renderSignedIn(fake, () => <PlatformHealth />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("button", { name: "Run the check" }));
  expect(await screen.findByRole("list", { name: "What needs fixing" })).toBeVisible();

  fake.runnerProblems = [];
  await user.click(screen.getByRole("button", { name: "Run the check again" }));

  expect(await screen.findByText("Isolation works.", BADGE_ONLY)).toBeVisible();
  expect(screen.queryByRole("list", { name: "What needs fixing" })).toBeNull();
  expect(fake.requestsTo("/v1/setup/runner-check", "POST")).toHaveLength(2);
});
