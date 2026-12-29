// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The picture field shows its result beside it: the agent's avatar at 48 px, with the draft's picture or the robot. */
import { screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { robotFeatures } from "../../ds/avatar";
import { addCatalogue } from "../../i18n/lazy";
import fieldWords from "../../i18n/lazy/agentFields.json";
import { renderSignedIn } from "../harness";
import { AgentAvatar } from "./AgentAvatar";

addCatalogue(fieldWords);

const realCreate = URL.createObjectURL;
beforeEach(() => {
  URL.createObjectURL = (() => "blob:picture") as typeof URL.createObjectURL;
});
afterEach(() => {
  URL.createObjectURL = realCreate;
});

test("with no picture the preview is the agent's robot at 48 px", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  await renderSignedIn(fake, () => <AgentAvatar agentId={agent.id} robotSeed={agent.avatar_seed} fileId="" editable onChange={() => undefined} />);
  const avatar = screen.getByTestId("agent-picture-field").querySelector("[data-testid=agent-avatar]")!;
  expect(avatar).toHaveAttribute("data-hue", String(robotFeatures(agent.id).hue));
  expect(avatar).toHaveClass("size-12");
  expect(avatar).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByTestId("agent-avatar-robot")).toBeInTheDocument();
});

test("with the draft's picture the preview shows it, still decorative", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  const file = fake.plantAgentPicture(agent.id);
  await renderSignedIn(fake, () => <AgentAvatar agentId={agent.id} robotSeed={agent.avatar_seed} fileId={file} editable onChange={() => undefined} />);
  const picture = await screen.findByTestId("agent-avatar-picture", undefined, { timeout: 8_000 });
  expect(picture).toHaveAttribute("src", "blob:picture");
  expect(picture).toHaveAttribute("alt", "");
  expect(screen.getByText("A picture is set.")).toBeInTheDocument();
}, 20_000);
