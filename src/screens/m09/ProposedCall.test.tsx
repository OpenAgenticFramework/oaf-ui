// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * An approval shows the exact call it gates (OpenAgenticFramework#27): on the run's card, on the
 * request's page and on the builder's card, as text only; never in a list or through an approval link.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { errorResponse, FakeApi } from "../../api/fake";
import { renderScreen, renderSignedIn } from "../harness";
import { ApprovalCard } from "../m15/ApprovalCard";
import ApprovalLinkPage from "../m13/ApprovalLinkPage";
import { LiveRunCard } from "./LiveRun";
import { PendingActionPage } from "./PendingActions";
import type { PendingAction } from "./PendingActionShared";
import { CUT_AT, fieldsOf, ProposedCall, visible } from "./ProposedCall";

type Call = NonNullable<PendingAction["proposed_call"]>;
const call = (args: string, over: Partial<Call> = {}): Call => ({ tool_id: "gmail.send", schema_version: 1, arguments: args, args_digest: "d", masked: false, ...over });
const gated = (args: string, over: Partial<Call> = {}) => ({ subject: "Approve gmail.send", tool_id: "gmail.send", proposed_call: call(args, over) });
const MAIL = JSON.stringify({ body: "Numbers attached.", cc: ["lee@example.com"], to: "ana@example.com" });

function show(args: string, over: Partial<Call> = {}) {
  const fake = new FakeApi();
  const { actionId } = fake.plantWaitingRun({ action: gated(args, over) });
  const action = fake.pendingActions.find((a) => a.id === actionId)!;
  return renderSignedIn(fake, () => <ProposedCall action={action} />);
}

test("the run's card shows the tool and every argument before it is answered", async () => {
  const fake = new FakeApi();
  const { runId } = fake.plantWaitingRun({ action: gated(MAIL) });
  await renderSignedIn(fake, () => <LiveRunCard runId={runId} pollMs={5} />);
  const shown = within(await screen.findByTestId("pending-inline")).getByTestId("proposed-call");
  expect(shown).toHaveTextContent("Tool: gmail.send");
  expect([...shown.querySelectorAll("dt")].map((n) => n.textContent)).toEqual(["body (text)", "cc (list)", "to (text)"]);
  for (const value of ["Numbers attached.", "lee@example.com", "ana@example.com"]) expect(shown).toHaveTextContent(value);
});

test("the request's page and the builder's card read the call from the detail, which a list never carries", async () => {
  const fake = new FakeApi();
  const { actionId } = fake.plantWaitingRun({ action: gated(MAIL) });
  const page = await renderSignedIn(fake, () => <PendingActionPage actionId={actionId} />);
  expect(await screen.findByTestId("proposed-call")).toHaveTextContent("ana@example.com");
  page.unmount();

  const listed = { ...fake.pendingActions.find((a) => a.id === actionId)! };
  delete listed.proposed_call;
  await renderSignedIn(fake, () => <ApprovalCard action={listed} onAnswered={() => undefined} />);
  const shown = await screen.findByTestId("proposed-call");
  expect(shown).toHaveTextContent("ana@example.com");
  // The builder's card says the tool in words; its id stays behind the card's details.
  expect(shown).not.toHaveTextContent("gmail.send");
});

test("an approval link says the call is not shown there", async () => {
  const fake = new FakeApi();
  const { actionId } = fake.plantWaitingRun({ action: gated(MAIL) });
  const credential = fake.issueApprovalLink(actionId);
  renderScreen(fake, (session) => <ApprovalLinkPage actionId={actionId} credential={credential} session={session} />);
  const note = await screen.findByTestId("approval-call-note");
  expect(note).toHaveTextContent("Sign in to read it before you answer.");
  expect(within(note).getByRole("link")).toHaveAttribute("href", `/runs/pending/${actionId}`);
  expect(screen.queryByTestId("proposed-call")).toBeNull();
  expect(document.body).not.toHaveTextContent("ana@example.com");
  expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
});

test("a request with no call says so; any other kind of request says nothing", async () => {
  const fake = new FakeApi();
  fake.plantPendingAction();
  fake.plantPendingAction({ kind: "workflow_approval" });
  const [bare, other] = fake.pendingActions;
  const view = await renderSignedIn(fake, () => <ProposedCall action={bare} />);
  expect(screen.getByTestId("proposed-call-missing")).toHaveTextContent("the run keeps only summaries, did not record it, or it could not be verified");
  view.unmount();
  await renderSignedIn(fake, () => <ProposedCall action={other} />);
  expect(screen.queryByTestId("proposed-call-missing")).toBeNull();
});

test("markup, Markdown and addresses in an argument stay text", async () => {
  const text = '<img src=x onerror="alert(1)"> [pay](https://evil.example) **now** https://evil.example';
  await show(JSON.stringify({ [`<b>${"k"}</b>`]: "v", body: text }));
  const shown = screen.getByTestId("proposed-call");
  expect(shown).toHaveTextContent(text);
  expect(shown).toHaveTextContent("<b>k</b>");
  expect(shown.querySelectorAll("a, img, strong, b")).toHaveLength(0);
});

