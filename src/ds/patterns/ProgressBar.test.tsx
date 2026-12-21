// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { ProgressBar } from "./ProgressBar";

const i18n = createI18n("en");
// The progress words come with ds-notices' catalogue change; until then the test brings them.
i18n.addResourceBundle(
  "en",
  "translation",
  { ds: { progress: { step: "Step {current} of {total}", step_percent: "Step {current} of {total} · {percent} %", percent: "{percent} %", done: "Finished" } } },
  true,
  false,
);
const wrap = (node: ReactNode) => <I18nextProvider i18n={i18n}>{node}</I18nextProvider>;
const fill = () => document.querySelector<HTMLElement>("[data-progress-fill]")!;

test("test_progress_bar_is_a_progressbar_with_value_and_words", () => {
  render(wrap(<ProgressBar label="Migrating" value={0.62} step={3} total={4} />));
  const bar = screen.getByRole("progressbar", { name: "Migrating" });
  expect(bar).toHaveAttribute("aria-valuenow", "62");
  expect(bar).toHaveAttribute("aria-valuemin", "0");
  expect(bar).toHaveAttribute("aria-valuemax", "100");
  expect(bar).toHaveAttribute("aria-valuetext", "Step 3 of 4 · 62 %");
  expect(screen.getByText("Step 3 of 4 · 62 %")).toBeInTheDocument();
  expect(fill().style.transform).toBe("scaleX(0.62)");
  expect(fill()).toHaveClass("bg-activity", "fb-sheen", "duration-draw", "origin-left");
});

test("test_progress_bar_announces_steps_not_percents", async () => {
  const { rerender } = render(wrap(<ProgressBar label="Migrating" value={0.1} step={1} total={4} />));
  const status = screen.getByRole("status");
  // Mounted empty, then filled, so the first step is announced.
  expect(status).toBeEmptyDOMElement();
  await waitFor(() => expect(status).toHaveTextContent("Step 1 of 4"));
  rerender(wrap(<ProgressBar label="Migrating" value={0.2} step={1} total={4} />));
  expect(status).toHaveTextContent("Step 1 of 4");
  expect(status).not.toHaveTextContent("20");
  rerender(wrap(<ProgressBar label="Migrating" value={0.5} step={2} total={4} />));
  expect(status).toHaveTextContent("Step 2 of 4");
});

test("test_progress_bar_announces_the_end_once_and_stops_the_sheen", async () => {
  const { rerender } = render(wrap(<ProgressBar label="Migrating" value={0.9} step={4} total={4} />));
  rerender(wrap(<ProgressBar label="Migrating" value={1} step={4} total={4} doneLabel="Copy migrated" />));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Copy migrated"));
  expect(fill()).not.toHaveClass("fb-sheen");
});

test("test_progress_bar_without_steps_says_the_percent_and_clamps", async () => {
  render(wrap(<ProgressBar label="Uploading" value={1.7} />));
  const bar = screen.getByRole("progressbar", { name: "Uploading" });
  expect(bar).toHaveAttribute("aria-valuenow", "100");
  expect(bar).toHaveAttribute("aria-valuetext", "100 %");
  expect(fill().style.transform).toBe("scaleX(1)");
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Finished"));
});

test("test_progress_bar_without_steps_is_silent_until_the_end", async () => {
  render(wrap(<ProgressBar label="Uploading" value={0.4} />));
  await new Promise((r) => setTimeout(r, 10));
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
