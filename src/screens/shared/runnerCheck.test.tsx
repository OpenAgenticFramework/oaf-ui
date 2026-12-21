// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { uiError } from "../../api/errors";
import { createI18n } from "../../i18n";
import { RunnerCheckResult, type RunnerCheckReport } from "./runnerCheck";

const i18n = createI18n("en");
const wrap = (node: ReactNode) => <I18nextProvider i18n={i18n}>{node}</I18nextProvider>;
const passed = { ok: true, problems: [] } as unknown as RunnerCheckReport;

test("while the check runs the wait is drawn: the activity bar and Checking, in a busy polite status", () => {
  render(wrap(<RunnerCheckResult report={null} error={null} busy />));
  const status = screen.getByRole("status");
  expect(status).toHaveAttribute("aria-busy", "true");
  expect(status).toHaveTextContent("Checking");
  expect(status.querySelector("[data-loading-bar]")).not.toBeNull();
  expect(status.querySelector(".fb-spin")).not.toBeNull();
});

test("the result arrives in the same status, which stayed mounted, so it is said", () => {
  const view = render(wrap(<RunnerCheckResult report={null} error={null} busy />));
  const status = screen.getByRole("status");
  view.rerender(wrap(<RunnerCheckResult report={passed} error={null} />));
  expect(screen.getByRole("status")).toBe(status);
  expect(status).not.toHaveAttribute("aria-busy");
  expect(status).toHaveTextContent("Isolation works.");
});

test("a check that could not be made is an alert of its own, outside the status", () => {
  render(wrap(<RunnerCheckResult report={null} error={uiError("ui.network_unreachable")} />));
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(screen.getByRole("alert")).toBeVisible();
});
