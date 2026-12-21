// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../../screens/harness";
import { AgentRobotAvatar } from "./AgentRobotAvatar";

const ID = "agt_0190f6a1b2c3d4e5f60718293a4b5c6d";

beforeEach(() => {
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:picture-${(n += 1)}`) as unknown as typeof URL.createObjectURL;
});
afterEach(() => vi.restoreAllMocks());

test("the robot is decorative: hidden from assistive technology, no text, never focusable", () => {
  render(
    <p>
      <AgentRobotAvatar agentId={ID} size={32} />
      Daily news
    </p>,
  );
  const avatar = screen.getByTestId("agent-avatar");
  expect(avatar).toHaveAttribute("aria-hidden", "true");
  expect(avatar.textContent).toBe("");
  expect(avatar.querySelector("svg")).toHaveAttribute("focusable", "false");
  expect(avatar.querySelector("[tabindex]")).toBeNull();
  // The name is what is read; the avatar adds nothing to it.
  expect(screen.getByText("Daily news")).toBeInTheDocument();
});

test("the same id draws the same robot, and its hue picks the tokens", () => {
  const { container } = render(
    <>
      <AgentRobotAvatar agentId={ID} size={24} />
      <AgentRobotAvatar agentId={ID} size={24} />
    </>,
  );
  const [a, b] = container.querySelectorAll("[data-testid=agent-avatar]");
  expect(a.innerHTML).toBe(b.innerHTML);
  expect(a).toHaveAttribute("data-hue", "7");
  expect(a.innerHTML).not.toMatch(/style=|#[0-9a-f]{6}/i); // colours come from classes only
});

test("sizes map to the size scale, and the small drawing below 24 px", () => {
  const { container } = render(
    <>
      <AgentRobotAvatar agentId={ID} size={16} />
      <AgentRobotAvatar agentId={ID} size={32} />
    </>,
  );
  const [small, big] = container.querySelectorAll("[data-testid=agent-avatar]");
  expect(small).toHaveClass("size-4");
  expect(big).toHaveClass("size-8");
  expect(small.querySelector("svg > g[transform]")).not.toBeNull();
  expect(big.querySelector("svg > g[transform]")).toBeNull();
});

test("without an API above, a picture id still draws the robot and asks nothing", () => {
  render(<AgentRobotAvatar agentId={ID} pictureFileId="fil_1" />);
  expect(screen.getByTestId("agent-avatar-robot")).toBeInTheDocument();
  expect(screen.queryByTestId("agent-avatar-picture")).toBeNull();
});

test("an uploaded picture replaces the robot once it has loaded, in the same tile", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Pictured" });
  const file = fake.plantAgentPicture(agent.id);
  await renderSignedIn(fake, () => <AgentRobotAvatar agentId={agent.id} pictureFileId={file} size={32} />);

  const picture = await screen.findByTestId("agent-avatar-picture");
  expect(picture).toHaveAttribute("alt", "");
  expect(picture).toHaveAttribute("src", "blob:picture-1");
  // Loading: the robot still shows and the picture is not drawn.
  expect(picture).toHaveAttribute("data-loaded", "false");
  expect(screen.getByTestId("agent-avatar-robot")).toBeInTheDocument();
  fireEvent.load(picture);
  await waitFor(() => expect(screen.queryByTestId("agent-avatar-robot")).toBeNull());
  expect(screen.getByTestId("agent-avatar-picture")).toHaveAttribute("data-loaded", "true");
  expect(screen.getByTestId("agent-avatar")).toHaveClass("oaf-avatar", "size-8");
  // One link and one read of the bytes; the link's credential went in its query, as minted.
  expect(fake.requestsTo(`/v1/files/${file}/download-link`, "POST")).toHaveLength(1);
  const read = fake.requests.find((r) => r.method === "GET" && r.path === `/v1/files/${file}/content`);
  expect(read?.query.get("link")).toBe(`lnk_${file}`);
});

test("a picture that cannot be drawn leaves the robot", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Broken picture" });
  const file = fake.plantAgentPicture(agent.id);
  await renderSignedIn(fake, () => <AgentRobotAvatar agentId={agent.id} pictureFileId={file} />);
  fireEvent.error(await screen.findByTestId("agent-avatar-picture"));
  await waitFor(() => expect(screen.queryByTestId("agent-avatar-picture")).toBeNull());
  expect(screen.getByTestId("agent-avatar-robot")).toBeInTheDocument();
});

test("a file too large for an avatar is never downloaded: the robot stays", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Huge picture" });
  const file = fake.plantAgentPicture(agent.id, { size: 6 * 1024 * 1024 });
  await renderSignedIn(fake, () => <AgentRobotAvatar agentId={agent.id} pictureFileId={file} />);
  await waitFor(() => expect(fake.requests.filter((r) => r.method === "GET" && r.path === `/v1/files/${file}`)).toHaveLength(1));
  // Give a wrong next step the time to happen before checking it did not.
  await new Promise((done) => setTimeout(done, 50));
  expect(fake.requestsTo(`/v1/files/${file}/download-link`, "POST")).toHaveLength(0);
  expect(fake.requests.filter((r) => r.path === `/v1/files/${file}/content`)).toHaveLength(0);
  expect(screen.queryByTestId("agent-avatar-picture")).toBeNull();
  expect(screen.getByTestId("agent-avatar-robot")).toBeInTheDocument();
});

test("a refused picture leaves the robot and is not asked again", async () => {
  const fake = new FakeApi();
  const agent = fake.publishAgent({ name: "Hidden picture" });
  const file = fake.plantAgentPicture(agent.id);
  fake.failNext("POST", `/v1/files/${file}/download-link`, 404, "file.not_found");
  await renderSignedIn(fake, () => (
    <>
      <AgentRobotAvatar agentId={agent.id} pictureFileId={file} />
      <AgentRobotAvatar agentId={agent.id} pictureFileId={file} size={16} />
    </>
  ));
  await waitFor(() => expect(fake.requestsTo(`/v1/files/${file}/download-link`, "POST")).toHaveLength(1));
  expect(screen.queryByTestId("agent-avatar-picture")).toBeNull();
  expect(screen.getAllByTestId("agent-avatar-robot")).toHaveLength(2);
});
