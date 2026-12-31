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
import { MoveToCurrentHint } from "./MigrateVersionAction";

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

test("an agent's Reconnect says what it does, before it is pressed, in the agent's words", () => {
  render(wrap(<LiveVersionAction version={3} isLive rollback={async () => null} />));
  const button = screen.getByRole("button", { name: "Reconnect entry points" });
  const hint = screen.getByText("Points its webhooks, schedules and other triggers at version 3, the live one, again. The draft and runs in progress don't change.");
  expect(hint).toBeVisible();
  expect(button).toHaveAccessibleDescription(hint.textContent ?? "");
  // The workflow's words (its triggers) are not the agent's.
  expect(screen.queryByText(/Points the triggers at version/)).toBeNull();
});

test("a workflow's Reconnect keeps its own words and line", () => {
  render(wrap(<LiveVersionAction version={3} isLive rollback={async () => null} triggers />));
  expect(screen.getByRole("button", { name: "Reconnect triggers" })).toHaveAccessibleDescription(/^Points the triggers at version 3, the live one, again\./);
  expect(screen.queryByText(/Points its webhooks/)).toBeNull();
});

test("the agent's Reconnect line is in Spanish too", async () => {
  const es = createI18n("es");
  render(
    <I18nextProvider i18n={es}>
      <LiveVersionAction version={3} isLive rollback={async () => null} />
    </I18nextProvider>,
  );
  expect(await screen.findByText(/^Vuelve a apuntar sus webhooks, programaciones y demás disparadores a la versión 3, la activa\./)).toBeVisible();
});

test("the Move to the current release line is in Spanish too, with the platform tools and the tests", async () => {
  const es = createI18n("es");
  render(
    <I18nextProvider i18n={es}>
      <MoveToCurrentHint target="agent:agt_1" />
    </I18nextProvider>,
  );
  const line = await screen.findByText(/^Pasar a la versión actual crea una versión nueva a partir de la que elijas/);
  expect(line).toHaveTextContent("con el motor y las herramientas de la plataforma que este servidor usa ahora, y la activa cuando pasan sus pruebas.");
  expect(line).toHaveTextContent("Úsalo después de actualizar el servidor; la versión elegida no cambia.");
});
