// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The published agent's Chat draws its answers as markdown (oaf-ui#128; team decision on #116:
 * answers in markdown everywhere), the same renderer as the run page and the run card. The person's
 * own words stay plain text.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };
const ANSWER = "# Lima\n\nThe capital of **Peru**.\n\n- Population: 10 M\n- See https://example.org/lima";

async function ask(question: string) {
  const box = (await screen.findByLabelText("Your message")) as HTMLTextAreaElement;
  await waitFor(() => expect(box.disabled).toBe(false));
  await userEvent.type(box, question);
  const send = screen.getByRole("button", { name: "Send" });
  await waitFor(() => expect(send.hasAttribute("disabled")).toBe(false));
  await userEvent.click(send);
}

const history = () => screen.getByRole("list", { name: "Conversation history" });

test("an_answer_in_the_history_reads_as_markdown_and_the_question_stays_plain_text", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  fake.threadAnswer = () => ANSWER;
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);
  await ask("What is the capital of **Peru**?");

  const turn = await waitFor(() => {
    const li = history().querySelector('li[data-role="assistant"]');
    expect(li).not.toBeNull();
    return li as HTMLElement;
  }, { timeout: 8_000 });
  // Plain text while the renderer loads, then the drawn answer in the same box.
  await waitFor(() => expect(within(turn).getByTestId("chat-answer-markdown")).toHaveAttribute("data-markdown", "ready"));
  const body = within(turn).getByTestId("chat-answer-markdown");
  expect(within(body).getByRole("heading", { level: 3, name: "Lima" })).toBeVisible();
  expect(within(body).getByText("Peru").tagName).toBe("STRONG");
  expect(within(body).getAllByRole("listitem")).toHaveLength(2);
  expect(within(body).getByRole("link", { name: "https://example.org/lima" })).toHaveAttribute("rel", "noopener noreferrer");

  // The person's bubble is what they typed, asterisks and all.
  const mine = history().querySelector('li[data-role="user"]') as HTMLElement;
  expect(mine).toHaveTextContent("What is the capital of **Peru**?");
  expect(mine.querySelector("strong")).toBeNull();
}, 15_000);
