// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Settings sections are plain (oaf-ui#139, after #135): the form, its words and its notes sit straight on
 * the page, as General, Runs and Web access do. Security, Notifications and Alerts' new-rule form used to
 * draw a bordered card of their own.
 */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { FakeApi } from "../../api/fake";
import { renderSignedIn } from "../harness";
import Settings from "./Settings";

/** The classes of the section a heading names, or fails when there is none. */
function sectionClasses(heading: HTMLElement): string {
  const section = heading.closest("section");
  if (!section) throw new Error(`"${heading.textContent}" is not inside a section`);
  return section.className;
}

/** A card is a border or a surface fill on the section itself. */
const CARD = /\b(?:border|bg-surface|rounded-lg|p-4)\b/;

function owner(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "owner" };
  return fake;
}

test("Security draws both settings straight on the page, not in cards", async () => {
  await renderSignedIn(owner(), () => <Settings path="/settings/security" />);
  const acting = await screen.findByRole("heading", { name: "Acting without asking" }, { timeout: 5000 });
  const twoFactor = await screen.findByRole("heading", { name: "Two-factor verification" }, { timeout: 5000 });
  expect(sectionClasses(acting)).not.toMatch(CARD);
  expect(sectionClasses(twoFactor)).not.toMatch(CARD);
});

test("Notifications draws the Mattermost form straight on the page, not in a card", async () => {
  await renderSignedIn(owner(), () => <Settings path="/settings/notifications" />);
  const mattermost = await screen.findByRole("heading", { name: "Mattermost" }, { timeout: 5000 });
  expect(sectionClasses(mattermost)).not.toMatch(CARD);
});

test("Alerts' new-rule form is not a card", async () => {
  const user = userEvent.setup();
  await renderSignedIn(owner(), () => <Settings path="/settings/alerts" />);
  await user.click(await screen.findByRole("button", { name: "Add a rule" }, { timeout: 5000 }));
  const form = await screen.findByRole("heading", { name: "New alert rule" });
  expect(sectionClasses(form)).not.toMatch(CARD);
});
