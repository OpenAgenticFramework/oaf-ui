// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The M05 feedback pieces: how an action came out, a part that could not be read, why a control is not offered. */
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { BlockedNote, ReadFailed, ResultLine } from "./parts";

const i18n = createI18n("en");
const wrap = (node: ReactNode) => render(<I18nextProvider i18n={i18n}>{node}</I18nextProvider>);

test("a success is said in the success look: a polite status, its check drawn in the success colour", () => {
  wrap(<ResultLine text="Saved the key." />);
  const line = screen.getByRole("status");
  expect(line).toHaveTextContent("Saved the key.");
  expect(line).toHaveAttribute("data-result", "success");
  const check = line.querySelector("svg")!;
  expect(check).toHaveClass("fb-draw", "text-success");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("nothing to say keeps the status mounted and empty, so the next result is announced", () => {
  wrap(<ResultLine text="" />);
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

test("a warning tilts its triangle once in the warning colour, still a polite status", () => {
  wrap(<ResultLine tone="warning" text="Added, but the key was refused." />);
  const line = screen.getByRole("status");
  expect(line).toHaveAttribute("data-result", "warning");
  expect(line.querySelector("svg")).toHaveClass("fb-tilt-once", "text-warning");
});

test("a failure is an alert in the danger look, and the status stays empty", () => {
  wrap(<ResultLine tone="danger" text="Router did not accept its stored key." />);
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("Router did not accept its stored key.");
  expect(alert).toHaveClass("text-danger");
  expect(alert.querySelector("svg")).toHaveClass("fb-pop");
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

test("an action under way turns the activity spinner beside its gerund", () => {
  wrap(<ResultLine tone="activity" text="Testing" />);
  const line = screen.getByRole("status");
  expect(line).toHaveAttribute("data-result", "activity");
  expect(line.querySelector("svg")).toHaveClass("fb-spin", "text-activity");
});

test("a part that could not be read says so as an alert, with Try again", async () => {
  const retry = vi.fn();
  wrap(<ReadFailed text="The list could not be read." onRetry={retry} />);
  expect(screen.getByRole("alert")).toHaveTextContent("The list could not be read.");
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});

test("why a control is not offered: a lock in the blocked tone beside the reason, not an alert", () => {
  const { container } = wrap(<BlockedNote>Only the secret's creator can choose who may use it.</BlockedNote>);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(container.querySelector("[data-blocked-note] svg")).toHaveClass("text-blocked");
  expect(screen.getByText("Only the secret's creator can choose who may use it.")).toBeVisible();
});
