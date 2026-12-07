// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { I18nextProvider } from "react-i18next";
import { afterEach, expect, test, vi } from "vitest";
import { createI18n, type Language } from "../../i18n";
import { CATALOGUE_V1, sampleDraft } from "./fixtures";
import type { GraphProblem } from "./graph";
import { OutlineDisclosure } from "./OutlineDisclosure";

afterEach(() => vi.restoreAllMocks());

const NO_TRIGGER: GraphProblem = { code: "workflow.graph_invalid", reason: "no_entry_trigger", node_id: null, message_key: "graph.no_entry_trigger" };
const ON_A_STEP: GraphProblem = { code: "workflow.graph_invalid", reason: "settings_invalid", node_id: "urgent", message_key: "graph.settings_invalid" };

function draw(problems: GraphProblem[] = [], lang: Language = "en") {
  return render(
    <I18nextProvider i18n={createI18n(lang)}>
      <button type="button">before</button>
      <OutlineDisclosure graph={sampleDraft()} kinds={CATALOGUE_V1} mode="edit" onChange={() => {}} onOpen={() => {}} problems={problems} label="Flow" />
      <button type="button">after</button>
    </I18nextProvider>,
  );
}
const list = () => screen.queryByRole("region", { name: "Outline of Flow" });
const SHOW = { name: "Show steps as a list" };
const HIDE = { name: "Hide the list of steps" };

test("closed, one button stands for the outline and nothing in it takes focus; the keyboard opens and closes it", async () => {
  const user = userEvent.setup();
  draw();
  expect(list()).toBeNull();
  screen.getByRole("button", { name: "before" }).focus();
  await user.keyboard("{Tab}");
  const button = screen.getByRole("button", SHOW);
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute("aria-expanded", "false");
  await user.keyboard("{Tab}");
  expect(screen.getByRole("button", { name: "after" })).toHaveFocus();

  await user.keyboard("{Shift>}{Tab}{/Shift}{Enter}");
  expect(screen.getByRole("button", HIDE)).toHaveFocus();
  expect(screen.getByRole("button", HIDE)).toHaveAttribute("aria-expanded", "true");
  const outline = list()!;
  expect(outline).toBeVisible();
  expect(document.getElementById(screen.getByRole("button", HIDE).getAttribute("aria-controls")!)).toContainElement(outline);
  await user.keyboard("{Tab}");
  expect(outline).toContainElement(document.activeElement as HTMLElement);

  await user.click(screen.getByRole("button", HIDE));
  expect(list()).toBeNull();
});

test("the choice is remembered in the browser, either way", async () => {
  const user = userEvent.setup();
  draw();
  await user.click(screen.getByRole("button", SHOW));
  cleanup();
  draw();
  expect(list()).toBeVisible();
  await user.click(screen.getByRole("button", HIDE));
  cleanup();
  draw();
  expect(list()).toBeNull();
});

test("a browser that refuses storage still opens and closes it, and the choice holds while the page is open", async () => {
  const user = userEvent.setup();
  const refuse = () => {
    throw new DOMException("denied", "SecurityError");
  };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
  const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
  draw();
  await user.click(screen.getByRole("button", SHOW));
  expect(set).toHaveBeenCalled();
  expect(list()).toBeVisible();
  cleanup();
  draw();
  expect(list()).toBeVisible();
  // Storage back: the next choice is kept there and is the one that counts.
  vi.restoreAllMocks();
  await user.click(screen.getByRole("button", HIDE));
  cleanup();
  draw();
  expect(list()).toBeNull();
});

test("a problem no step owns stays on show while closed, and shows once when open; a step's own is in the list", async () => {
  const user = userEvent.setup();
  const gone: GraphProblem = { ...ON_A_STEP, node_id: "not_in_the_graph" };
  draw([NO_TRIGGER, gone]);
  expect(screen.getAllByText("The workflow needs a trigger to start it.")).toHaveLength(1);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  await user.click(screen.getByRole("button", SHOW));
  expect(screen.getAllByText("The workflow needs a trigger to start it.")).toHaveLength(1);
  cleanup();

  localStorage.clear();
  draw([ON_A_STEP]);
  expect(screen.queryAllByRole("listitem")).toHaveLength(0);
});

test("it passes axe closed and open, and reads in Spanish", async () => {
  const user = userEvent.setup();
  const { container } = draw([NO_TRIGGER], "es");
  const options = { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } };
  expect((await axe.run(container, options)).violations).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Mostrar los pasos como lista" }));
  expect(screen.getByRole("region", { name: "Esquema de Flow" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Ocultar la lista de pasos" })).toHaveAttribute("aria-expanded", "true");
  expect((await axe.run(container, options)).violations).toEqual([]);
});
