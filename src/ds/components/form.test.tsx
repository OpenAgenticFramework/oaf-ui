// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { ErrorSummary } from "../patterns/ErrorSummary";
import { SchemaForm, schemaFieldId } from "../patterns/SchemaForm";
import { Button } from "./button";
import { Field, Form, useFormErrors } from "./form";
import { Input } from "./input";

const i18n = createI18n("en");
const wrap = (ui: ReactNode) => render(<I18nextProvider i18n={i18n}>{ui}</I18nextProvider>);

describe("Field error", () => {
  test("icon and message under the control, wired by aria-describedby; the control is aria-invalid with the 2 px edge class", () => {
    wrap(
      <Field label="Name" error="Give the agent a name.">
        {(control) => <Input {...control} />}
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Name" });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveClass("oaf-field-control");
    expect(input).toHaveAccessibleDescription("Give the agent a name.");
    const message = document.querySelector("[data-field-error]");
    expect(message).toHaveClass("oaf-field-error", "fb-enter");
    expect(message?.querySelector("svg")).toHaveClass("fb-pop");
  });

  test("an error already there when the field was drawn is not an alert; one that appears later is", () => {
    const view = wrap(
      <Field label="Name" error="Give the agent a name." announceError>
        {(control) => <Input {...control} />}
      </Field>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    view.rerender(
      <I18nextProvider i18n={i18n}>
        <Field label="Name" announceError>{(control) => <Input {...control} />}</Field>
      </I18nextProvider>,
    );
    view.rerender(
      <I18nextProvider i18n={i18n}>
        <Field label="Name" error="Names are unique." announceError>
          {(control) => <Input {...control} />}
        </Field>
      </I18nextProvider>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Names are unique.");
  });

  test("by default an error is drawn, never an alert: a screen opts in", () => {
    const view = wrap(<Field label="Name">{(control) => <Input {...control} />}</Field>);
    view.rerender(
      <I18nextProvider i18n={i18n}>
        <Field label="Name" error="Names are unique.">
          {(control) => <Input {...control} />}
        </Field>
      </I18nextProvider>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Names are unique.", { selector: "p" })).toBeVisible();
  });

  test("announceError off: drawn, never an alert", () => {
    const view = wrap(<Field label="Name">{(control) => <Input {...control} />}</Field>);
    view.rerender(
      <I18nextProvider i18n={i18n}>
        <Field label="Name" error="Names are unique." announceError={false}>
          {(control) => <Input {...control} />}
        </Field>
      </I18nextProvider>,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Names are unique.")).toBeVisible();
  });
});

function AgentForm({ onSave }: { onSave(): void }) {
  const [name, setName] = useState("");
  const [count, setCount] = useState("");
  const form = useFormErrors<"name" | "count">(() => ({
    name: name.trim() ? undefined : "Give the agent a name.",
    count: /^\d+$/.test(count) && Number(count) >= 1 && Number(count) <= 50 ? undefined : "Enter a number from 1 to 50.",
  }));
  return (
    <Form
      onSubmit={(event) => {
        event.preventDefault();
        if (form.submit()) onSave();
      }}
    >
      <ErrorSummary {...form.summary} />
      <Field label="Name" id={form.fieldId("name")} error={form.errors.name} announceError={form.announceFields}>
        {(control) => <Input {...control} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => form.blur("name")} />}
      </Field>
      <Field label="Runs" id={form.fieldId("count")} error={form.errors.count} announceError={form.announceFields}>
        {(control) => <Input {...control} value={count} onChange={(e) => setCount(e.target.value)} onBlur={() => form.blur("count")} />}
      </Field>
      <Button type="submit">Create</Button>
    </Form>
  );
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("useFormErrors and ErrorSummary", () => {
  test("nothing while typing; on submit with 2 problems the summary shows, is the one alert, takes focus and links to each field", async () => {
    const onSave = vi.fn();
    wrap(<AgentForm onSave={onSave} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Runs" }), "x");
    expect(screen.queryByText("Enter a number from 1 to 50.")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    await flush();
    expect(onSave).not.toHaveBeenCalled();
    const summary = screen.getByTestId("error-summary");
    expect(screen.getAllByRole("alert")).toEqual([summary]);
    expect(summary).toHaveTextContent("2 fields need a fix");
    expect(summary).toHaveFocus();
    await userEvent.click(screen.getByRole("link", { name: "Enter a number from 1 to 50." }));
    expect(screen.getByRole("textbox", { name: "Runs" })).toHaveFocus();
  });

  test("a marked field is checked again on blur: a fix clears its message and the summary counts what is left", async () => {
    wrap(<AgentForm onSave={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    await flush();
    const name = screen.getByRole("textbox", { name: "Name" });
    await userEvent.type(name, "Research");
    expect(screen.getByText("Give the agent a name.", { selector: "[data-field-error]" })).toBeVisible();
    await userEvent.tab();
    expect(screen.queryByText("Give the agent a name.", { selector: "[data-field-error]" })).toBeNull();
    expect(screen.getByTestId("error-summary")).toHaveTextContent("1 field needs a fix");
  });

  test("one problem: no summary, focus goes to that field and its message is the alert", async () => {
    wrap(<AgentForm onSave={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Research");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    await flush();
    expect(screen.queryByTestId("error-summary")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Runs" })).toHaveFocus();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a number from 1 to 50.");
  });

  test("no problems: submit says yes", async () => {
    const onSave = vi.fn();
    wrap(<AgentForm onSave={onSave} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Research");
    await userEvent.type(screen.getByRole("textbox", { name: "Runs" }), "3");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(onSave).toHaveBeenCalledOnce();
  });

  test("Spanish title", () => {
    render(
      <I18nextProvider i18n={createI18n("es")}>
        <ErrorSummary errors={[{ id: "a", message: "Uno" }, { id: "b", message: "Dos" }]} />
      </I18nextProvider>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("2 campos necesitan corrección");
  });
});

describe("SchemaForm wiring for validation timing", () => {
  test("ids under idPrefix for summary links, blur reported per field, alerts off when a summary speaks", async () => {
    const onFieldBlur = vi.fn();
    wrap(
      <SchemaForm
        idPrefix="start"
        fields={[{ name: "city", kind: "text", label: "City", required: true }]}
        values={{ city: "" }}
        problems={{ city: "required" }}
        announceErrors={false}
        onChange={() => {}}
        onFieldBlur={onFieldBlur}
      />,
    );
    const city = screen.getByRole("textbox", { name: "City (required)" });
    expect(city).toHaveAttribute("id", schemaFieldId("start", "city"));
    city.focus();
    await userEvent.tab();
    expect(onFieldBlur).toHaveBeenCalledWith("city");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
