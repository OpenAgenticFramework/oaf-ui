// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { i18n } from "../../i18n";
import { PendingActionPage } from "../m09/PendingActions";
import { renderSignedIn } from "../harness";

const SCHEMA = { type: "object", properties: {}, additionalProperties: false, "x-oaf-connection-kind": "gmail" };

function ask(fake: FakeApi, kind = "gmail"): string {
  return fake.plantPendingAction({ kind: "form", subject: "Connect an account: gmail", description: "To read the mail.", run_id: "run_1", created_by_kind: "run", created_by_run: "run_1", form_schema: { ...SCHEMA, "x-oaf-connection-kind": kind } });
}

const answers = (fake: FakeApi) => fake.requests.filter((r) => r.method === "POST" && /\/pending-actions\//.test(r.path)).map((r) => r.path.split("/").at(-1));
const statusOf = (fake: FakeApi, id: string) => fake.pendingActions.find((a) => a.id === id)?.status;

function connect(fake: FakeApi, status: "ok" | "untested"): void {
  fake.connections.connections.push({ ...fake.connections.connections[0], id: "conn_planted", kind: "gmail", name: "Mail", status });
}

test("a connection request shows the account set-up and no approve or submit, and answers nothing by itself", async () => {
  const fake = new FakeApi();
  const id = ask(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const setup = await screen.findByTestId("inline-connection-setup");
  expect(within(setup).getByRole("heading", { name: "Connect an account" })).toBeInTheDocument();
  expect(within(setup).getByText("To read the mail.")).toBeInTheDocument();
  // It waits on the person: the Needs you pill says so, never a coloured edge.
  expect(within(within(setup).getByTestId("connection-waiting")).getByText("Needs you")).toBeInTheDocument();
  await within(setup).findByRole("button", { name: "Sign in" });
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Submit" })).toBeNull();
  expect(answers(fake)).toEqual([]);
});

test("saying it is connected when it is not keeps the request open and says so", async () => {
  const fake = new FakeApi();
  const id = ask(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  await userEvent.click(await screen.findByRole("button", { name: "I already connected it" }));
  expect(await screen.findByTestId("connection-not-connected")).toHaveTextContent("not connected yet");
  // A warning, not a danger alert: nothing was lost (F-041).
  expect(screen.getByTestId("connection-not-connected")).toHaveAttribute("data-tone", "warning");
  expect(statusOf(fake, id)).toBe("open");
  expect(screen.getByTestId("inline-connection-setup")).toBeInTheDocument();
});

test("once the account is connected, saying so approves it", async () => {
  const fake = new FakeApi();
  connect(fake, "ok");
  const id = ask(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  await userEvent.click(await screen.findByRole("button", { name: "I already connected it" }));
  await waitFor(() => expect(statusOf(fake, id)).toBe("approved"));
  await waitFor(() => expect(screen.queryByTestId("inline-connection-setup")).toBeNull());
});

test("Not now rejects it", async () => {
  const fake = new FakeApi();
  const id = ask(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  await userEvent.click(await screen.findByRole("button", { name: "Not now" }));
  await waitFor(() => expect(statusOf(fake, id)).toBe("rejected"));
  expect(answers(fake)).toEqual(["reject"]);
});

test("a refused Not now (403 auth.forbidden) says who can answer, takes the focus and keeps the buttons", async () => {
  const fake = new FakeApi();
  const id = ask(fake);
  fake.failNext("POST", `/v1/pending-actions/${id}/reject`, 403, "auth.forbidden");
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  await userEvent.click(await screen.findByRole("button", { name: "Not now" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("You can't answer this one. Ask the person who started the run or an admin.");
  await waitFor(() => expect(alert).toHaveFocus());
  expect(statusOf(fake, id)).toBe("open");
  expect(screen.getByRole("button", { name: "Not now" })).toBeEnabled();
});

test("what the operator must set up first is said up front, in Spanish too", async () => {
  const fake = new FakeApi();
  fake.connections.kindSetup.gmail = ["oauth_app", "public_https_address"];
  const id = ask(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const note = await screen.findByTestId("connection-setup-needed");
  expect(note).toHaveTextContent("cannot be connected here yet");
  expect(within(note).getAllByRole("listitem")).toHaveLength(2);
  expect(note).toHaveTextContent("OAuth app");
  expect(note).toHaveTextContent("public https address");
  try {
    await i18n.changeLanguage("es");
    expect(await screen.findByText("Esta cuenta aún no se puede conectar aquí")).toBeInTheDocument();
    expect(note).toHaveTextContent("dirección https pública");
  } finally {
    await i18n.changeLanguage("en");
  }
});

test("a kind that needs nothing says nothing", async () => {
  const fake = new FakeApi();
  const id = ask(fake);
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  await screen.findByRole("button", { name: "Sign in" });
  expect(screen.queryByTestId("connection-setup-needed")).toBeNull();
});

test("connecting the account is the answer: the request is approved with no second card", async () => {
  const fake = new FakeApi();
  const id = ask(fake, "http_api_key");
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  await userEvent.type(await screen.findByLabelText("Address"), "https://billing.example.test");
  await userEvent.type(screen.getByLabelText("API key"), "key-planted");
  await userEvent.click(screen.getByRole("button", { name: "Save and continue" }));
  expect(statusOf(fake, id)).toBe("open");
  await userEvent.click(await screen.findByRole("button", { name: "Test" }));
  await userEvent.click(await screen.findByRole("button", { name: "Done" }));
  await waitFor(() => expect(statusOf(fake, id)).toBe("approved"));
  expect(answers(fake)).toEqual(["approve"]);
});

test("the set-up form in a request card does not take the focus from where the person is", async () => {
  // It loads after the card: taking the focus then would pull it from wherever the person is, or
  // from a refusal that has just taken it.
  const fake = new FakeApi();
  ask(fake);
  const id = fake.pendingActions.at(-1)!.id;
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  // The person is on the card's own button as soon as it shows (the form may come a moment later).
  const elsewhere = await screen.findByRole("button", { name: "Not now" });
  elsewhere.focus();
  const name = await screen.findByRole("textbox", { name: "Name" });
  // The form may move the focus 50 ms after it shows. This wait is set once the field is on screen,
  // when the form's effect has in practice already run, so its timer comes due after the form's.
  // That relies on the effect having run, not on a longer deadline.
  await new Promise<void>((done) => window.setTimeout(done, 100));
  expect(name).not.toHaveFocus();
  expect(elsewhere).toHaveFocus();
});

test("the set-up form in a request card picks up a focus that was dropped", async () => {
  // Nothing on the page holds the focus (the control that had it is gone): the first field is
  // where a keyboard user expects to be, and taking it from nowhere steals nothing.
  const fake = new FakeApi();
  ask(fake);
  const id = fake.pendingActions.at(-1)!.id;
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const name = await screen.findByRole("textbox", { name: "Name" });
  await waitFor(() => expect(name).toHaveFocus());
});

test("the set-up form in a request card picks up a focus a route change left on the page's heading", async () => {
  // The shell puts the focus on the page's h1 after a route change (oaf-ui#95): that is a focus at rest, as a
  // dropped one is, and the card that asks for the person's attention takes it. The person's own is still kept.
  const fake = new FakeApi();
  ask(fake);
  const id = fake.pendingActions.at(-1)!.id;
  // The heading has the focus from the moment it is on the page, before the card's form can exist, whatever the
  // load: no step waits for the page to be drawn before the focus is set.
  let headingHadFocus = false;
  await renderSignedIn(fake, () => (
    <main id="main">
      <h1
        tabIndex={-1}
        ref={(el) => {
          el?.focus();
          headingHadFocus = document.activeElement === el;
        }}
      >
        Build
      </h1>
      <PendingActionPage actionId={id} />
    </main>
  ));
  const heading = await screen.findByRole("heading", { level: 1, name: "Build" }, { timeout: 10_000 });
  expect(headingHadFocus).toBe(true);
  const name = await screen.findByRole("textbox", { name: "Name" }, { timeout: 10_000 });
  await waitFor(() => expect(name).toHaveFocus(), { timeout: 5_000 });
  expect(heading).not.toHaveFocus();
}, 30_000);

test("the request's reason is drawn as markdown, not raw markers", async () => {
  const fake = new FakeApi();
  const id = fake.plantPendingAction({ kind: "form", subject: "Connect an account: gmail", description: "To read the **mail** in `inbox`:\n\n- unread only", run_id: "run_1", created_by_kind: "run", created_by_run: "run_1", form_schema: SCHEMA });
  await renderSignedIn(fake, () => <PendingActionPage actionId={id} />);
  const setup = await screen.findByTestId("inline-connection-setup");
  await waitFor(() => expect(within(setup).getByTestId("connection-description").dataset.markdown).toBe("ready"));
  const reason = within(setup).getByTestId("connection-description");
  expect(within(reason).getByText("mail").tagName).toBe("STRONG");
  expect(within(reason).getByText("inbox").tagName).toBe("CODE");
  expect(within(reason).getAllByRole("listitem")).toHaveLength(1);
  expect(reason.textContent).not.toMatch(/\*\*|`/);
});
