// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **What is typed as the agent page opens is kept** (oaf-ui#340).
 *
 * The panel draws the thread-keeping `Chat` until the published version is read; a version that does not
 * remember the conversation then gets `RunChat` in its place. The words in the composer went with the
 * conversation that was replaced, so a message typed in that moment was lost. Here the version read is
 * held until the test lets it go, which makes that moment as long as the test needs.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

/** Holds every read of a published version until `release` is called. */
function holdVersionRead(fake: FakeApi): { release(): void } {
  const real = fake.fetch;
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  Object.defineProperty(fake, "fetch", {
    value: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (/\/v1\/agents\/[^/]+\/versions\/\d+$/.test(url.pathname)) await gate;
      return real(input, init);
    },
  });
  return { release: () => open() };
}

/** The composer once the conversation list has answered (it is held until then), before the version is known. */
async function earlyBox(): Promise<HTMLTextAreaElement> {
  const box = (await screen.findByLabelText("Your message")) as HTMLTextAreaElement;
  await waitFor(() => expect(box.disabled).toBe(false));
  // Still the first conversation: the line of the one that does not remember is not there yet.
  expect(screen.queryByTestId("chat-memory")).toBeNull();
  return box;
}

test("words_typed_before_the_version_is_read_survive_the_swap_and_are_sent", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.type(await earlyBox(), "hello");

  version.release();
  expect(await screen.findByTestId("chat-memory")).toHaveTextContent("Doesn't remember earlier messages");
  const box = screen.getByLabelText("Your message") as HTMLTextAreaElement;
  expect(box.value).toBe("hello");
  // The new box has the focus, caret at the end, so the next keys are not lost either.
  expect(document.activeElement).toBe(box);
  await userEvent.keyboard(" there");
  expect(box.value).toBe("hello there");

  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST").length).toBe(1));
  const sent = fake.requestsTo("/v1/runs", "POST")[0].body as Record<string, unknown>;
  expect(sent).not.toHaveProperty("thread_key");
  expect(sent.input).toEqual({ message: "hello there" });
  expect(await screen.findByTestId("chat-turn")).toHaveTextContent("hello there");
});

test("a_message_sent_before_the_version_is_read_waits_and_goes_without_a_thread_to_one_that_does_not_remember", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.type(await earlyBox(), "hello");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));

  // Held: nothing goes to a conversation that would refuse it, the words stay, and the box says it is sending.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
  expect((screen.getByLabelText("Your message") as HTMLTextAreaElement).value).toBe("hello");
  expect(screen.getByTestId("composer")).toHaveAttribute("aria-busy", "true");

  version.release();
  expect(await screen.findByTestId("chat-turn")).toHaveTextContent("hello");
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST").length).toBe(1));
  expect(fake.requestsTo("/v1/runs", "POST")[0].body).not.toHaveProperty("thread_key");
  await waitFor(() => expect((screen.getByLabelText("Your message") as HTMLTextAreaElement).value).toBe(""));
  expect(screen.queryByRole("alert")).toBeNull();
  // Still one: no late second message once things settle.
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
});

test("focus_on_send_when_pressed_early_moves_to_the_new_box_after_the_swap", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.type(await earlyBox(), "hello");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(document.activeElement).toBe(screen.getByRole("button", { name: /Send/ }));

  version.release();
  expect(await screen.findByTestId("chat-memory")).toBeInTheDocument();
  // The Send that had focus went with its conversation: the new box takes it, not the page.
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Your message")));
  expect(await screen.findByTestId("chat-turn")).toHaveTextContent("hello");
});

test("focus_moved_off_the_composer_to_nothing_is_not_pulled_back_by_the_swap", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const box = await earlyBox();
  await userEvent.type(box, "hello");
  // A click on a blank part of the page: focus goes to nothing while the box is still there.
  box.blur();
  await Promise.resolve();
  expect(document.activeElement).toBe(document.body);

  version.release();
  expect(await screen.findByTestId("chat-memory")).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(document.activeElement).toBe(document.body);
  expect((screen.getByLabelText("Your message") as HTMLTextAreaElement).value).toBe("hello");
});

test("a_held_message_goes_with_its_words_at_the_press_and_words_typed_while_it_waits_are_the_next_message", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: true });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const box = await earlyBox();
  await userEvent.type(box, "hello");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  await userEvent.type(box, " and more");
  expect(box.value).toBe("hello and more");

  version.release();
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST").length).toBe(1));
  expect((fake.requestsTo("/v1/runs", "POST")[0].body as Record<string, unknown>).input).toEqual({ message: "hello" });
  // The box keeps what was typed after the press, as it does while any message is sending.
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect((screen.getByLabelText("Your message") as HTMLTextAreaElement).value).toBe("hello and more");
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
});

