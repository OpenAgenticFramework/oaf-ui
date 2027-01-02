// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { i18n } from "../i18n";
import { addCatalogue } from "../i18n/lazy";
import { takeUnloadedWords } from "./unloadedWords";

// Nothing this file imports adds the approval link page's catalogue, so its words are not in until the test adds them.
const KEY = "approval_link.title";

test("a word asked for before its catalogue is added is caught, by key, and not after", async () => {
  expect(i18n.t(KEY)).toBe(KEY);
  expect(takeUnloadedWords()).toEqual([KEY]);
  addCatalogue((await import("../i18n/lazy/approvalLinkScreen.json")).default);
  expect(i18n.t(KEY)).toBe("Approval");
  expect(takeUnloadedWords()).toEqual([]);
});

test("a key no catalogue defines is left to the tests of the screen that asks for it", () => {
  expect(i18n.t("no_such.word")).toBe("no_such.word");
  expect(takeUnloadedWords()).toEqual([]);
});
