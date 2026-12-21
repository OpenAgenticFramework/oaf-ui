// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { EditLockBanner } from "./EditLockBanner";

test("the edit lock is in the blocked tone: amber stripe, a lock that settles once, still a polite status", () => {
  render(
    <I18nextProvider i18n={createI18n("en")}>
      <EditLockBanner holder="Ana" canTakeOver onTakeOver={() => {}} />
    </I18nextProvider>,
  );
  const banner = screen.getByRole("status");
  expect(banner).toHaveAttribute("data-tone", "blocked");
  expect(banner).toHaveClass("oaf-notice", "bg-blocked-bg");
  expect(banner.className).not.toContain("waiting_for_person");
  expect(banner.querySelector("svg")).toHaveClass("lucide-lock", "text-blocked", "fb-settle");
  expect(screen.getByRole("button", { name: "Take over editing" })).toBeVisible();
});
