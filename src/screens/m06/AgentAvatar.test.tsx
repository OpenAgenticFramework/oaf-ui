// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The Picture field (mockup `robot-reroll-1229` section 2): its result beside it (the agent's avatar at 48 px, with the
 * draft's picture or the robot), Another robot and Use a picture… with no picture, Change picture…, Remove the picture
 * and the robot that comes back with one, and a history of robots that survives the field being drawn again.
 */
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { robotFeatures } from "../../ds/avatar";
import { addCatalogue } from "../../i18n/lazy";
import fieldWords from "../../i18n/lazy/agentFields.json";
import { renderSignedIn } from "../harness";
import { AgentAvatar } from "./AgentAvatar";
import { forgetAllRobots, looksOther, noteRobotTaken } from "./robotSeeds";

addCatalogue(fieldWords);

const realCreate = URL.createObjectURL;
beforeEach(() => {
  URL.createObjectURL = (() => "blob:picture") as typeof URL.createObjectURL;
  forgetAllRobots();
});
afterEach(() => {
  URL.createObjectURL = realCreate;
});

const seedShown = () => screen.getByTestId("robot-row-robot").getAttribute("data-seed");

/** The field as the Configuration section holds it: the draft's seed and picture in state. */
function Field({ agentId, seed, file = "", onSeed }: { agentId: string; seed: string; file?: string; onSeed?: (seed: string) => void }) {
  const [robotSeed, setSeed] = useState(seed);
  const [fileId, setFile] = useState(file);
  return (
    <AgentAvatar
      agentId={agentId}
      robotSeed={robotSeed}
      fileId={fileId}
      editable
      onChange={setFile}
      onRobot={(next) => {
        setSeed(next);
        onSeed?.(next);
      }}
    />
  );
}

test("with no picture the preview is the agent's robot at 48 px, with Another robot and Use a picture…", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  // A stored seed other than the id: the preview is the seed's robot (#339), not one drawn from the id.
  agent.avatar_seed = "robot-seed-b";
  expect(robotFeatures(agent.avatar_seed).hue).not.toBe(robotFeatures(agent.id).hue);
  await renderSignedIn(fake, () => <Field agentId={agent.id} seed={agent.avatar_seed} />);
  const avatar = screen.getByTestId("agent-picture-field").querySelector("[data-testid=agent-avatar]")!;
  expect(avatar).toHaveAttribute("data-hue", String(robotFeatures("robot-seed-b").hue));
  expect(avatar).toHaveClass("size-12");
  expect(avatar).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByRole("group", { name: "Picture" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Use a picture…" })).toBeInTheDocument();
  expect(screen.getByText("Shows its robot.")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: "Another robot" })).not.toHaveAttribute("aria-busy"));
});

test("Another robot takes a free robot that looks other, says so, and Back walks every robot back", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  const user = userEvent.setup();
  const sent: string[] = [];
  await renderSignedIn(fake, () => <Field agentId={agent.id} seed={agent.avatar_seed} onSeed={(s) => sent.push(s)} />);
  const another = screen.getByRole("button", { name: "Another robot" });
  await waitFor(() => expect(another).not.toHaveAttribute("aria-busy"), { timeout: 8_000 });
  expect(fake.suggestCalls[0]).toEqual({ count: 8, differ_from: agent.avatar_seed });

  await user.click(another);
  const first = seedShown()!;
  expect(first).not.toBe(agent.avatar_seed);
  expect(looksOther(first, agent.avatar_seed)).toBe(true);
  expect(screen.getByText("You picked another robot.")).toBeInTheDocument();
  expect(another).toHaveFocus();
  await user.click(another);
  const second = seedShown()!;
  expect(second).not.toBe(first);
  expect(sent).toEqual([first, second]);

  // Before: the robot just left, with the way back to it.
  const before = screen.getByText("Before:").parentElement!;
  expect(within(before).getByTestId("agent-avatar")).toHaveAttribute("data-hue", String(robotFeatures(first).hue));
  const back = screen.getByRole("button", { name: "Back to the previous one" });
  await user.click(back);
  expect(seedShown()).toBe(first);
  expect(screen.getByText("Back to the previous robot.")).toBeInTheDocument();
  expect(back).toHaveFocus();
  await user.click(back);
  expect(seedShown()).toBe(agent.avatar_seed);
  // Back went away with the last robot: focus is on Another robot.
  expect(screen.queryByRole("button", { name: "Back to the previous one" })).toBeNull();
  expect(another).toHaveFocus();
  expect(sent).toEqual([first, second, first, agent.avatar_seed]);
}, 20_000);

test("the history survives the field being drawn again (a save, another tab)", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  const user = userEvent.setup();
  const view = await renderSignedIn(fake, () => <Field agentId={agent.id} seed={agent.avatar_seed} />);
  const another = screen.getByRole("button", { name: "Another robot" });
  await waitFor(() => expect(another).not.toHaveAttribute("aria-busy"), { timeout: 8_000 });
  await user.click(another);
  const picked = seedShown()!;
  view.unmount();
  await renderSignedIn(fake, () => <Field agentId={agent.id} seed={picked} />);
  await user.click(screen.getByRole("button", { name: "Back to the previous one" }));
  expect(seedShown()).toBe(agent.avatar_seed);
}, 20_000);

