// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { Button } from "./button";
import { ChoiceCard, ReadOnlyChoice } from "./choiceCard";
import { CreateDialog } from "./dialog";
import { Field } from "./form";
import { Input } from "./input";

function Group() {
  const [way, setWay] = useState("a");
  return (
    <fieldset>
      <legend>How to start</legend>
      <ChoiceCard name="way" checked={way === "a"} title="With the assistant" description="It builds it." onChange={() => setWay("a")} />
      <ChoiceCard name="way" checked={way === "b"} title="Blank" description="Empty." onChange={() => setWay("b")} />
      <ChoiceCard name="way" checked={way === "c"} disabled title="From a template" description="Ask for permission." onChange={() => setWay("c")} />
    </fieldset>
  );
}

describe("ChoiceCard", () => {
  test("a lead picture sits before the title and leaves the name and description alone", () => {
    render(
      <ChoiceCard name="t" checked={false} title="SEO check" description="Reads your pages." lead={<span aria-hidden="true" data-testid="lead" />} onChange={() => undefined} />,
    );
    const radio = screen.getByRole("radio", { name: "SEO check" });
    expect(radio).toHaveAccessibleDescription("Reads your pages.");
    const lead = screen.getByTestId("lead");
    expect(radio.compareDocumentPosition(lead) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lead.compareDocumentPosition(screen.getByText("SEO check")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test("named by its title, described by its line; a disabled one says why", async () => {
    render(<Group />);
    const assistant = screen.getByRole("radio", { name: "With the assistant" });
    expect(assistant).toBeChecked();
    expect(assistant).toHaveAccessibleDescription("It builds it.");
    const template = screen.getByRole("radio", { name: "From a template" });
    expect(template).toBeDisabled();
    expect(template).toHaveAccessibleDescription("Ask for permission.");
    await userEvent.click(screen.getByText("Empty."));
    expect(screen.getByRole("radio", { name: "Blank" })).toBeChecked();
    expect(assistant).not.toBeChecked();
  });

  test("a native radio group: the arrows move and pick, skipping the disabled one", async () => {
    render(<Group />);
    screen.getByRole("radio", { name: "With the assistant" }).focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByRole("radio", { name: "Blank" })).toBeChecked();
  });
});

describe("ReadOnlyChoice", () => {
  test("the current choice as text in the full-contrast ink, never a disabled radio; the reason describes the group", () => {
    render(
      <ReadOnlyChoice legend="Which websites may agents open?" reason="Only an admin can change this.">
        <ChoiceCard readOnly title="No websites" description="Agents open no sites." />
      </ReadOnlyChoice>,
    );
    const group = screen.getByRole("group", { name: "Which websites may agents open?" });
    expect(group).toHaveAccessibleDescription("Only an admin can change this.");
    expect(screen.queryByRole("radio")).toBeNull();
    const title = screen.getByText("No websites");
    expect(title).toHaveClass("text-fg");
    expect(title).not.toHaveClass("text-fg-disabled");
    const card = title.closest("[data-readonly]");
    expect(card).not.toHaveClass("bg-disabled");
    expect(card).not.toHaveClass("cursor-not-allowed");
    expect(screen.getByText("Agents open no sites.")).toHaveClass("text-fg-muted");
  });

  test("nothing inside a read-only group can be focused or operated, and the question sits one gap above the card", () => {
    render(
      <ReadOnlyChoice legend="Which websites may agents open?" reason="Only an admin can change this.">
        <ChoiceCard readOnly title="Blank" description="Empty." side={<span>Current</span>} />
      </ReadOnlyChoice>,
    );
    const group = screen.getByRole("group", { name: "Which websites may agents open?" });
    expect(group.querySelectorAll("input, button, select, textarea, a[href], [tabindex]")).toHaveLength(0);
    // The group's own gap spaces the question, the card and the reason evenly: no extra margin under the question.
    expect(screen.getByText("Which websites may agents open?").className).not.toMatch(/\bm[by]-/);
  });
});

describe("CreateDialog", () => {
  function renderDialog(props: { busy?: boolean; onClose?: () => void; onSubmit?: () => void } = {}) {
    const onClose = props.onClose ?? vi.fn();
    const onSubmit = props.onSubmit ?? vi.fn();
    render(
      <I18nextProvider i18n={createI18n("en")}>
        <CreateDialog
          title="New agent"
          description="Name it."
          bodyLabel="New agent"
          bodyTestId="body"
          busy={props.busy}
          status={props.busy ? "Creating" : ""}
          onClose={onClose}
          onSubmit={onSubmit}
          footer={
            <>
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">Create agent</Button>
            </>
          }
        >
          <Field label="Name" mark="(required)">
            {(p) => <Input {...p} autoFocus />}
          </Field>
        </CreateDialog>
      </I18nextProvider>,
    );
    return { onClose, onSubmit };
  }

  test("a named modal: header, one scrolling body region named as it is, the footer; Enter submits", async () => {
    const { onSubmit } = renderDialog();
    const dialog = screen.getByRole("dialog", { name: "New agent" });
    expect(dialog).toHaveAccessibleDescription("Name it.");
    const body = screen.getByRole("region", { name: "New agent" });
    expect(body).toHaveAttribute("tabindex", "0");
    expect(body).toHaveAttribute("data-testid", "body");
    // The mark is part of the label's words, after the label.
    const name = screen.getByRole("textbox", { name: "Name (required)" });
    expect(name).toHaveFocus();
    await userEvent.keyboard("Ada{Enter}");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  test("Esc closes it", async () => {
    const idle = renderDialog();
    await userEvent.keyboard("{Escape}");
    expect(idle.onClose).toHaveBeenCalledTimes(1);
  });

  test("busy: Esc does not close it and the status says what it does", async () => {
    const busy = renderDialog({ busy: true });
    await userEvent.keyboard("{Escape}");
    expect(busy.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Creating");
  });
});
