// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Where the agent's uploaded picture shows (`src/ds/avatar`): the places that hold the full agent, so
 * its `avatar_file_id`. On the agent page that is the panel head, the diagram's agent node and each
 * answer in Chat; all of them share one link and one read of the file.
 */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import AgentProfile from "./AgentProfile";
import "./agentPageTest";

const FAST = { lockRenewMs: 40, lockPollMs: 25, pollMs: 5 };

const realCreate = URL.createObjectURL;
beforeEach(() => {
  let n = 0;
  URL.createObjectURL = (() => `blob:picture-${(n += 1)}`) as typeof URL.createObjectURL;
});
afterEach(() => {
  URL.createObjectURL = realCreate;
});

test("the agent page shows the uploaded picture in its head, its diagram node and its answers, read once", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Support bot", memory: true });
  const file = fake.plantAgentPicture(agent.id);
  fake.threadAnswer = () => "Lima.";
  await renderSignedIn(fake, () => <AgentProfile agentId={agent.id} {...FAST} />);

  const head = await waitFor(
    () => {
      const el = document.querySelector('.oaf-panel-head [data-testid="agent-avatar-picture"]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    },
    { timeout: 8_000 },
  );
  expect(head).toHaveAttribute("src", "blob:picture-1");
  expect(document.querySelector('[data-node-id="agent"] [data-testid="agent-avatar-picture"]')).toHaveAttribute("src", "blob:picture-1");

  const box = (await screen.findByLabelText("Your message", undefined, { timeout: 8_000 })) as HTMLTextAreaElement;
  await waitFor(() => expect(box.disabled).toBe(false), { timeout: 8_000 });
  await userEvent.type(box, "Where is Lima?");
  const send = screen.getByRole("button", { name: "Send" });
  await waitFor(() => expect(send.hasAttribute("disabled")).toBe(false), { timeout: 8_000 });
  await userEvent.click(send);
  const answer = await waitFor(
    () => {
      const el = document.querySelector('li[data-role="assistant"] [data-testid="agent-avatar-picture"]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    },
    { timeout: 8_000 },
  );
  expect(answer).toHaveAttribute("src", "blob:picture-1");
  // The answer's label is still the plain word, the avatar hidden from assistive technology.
  expect(answer.closest('[data-testid="agent-avatar"]')).toHaveAttribute("aria-hidden", "true");

  // Every place shared the one read.
  expect(fake.requests.filter((r) => r.method === "GET" && r.path === `/v1/files/${file}`)).toHaveLength(1);
  expect(fake.requestsTo(`/v1/files/${file}/download-link`, "POST")).toHaveLength(1);
  expect(fake.requests.filter((r) => r.method === "GET" && r.path === `/v1/files/${file}/content`)).toHaveLength(1);
}, 20_000);
