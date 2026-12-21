// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { ShellRoutes } from "../../App";
import { FakeApi } from "../../api/fake";
import { i18n, type Language } from "../../i18n";
import { navItems } from "../../shell/nav";
import { renderSignedIn } from "../harness";
import { TelegramSettings } from "./TelegramSettings";

const TELEGRAM = "/v1/operator/notifications/telegram";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

function operatorFake(language: Language = "en"): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, is_operator: true, language };
  fake.stepUpDone = true;
  return fake;
}

test("operator_sets_the_telegram_bot", async () => {
  const fake = operatorFake();
  await renderSignedIn(fake, () => <TelegramSettings />);
  const user = userEvent.setup();
  const token = await screen.findByLabelText("Bot token");
  await user.type(token, "123:telegram-secret");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Saved and checked.");
  expect(screen.getByTestId("telegram-bot")).toHaveTextContent("The bot is @oaf_alerts_bot.");
  expect(token).toHaveValue("");
  expect(fake.requestsTo(TELEGRAM, "PUT").map((r) => r.body)).toEqual([{ bot_token: "123:telegram-secret" }]);
});

test.each([
  ["en", "Telegram is not available yet. Approvals and form requests go out by email, and through Mattermost where a workspace has connected it."],
  ["es", "Telegram todavía no está disponible. Las aprobaciones y los formularios se envían por correo, y por Mattermost donde un espacio de trabajo lo haya conectado."],
] as const)("operator_notifications_says_telegram_is_not_available_and_calls_nothing_%s", async (lang, text) => {
  await i18n.changeLanguage(lang);
  const fake = operatorFake(lang);
  await renderSignedIn(fake, () => <ShellRoutes path="/operator/notifications" />);
  expect(await screen.findByText(text)).toBeVisible();
  // In the blocked look (feedback states, F-091).
  expect(screen.getByTestId("telegram-unavailable")).toHaveAttribute("data-tone", "blocked");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(fake.requests.filter((r) => r.path.includes("telegram"))).toEqual([]);
});

test("no_menu_entry_leads_to_telegram_settings", () => {
  const paths = navItems(true, true).map((item) => item.path);
  expect(paths).toContain("/operator/health");
  expect(paths).not.toContain("/operator/notifications");
});

test("my_notifications_and_workspace_notifications_do_not_offer_telegram", async () => {
  const fake = operatorFake();
  // Configured, so only the screens' own choice can be what leaves it out.
  fake.notifications.configureTelegram("oaf_alerts_bot");
  fake.notifications.configureMattermost("https://chat.example.com");
  const mine = await renderSignedIn(fake, () => <ShellRoutes path="/account/notifications" />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("combobox", { name: "Where" }));
  expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Mattermost"]);
  expect(document.body.textContent).not.toMatch(/telegram/i);
  mine.unmount();

  await renderSignedIn(fake, () => <ShellRoutes path="/settings/notifications" />);
  expect(await screen.findByLabelText("Server address")).toBeVisible();
  expect(document.body.textContent).not.toMatch(/telegram/i);
});