test("a_file_attached_before_the_version_is_read_survives_the_swap_and_goes_with_the_held_message", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  const box = await earlyBox();
  await userEvent.upload(screen.getByTestId("attach-input"), new File(["%PDF"], "invoice.pdf", { type: "application/pdf" }));
  await userEvent.type(box, "Read it");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));

  version.release();
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST").length).toBe(1));
  const sent = fake.requestsTo("/v1/runs", "POST")[0].body as Record<string, unknown>;
  expect(sent).not.toHaveProperty("thread_key");
  expect(sent.input).toMatchObject({ message: "Read it", files: [expect.objectContaining({ name: "invoice.pdf" })] });
  expect(fake.requestsTo("/v1/files", "POST")).toHaveLength(1);
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
});

test("a_message_sent_before_the_version_is_read_goes_in_its_thread_to_one_that_remembers", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: true });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.type(await earlyBox(), "hello");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);

  version.release();
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST").length).toBe(1));
  expect(fake.requestsTo("/v1/runs", "POST")[0].body).toHaveProperty("thread_key");
  await waitFor(() => expect((screen.getByLabelText("Your message") as HTMLTextAreaElement).value).toBe(""));
});

test("a_message_held_while_the_version_is_read_still_goes_when_that_read_fails", async () => {
  // Nothing is held for ever: a version that cannot be read keeps the first conversation, as before.
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: true });
  fake.on("GET", `/v1/agents/${agent.id}/versions/${agent.current_version}`, () => Response.json({ error: { code: "internal" } }, { status: 500 }), 10);
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.type(await earlyBox(), "hello");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);

  version.release();
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST").length).toBe(1), { timeout: 10_000 });
  await waitFor(() => expect((screen.getByLabelText("Your message") as HTMLTextAreaElement).value).toBe(""));
});

/** Tabs from where focus is to the composer's control named `name`. */
async function tabTo(name: RegExp): Promise<HTMLElement> {
  for (let i = 0; i < 6; i++) {
    await userEvent.tab();
    const at = document.activeElement as HTMLElement;
    if (at.closest('form[data-testid="composer"]') && name.test(at.textContent ?? "")) return at;
  }
  throw new Error(`no ${name} within six tabs`);
}

test("focus_on_attach_files_stays_on_attach_files_after_the_swap", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.type(await earlyBox(), "hello");
  // Not sending: the person went on to add a file.
  await tabTo(/Attach files/);

  version.release();
  expect(await screen.findByTestId("chat-memory")).toBeInTheDocument();
  // The control went with its conversation: its twin in the new composer has the focus, not the box.
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Attach files" })));
  expect((screen.getByLabelText("Your message") as HTMLTextAreaElement).value).toBe("hello");
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(0);
});

test("send_reached_by_keyboard_and_pressed_early_hands_focus_to_the_new_box", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.type(await earlyBox(), "hello");
  await tabTo(/Send/);
  await userEvent.keyboard("{Enter}");
  // A second press while held changes nothing.
  await userEvent.keyboard("{Enter}");

  version.release();
  expect(await screen.findByTestId("chat-turn")).toHaveTextContent("hello");
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Your message")));
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
});

test("focus_moved_out_of_the_composer_after_an_early_send_stays_there", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.type(await earlyBox(), "hello");
  await tabTo(/Send/);
  await userEvent.keyboard("{Enter}");
  // The person moves on to another part of the page while the message waits.
  const elsewhere = screen.getByRole("tab", { name: "Chat" });
  elsewhere.focus();

  version.release();
  expect(await screen.findByTestId("chat-turn")).toHaveTextContent("hello");
  await new Promise((resolve) => setTimeout(resolve, 200));
  expect(document.activeElement).toBe(elsewhere);
  expect(fake.requestsTo("/v1/runs", "POST")).toHaveLength(1);
});

test("send_and_the_files_stay_busy_through_the_handoff_of_a_held_message", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Invoice reader", memory: false });
  const version = holdVersionRead(fake);
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await userEvent.type(await earlyBox(), "hello");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  // Every state the composers show from the release until the message goes (then Send waits for the answer).
  const seen = new Set<string>();
  const look = () =>
    fake.requestsTo("/v1/runs", "POST").length === 0 &&
    document.querySelectorAll('form[data-testid="composer"]').forEach((form) => {
      seen.add(`busy=${form.getAttribute("aria-busy")}`);
      const attach = [...form.querySelectorAll("button")].find((b) => b.textContent?.includes("Attach files"));
      if (attach) seen.add(`attach=${attach.disabled ? "held" : "open"}`);
    });
  const watcher = new MutationObserver(look);
  watcher.observe(document.body, { subtree: true, childList: true, attributes: true });

  version.release();
  await waitFor(() => expect(fake.requestsTo("/v1/runs", "POST").length).toBe(1));
  watcher.disconnect();
  expect([...seen].sort()).toEqual(["attach=held", "busy=true"]);
});
