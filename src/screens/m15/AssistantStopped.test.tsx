// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import { expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { AssistantStopped } from "./AssistantStopped";

const unknownFailure = { error: { code: "x.y", message: "x", message_key: "x.no_words_here", details: {}, request_id: "run_1" } };

test("with no Try again offered, an unknown failure tells the caller's way on (the wizard's Start again), never Try again", () => {
  render(
    <I18nextProvider i18n={createI18n("en")}>
      <AssistantStopped end={{ ended: true, failure: unknownFailure }} onNew={vi.fn()} newLabel="Start again" nextStep="restart" />
    </I18nextProvider>,
  );
  expect(screen.getByTestId("unknown-error-next")).toHaveTextContent(/^Choose Start again\./);
  expect(screen.getByRole("alert")).not.toHaveTextContent(/Try again/);
  expect(screen.getByRole("button", { name: "Start again" })).toBeVisible();
  expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
});
