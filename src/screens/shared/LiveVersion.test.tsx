// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import type { ApiErrorBody } from "../../api/errors";
import { createI18n } from "../../i18n";
import { LiveVersionAction } from "./LiveVersion";

const i18n = createI18n("en");
const wrap = (node: ReactNode) => <I18nextProvider i18n={i18n}>{node}</I18nextProvider>;

test("Reconnect is busy while it runs, then says it is done in the success look", async () => {
  const user = userEvent.setup();
  let finish: (refused: ApiErrorBody | null) => void = () => {};
  const rollback = () => new Promise<ApiErrorBody | null>((resolve) => (finish = resolve));
  render(wrap(<LiveVersionAction version={2} isLive rollback={rollback} />));
  await user.click(screen.getByRole("button", { name: "Reconnect entry points" }));
  const button = screen.getByRole("button", { name: /Connecting/ });
  expect(button).toHaveAttribute("aria-busy", "true");
  expect(button).not.toBeDisabled();

  finish(null);
  const done = await screen.findByRole("status");
  expect(done.querySelector("[data-draw-icon].text-success")).not.toBeNull();
  expect(screen.getByRole("button", { name: "Reconnect entry points" })).not.toHaveAttribute("aria-busy");
});
