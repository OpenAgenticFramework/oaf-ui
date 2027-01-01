// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Settings sections are plain (oaf-ui#139, after #135): the form, its words and its notes sit straight on
 * the page, as General, Runs and Web access do. Security and Notifications used to
 * draw a bordered card of their own.
 */
import { screen } from "@testing-library/react";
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

/** A card is a border, a surface fill, a radius or padding on the section itself. Whole classes, so a separator such as `border-b` stays allowed. */
const CARD = new Set(["border", "bg-surface", "rounded-lg", "p-4"]);

function isCard(classes: string): boolean {
  return classes.split(/\s+/).some((c) => CARD.has(c));
}

function owner(): FakeApi {
  const fake = new FakeApi();
  fake.me = { ...fake.me, role: "owner" };
  return fake;
}

test("Security draws both settings straight on the page, not in cards", async () => {
  await renderSignedIn(owner(), () => <Settings path="/settings/security" />);
  const acting = await screen.findByRole("heading", { name: "Acting without asking" }, { timeout: 5000 });
  const twoFactor = await screen.findByRole("heading", { name: "Two-factor verification" }, { timeout: 5000 });
  expect(isCard(sectionClasses(acting))).toBe(false);
  expect(isCard(sectionClasses(twoFactor))).toBe(false);
});

test("Notifications draws the Mattermost form straight on the page, not in a card", async () => {
  await renderSignedIn(owner(), () => <Settings path="/settings/notifications" />);
  const mattermost = await screen.findByRole("heading", { name: "Mattermost" }, { timeout: 5000 });
  expect(isCard(sectionClasses(mattermost))).toBe(false);
});
