// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { FAKE_STEP_UP_CODE, FakeApi } from "../../api/fake";
import { RELOAD_KEY } from "../../lazyRoute";
import { renderSignedIn } from "../harness";
import SetupWizard from "./SetupWizard";

// The QR file failing to load, as it does when a deploy replaced the chunk under an open tab.
vi.mock("./QrCode", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

test("when the QR code cannot be loaded, the key and the code field still enrol", async () => {
  window.sessionStorage.removeItem(RELOAD_KEY);
  const fake = new FakeApi();
  fake.openFirstRun({ through: 1 });
  fake.me = { ...fake.me, is_operator: true, two_factor_enrolled: false };
  fake.setupSteps[1] = "done";
  fake.refreshCookie = true;
  await renderSignedIn(fake, () => <SetupWizard />);
  const user = userEvent.setup();

  expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeVisible();
  await user.type(screen.getByLabelText("Code from the app"), FAKE_STEP_UP_CODE);
  await user.click(screen.getByRole("button", { name: "Confirm and continue" }));
  await waitFor(() => expect(fake.setupSteps[2]).toBe("done"));
  expect(screen.queryByRole("img", { name: "QR code for your authenticator app" })).toBeNull();
  // No reload was attempted: the reload-once recovery records itself before it reloads.
  expect(window.sessionStorage.getItem(RELOAD_KEY)).toBeNull();
});