test("a save that stored another robot shows the note, icon and words, with no border", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  await renderSignedIn(fake, () => <Field agentId={agent.id} seed={agent.avatar_seed} />);
  expect(screen.queryByTestId("robot-taken")).toBeNull();
  act(() => noteRobotTaken(agent.id, "rbt_0000000000000001"));
  const note = screen.getByTestId("robot-taken");
  expect(note).toHaveTextContent("Another agent took that robot just before. This free one was saved instead.");
  expect(note.querySelector("svg")).not.toBeNull();
  expect(note.className).not.toMatch(/\bborder\b|border-/);
});

test("with the draft's picture the preview shows it, with Change picture…, Remove the picture and the robot that comes back", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  const file = fake.plantAgentPicture(agent.id);
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Field agentId={agent.id} seed={agent.avatar_seed} file={file} />);
  const picture = await screen.findByTestId("agent-avatar-picture", undefined, { timeout: 8_000 });
  expect(picture).toHaveAttribute("src", "blob:picture");
  expect(picture).toHaveAttribute("alt", "");
  expect(screen.getByText(/A picture is set\./)).toBeInTheDocument();
  expect(screen.getByText("Remove it and its robot comes back:")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Change picture…" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Another robot" })).toBeNull();

  await user.click(screen.getByRole("button", { name: "Remove the picture" }));
  expect(within(screen.getByTestId("robot-row")).getByText("Picture removed. Its robot is back.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Another robot" })).toBeInTheDocument();
}, 20_000);

test("read only: no row without a picture, the picture and its line with one", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  const view = await renderSignedIn(fake, () => <AgentAvatar agentId={agent.id} robotSeed={agent.avatar_seed} fileId="" editable={false} onChange={() => undefined} onRobot={() => undefined} />);
  expect(screen.queryByTestId("agent-picture-field")).toBeNull();
  view.unmount();
  const file = fake.plantAgentPicture(agent.id);
  await renderSignedIn(fake, () => <AgentAvatar agentId={agent.id} robotSeed={agent.avatar_seed} fileId={file} editable={false} onChange={() => undefined} onRobot={() => undefined} />);
  expect(screen.getByText("A picture is set.")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});

test("focus stays on the equivalent picture action, and the removal is said beside a history", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Field agentId={agent.id} seed={agent.avatar_seed} />);
  const another = screen.getByRole("button", { name: "Another robot" });
  await waitFor(() => expect(another).not.toHaveAttribute("aria-busy"), { timeout: 8_000 });
  await user.click(another);
  await waitFor(() => expect(seedShown()).not.toBe(agent.avatar_seed));
  // An upload swaps the field to its picture state: focus is on Change picture….
  await user.upload(screen.getByTestId("agent-picture-input"), new File(["png"], "face.png", { type: "image/png" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Change picture…" })).toHaveFocus(), { timeout: 8_000 });
  expect(screen.getAllByText(/face\.png is ready/).length).toBeGreaterThan(0);
  // A removal swaps it back: focus is on Use a picture…, and the words show although "Before:" does too.
  await user.click(screen.getByRole("button", { name: "Remove the picture" }));
  expect(screen.getByRole("button", { name: "Use a picture…" })).toHaveFocus();
  const row = screen.getByTestId("robot-row");
  expect(within(row).getByText("Before:")).toBeInTheDocument();
  expect(within(row).getByText("Picture removed. Its robot is back.")).toBeVisible();
  // Said aloud too, in a region that was there all along.
  const said = [screen.getByTestId("robot-said-a"), screen.getByTestId("robot-said-b")].map((el) => el.textContent);
  expect(said).toContain("Picture removed. Its robot is back.");
}, 20_000);

test("a picture that stopped half way is tried again on the same reservation (oaf-ui#62)", async () => {
  const fake = new FakeApi();
  const agent = fake.draftAgent("Email replies");
  fake.failNext("PUT", "/v1/files/fil_1/content", 503, "service.unavailable");
  const user = userEvent.setup();
  await renderSignedIn(fake, () => <Field agentId={agent.id} seed={agent.id} />);
  await user.upload(screen.getByTestId("agent-picture-input"), new File(["png"], "face.png", { type: "image/png" }));
  const retry = await screen.findByTestId("upload-retry");
  expect(retry).toHaveTextContent("face.png did not finish uploading.");
  await user.click(within(retry).getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByTestId("upload-retry")).toBeNull());
  expect(fake.files.get("fil_1")!.state).toBe("stored");
  expect(fake.requestsTo("/v1/files", "POST")).toHaveLength(1);
  expect(fake.requestsTo("/v1/files/fil_1/upload-link", "POST")).toHaveLength(1);
});
