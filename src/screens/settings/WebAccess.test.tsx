// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Settings → Web access (oaf-ui#222, OpenAgenticFramework#55): the four choices and the line no choice
 * changes; an admin's pick is saved at once; anyone else sees the choice read-only and sends nothing.
 */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Settings from "./Settings";
import WebAccess from "./WebAccess";

function asRole(role: FakeApi["me"]["role"]): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role };
  return fake;
}

const CHOICES = ["Any public website", "Ask me the first time an agent wants a new website", "Only the websites listed on each agent", "No websites"];

test("an admin's pick is saved at once, with no Save button", async () => {
  const fake = asRole("admin");
  await renderSignedIn(fake, () => <WebAccess />);
  const user = userEvent.setup();

  // A workspace that never chose reads "Only the websites listed on each agent" (the service's answer).
  const listed = await screen.findByRole("radio", { name: "Only the websites listed on each agent" });
  expect(listed).toBeChecked();
  expect(screen.getAllByRole("radio").map((r) => r.getAttribute("value"))).toEqual(["any_public", "ask", "listed_only", "none"]);
  for (const name of CHOICES) expect(screen.getByRole("radio", { name })).toBeEnabled();
  expect(screen.getByRole("group", { name: "Which websites may agents open?" })).toBeVisible();
  expect(screen.getByText("Private and internal addresses are always blocked.")).toBeVisible();
  expect(screen.queryByTestId("web-access-read-only")).toBeNull();

  await user.click(screen.getByRole("radio", { name: "Ask me the first time an agent wants a new website" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Saved."));
  expect(fake.requestsTo("/v1/settings/web-access", "PUT").map((r) => r.body)).toEqual([{ mode: "ask" }]);
  expect(fake.webAccess).toBe("ask");
  expect(screen.getByRole("radio", { name: "Ask me the first time an agent wants a new website" })).toBeChecked();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

test("a refused save says so and keeps the saved choice", async () => {
  const fake = asRole("owner");
  fake.failNext("PUT", "/v1/settings/web-access", 403, "auth.forbidden");
  await renderSignedIn(fake, () => <WebAccess />);
  const user = userEvent.setup();

  await user.click(await screen.findByRole("radio", { name: "No websites" }));
  expect(await screen.findByText("Not saved: the last saved choice still applies.")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("Couldn't save");
  expect(fake.webAccess).toBe("listed_only");
  expect(screen.getByRole("radio", { name: "Only the websites listed on each agent" })).toBeChecked();
});

test.each(["builder", "viewer"] as const)("a %s sees the current choice as text, says who can change it, and has nothing to send", async (role) => {
  const fake = asRole(role);
  fake.webAccess = "any_public";
  await renderSignedIn(fake, () => <WebAccess />);

  const group = await screen.findByRole("group", { name: "Which websites may agents open?" });
  expect(group).toHaveAccessibleDescription("Only an admin can change this.");
  // Read-only is not disabled: no radios to grey out, the value is text.
  expect(screen.queryAllByRole("radio")).toHaveLength(0);
  expect(within(group).getByText("Any public website")).toHaveClass("text-fg");
  expect(within(group).getByText("Agents open any public site without asking.")).toBeVisible();
  expect(within(group).queryByText("No websites")).toBeNull();
  expect(group.querySelector("[data-readonly][data-value]")).not.toHaveClass("bg-disabled");
  expect(screen.getByText("Private and internal addresses are always blocked.")).toBeVisible();
  // Nothing to send: no control a person could operate inside the group.
  expect(group.querySelectorAll("input, button, select, textarea, a[href], [tabindex]")).toHaveLength(0);
});

test("the section has its own address in workspace settings", async () => {
  const fake = asRole("viewer");
  await renderSignedIn(fake, () => <Settings path="/settings/web-access" />);
  const link = await screen.findByRole("link", { name: "Web access" });
  expect(link).toHaveAttribute("href", "/settings/web-access");
  expect(link).toHaveAttribute("aria-current", "page");
  expect(await screen.findByRole("heading", { level: 2, name: "Web access" })).toBeVisible();
});

test("a pick made while another is saving is sent next, so the last pick wins", async () => {
  const fake = asRole("admin");
  await renderSignedIn(fake, () => <WebAccess />);
  const user = userEvent.setup();
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let first = true;
  fake.on("PUT", "/v1/settings/web-access", async (req) => {
    if (first) {
      first = false;
      await held;
    }
    return fake.answerUnheld(req);
  });

  await user.click(await screen.findByRole("radio", { name: "Any public website" }));
  await waitFor(() => expect(fake.requestsTo("/v1/settings/web-access", "PUT")).toHaveLength(1));
  await user.click(screen.getByRole("radio", { name: "No websites" }));
  release();

  await waitFor(() => expect(fake.webAccess).toBe("none"));
  expect(fake.requestsTo("/v1/settings/web-access", "PUT").map((r) => r.body)).toEqual([{ mode: "any_public" }, { mode: "none" }]);
  await waitFor(() => expect(screen.getByRole("radio", { name: "No websites" })).toBeChecked());
});

test("saving is said in the activity tone and saved in success with its check drawn; the first read is the DS loading", async () => {
  const fake = asRole("admin");
  let releaseRead!: () => void;
  const read = new Promise<void>((r) => (releaseRead = r));
  fake.on("GET", "/v1/settings/web-access", async (req) => {
    await read;
    return fake.answerUnheld(req);
  });
  let releaseSave!: () => void;
  const saved = new Promise<void>((r) => (releaseSave = r));
  fake.on("PUT", "/v1/settings/web-access", async (req) => {
    await saved;
    return fake.answerUnheld(req);
  });
  await renderSignedIn(fake, () => <WebAccess />);
  // The read under way: the DS Loading region (with its busy placeholder), not a plain "Loading..." line.
  await waitFor(() => expect(document.querySelector('[data-loading] [aria-busy="true"]')).not.toBeNull());
  expect(screen.queryByText("Loading…")).toBeNull();
  releaseRead();
  const user = userEvent.setup();
  await user.click(await screen.findByRole("radio", { name: "No websites" }));
  const status = screen.getByRole("status");
  await waitFor(() => expect(status).toHaveAttribute("data-state", "saving"));
  expect(status).toHaveClass("text-activity");
  expect(status.querySelector("[data-spinner]")).not.toBeNull();
  expect(status.querySelector("[data-static-twin]")).not.toBeNull();
  releaseSave();
  await waitFor(() => expect(status).toHaveAttribute("data-state", "saved"));
  expect(status).toHaveClass("text-success");
  expect(status.querySelector("svg")).toHaveClass("fb-draw");
});
