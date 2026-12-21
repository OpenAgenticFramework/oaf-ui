// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The workflow draft's save line wears the autosave look (feedback states, saving A). */
import { act, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, test } from "vitest";
import { reportReadFailure, resetNetworkStatus } from "../../api/networkStatus";
import { createI18n } from "../../i18n";
import { SaveStatus } from "./SaveStatus";

const i18n = createI18n("en");
const wrap = (node: ReactNode) => <I18nextProvider i18n={i18n}>{node}</I18nextProvider>;
const line = () => screen.getByRole("status");
const view = (status: string, error: string | null = null) => wrap(<SaveStatus status={status} error={error} onReload={() => {}} />);

afterEach(() => act(() => resetNetworkStatus()));

test("saving is the activity tone with a turning spinner and moving dots", () => {
  render(view("saving"));
  expect(line()).toHaveClass("text-activity");
  expect(line()).toHaveTextContent("Saving");
  expect(line().querySelector("svg")).toHaveClass("fb-spin");
  expect(line().querySelector("[data-thinking-dots]")).not.toBeNull();
});

test("saved after a save seen here is green and draws its check once; a page that opens saved stays still", () => {
  const { rerender, unmount } = render(view("saving"));
  rerender(view("saved"));
  expect(line()).toHaveClass("text-success");
  expect(line()).toHaveTextContent("All changes saved");
  expect(line().querySelector("[data-draw-icon]")).toHaveClass("fb-draw");
  unmount();
  render(view("saved"));
  expect(line()).toHaveClass("text-success");
  expect(line().querySelector("[data-draw-icon]")).toBeNull();
});

test("without a connection an unsaved draft says it is offline, in the offline tone", () => {
  act(() => reportReadFailure());
  render(view("saving"));
  expect(screen.getByTestId("save-status")).toHaveAttribute("data-look", "offline");
  expect(line()).toHaveClass("text-offline");
  expect(line()).toHaveTextContent("You're offline");
  expect(line().querySelector(".fb-spin")).toBeNull();
});

test("an error says why with its icon, and a stale draft offers the newest version", () => {
  render(view("error", "workflow.stale_draft"));
  expect(line().querySelector("svg")).toHaveClass("text-danger");
  expect(screen.getByRole("button", { name: "Load the newest version" })).toBeVisible();
});
