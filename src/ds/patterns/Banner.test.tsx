// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { TechnicalLevelContext, type TechnicalLevel } from "../technicalLevel";
import { ApiErrorBanner } from "./ApiErrorMessage";
import { Banner } from "./Banner";

const i18n = createI18n("en");

function wrap(node: ReactNode, level: TechnicalLevel = "non-technical") {
  return (
    <I18nextProvider i18n={i18n}>
      <TechnicalLevelContext.Provider value={level}>{node}</TechnicalLevelContext.Provider>
    </I18nextProvider>
  );
}

const failed = (
  <Banner tone="danger" urgent title="The model provider could not be reached." actions={<button type="button">Try again</button>} technical={<pre>code provider.unreachable</pre>}>
    <p>Try again with the same input.</p>
  </Banner>
);

test("test_banner_has_title_next_step_actions_and_folded_technical_details", () => {
  render(wrap(failed));
  const banner = screen.getByRole("alert");
  expect(banner).toHaveAttribute("data-tone", "danger");
  expect(banner).toHaveTextContent("The model provider could not be reached.");
  expect(banner).toHaveTextContent("Try again with the same input.");
  expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  const details = screen.getByTestId("banner-technical");
  expect(details).not.toHaveAttribute("open");
  expect(details.querySelector("summary")).toHaveTextContent("Show technical details");
});

test("test_banner_technical_details_open_by_default_at_the_technical_level", () => {
  const { rerender } = render(wrap(failed, "non-technical"));
  expect(screen.getByTestId("banner-technical")).not.toHaveAttribute("open");
  // The profile's level arrives after the page mounted.
  rerender(wrap(failed, "technical"));
  const details = screen.getByTestId("banner-technical");
  expect(details).toHaveAttribute("open");
  expect(details.querySelector("summary")).toHaveTextContent("Technical details");
});

test("test_banner_is_a_status_unless_work_is_blocked_and_never_colour_alone", () => {
  render(wrap(<Banner title="You are offline.">Changes are kept here and saved when you are back.</Banner>));
  const banner = screen.getByRole("status");
  expect(banner).toHaveAttribute("data-tone", "info");
  expect(banner.querySelector("svg")).not.toBeNull();
  expect(screen.queryByTestId("banner-technical")).toBeNull();
});

test("test_api_error_banner_shows_the_message_the_next_step_and_the_reference_as_technical_detail", async () => {
  const user = userEvent.setup();
  render(wrap(<ApiErrorBanner error={{ error: { code: "auth.forbidden", message: "x", message_key: "errors.auth.forbidden", details: {}, request_id: "req_42" } }} />));
  const banner = screen.getByRole("alert");
  expect(banner.querySelector("p.font-semibold")?.textContent).toBe(i18n.t("errors.auth.forbidden"));
  expect(banner).toHaveTextContent(i18n.t("ds.banner.next_step"));
  expect(screen.getByRole("button", { name: "Copy report" })).toBeVisible();
  const details = screen.getByTestId("banner-technical");
  expect(details).not.toHaveAttribute("open");
  await user.click(screen.getByText("Show technical details"));
  expect(details).toHaveAttribute("open");
  expect(details).toHaveTextContent(/code\s+auth\.forbidden/);
  expect(details).toHaveTextContent(/reference\s+req_42/);
});