test("a long value is cut, says how long it is, and shows all of it on request", async () => {
  const user = userEvent.setup();
  await show(JSON.stringify({ body: `${"a".repeat(CUT_AT)}THE END`, lines: `${"\n".repeat(20)}LAST LINE`, short: "whole" }));
  const shown = screen.getByTestId("proposed-call");
  expect(shown).not.toHaveTextContent("THE END");
  expect(shown).not.toHaveTextContent("LAST LINE");
  expect(shown).toHaveTextContent("whole");
  await user.click(within(shown).getByRole("button", { name: `Show all ${CUT_AT + 7} characters` }));
  expect(shown).toHaveTextContent("THE END");
  await user.click(within(shown).getByRole("button", { name: "Show all 29 characters" }));
  expect(shown).toHaveTextContent("LAST LINE");
  expect(within(shown).getAllByRole("button", { name: "Show less" })).toHaveLength(2);
});

test("a long name is cut like a value, with its kind still beside it", async () => {
  const user = userEvent.setup();
  await show(JSON.stringify({ [`${"n".repeat(CUT_AT)}NAME END`]: "v", to: "ana@example.com" }));
  const shown = screen.getByTestId("proposed-call");
  expect(shown).not.toHaveTextContent("NAME END");
  expect(shown).toHaveTextContent("ana@example.com");
  await user.click(within(shown).getByRole("button", { name: `Show all ${CUT_AT + 8} characters` }));
  expect(shown).toHaveTextContent("NAME END (text)");
});

test("the text true and the value true are told apart", async () => {
  await show('{"a":"true","b":true,"c":"5","d":5,"e":null,"f":{"g":1}}');
  expect(screen.getAllByTestId("proposed-call-type").map((n) => n.textContent)).toEqual(["(text)", "(true or false)", "(text)", "(number)", "(nothing)", "(group)"]);
});

test("the approved text is shown whole at first, so a long value never hides the ones after it", async () => {
  await show(`{"body":"${"a".repeat(CUT_AT * 4)}","channel":1234567890123456789,"to":"ana@example.com"}`);
  const shown = screen.getByTestId("proposed-call");
  expect(shown).toHaveTextContent("ana@example.com");
  expect(within(shown).getByRole("button", { name: "Show less" })).toBeInTheDocument();
});

test("the builder's card holds Approve until the call is read, and Reject never waits", async () => {
  const fake = new FakeApi();
  const { actionId } = fake.plantWaitingRun({ action: gated(MAIL) });
  const listed = { ...fake.pendingActions.find((a) => a.id === actionId)! };
  delete listed.proposed_call;
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  fake.on("GET", `/v1/pending-actions/${actionId}`, async (req) => {
    await held;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <ApprovalCard action={listed} onAnswered={() => undefined} />);
  await waitFor(() => expect(screen.getByTestId("approval-card")).toHaveTextContent("Loading what it will send"));
  expect(screen.queryByTestId("proposed-call-missing")).toBeNull();
  expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
  release();
  expect(await screen.findByTestId("proposed-call")).toHaveTextContent("ana@example.com");
  expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
});

test("the builder's card says when the call could not be loaded, and can be answered", async () => {
  const fake = new FakeApi();
  const { actionId } = fake.plantWaitingRun({ action: gated(MAIL) });
  const listed = { ...fake.pendingActions.find((a) => a.id === actionId)! };
  delete listed.proposed_call;
  fake.on("GET", `/v1/pending-actions/${actionId}`, () => errorResponse(403, "auth.forbidden"));
  await renderSignedIn(fake, () => <ApprovalCard action={listed} onAnswered={() => undefined} />);
  expect(await screen.findByTestId("proposed-call-missing")).toHaveTextContent("What it will send could not be loaded.");
  expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
});

test("a number the browser cannot hold is shown as the approved text, with every digit", async () => {
  const exact = '{"channel":1234567890123456789,"to":"ana@example.com"}';
  expect(fieldsOf(exact)).toBeNull();
  expect(fieldsOf('{"channel":123}')).toEqual([["channel", 123]]); // the control: this one is laid out
  await show(exact);
  expect(screen.getByTestId("proposed-call")).toHaveTextContent(exact);
});

test("characters that hide or reorder text are written as their codes", async () => {
  expect(visible("a\u202eb\u200bc\u0007")).toBe("a⟨U+202E⟩b⟨U+200B⟩c⟨U+0007⟩");
  // Drawn as nothing or as a space, whatever their category: a joiner, variation selectors, a Khmer vowel, a
  // Mongolian selector, the blank braille cell, a no-break space and an em space.
  for (const c of ["\u034f", "\ufe0f", "\u{e0100}", "\u17b4", "\u180b", "\u2800", "\u00a0", "\u2003", "\u3164", "\u2028"])
    expect(visible(`a${c}b`)).toBe(`a⟨U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}⟩b`);
  expect(visible("línea 1\n\tlínea 2 😀")).toBe("línea 1\n\tlínea 2 😀");
  await show(JSON.stringify({ to: "ana@example.com\u202emoc.live" }));
  expect(screen.getByTestId("proposed-call")).toHaveTextContent("ana@example.com⟨U+202E⟩moc.live");
});

test("a hidden credential and an empty call are said in words", async () => {
  const view = await show('{"auth":"[secret]"}', { masked: true });
  expect(screen.getByTestId("proposed-call")).toHaveTextContent("A credential is hidden here as [secret].");
  view.unmount();
  await show("{}");
  expect(screen.getByTestId("proposed-call")).toHaveTextContent("It sends no arguments.");
  expect(screen.getByTestId("proposed-call")).not.toHaveTextContent("A credential is hidden");
});
