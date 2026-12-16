// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { SHORT_NAME_MAX, shortName } from "./suggestionName";

test("a suggestion's sentence gives its head as the name (oaf-ui#141, A14)", () => {
  expect(shortName("A summarizer that turns any pasted text into three bullet points")).toBe("Summarizer");
  expect(shortName("An invoice reader that lists each total.")).toBe("Invoice reader");
  expect(shortName("Un resumidor que convierte cualquier texto en tres viñetas")).toBe("Resumidor");
  expect(shortName("Weekly sales report for the team")).toBe("Weekly sales report");
});

test("a head that only says what it is keeps what it is about", () => {
  expect(shortName("An agent that helps with triage")).toBe("Agent: triage");
  expect(shortName("A workflow that handles invoices every morning")).toBe("Workflow: invoices every morning");
  expect(shortName("Un agente que ayuda con las reservas")).toBe("Agente: las reservas");
});

test("the name is short, cut at a word, and never empty for a title with words", () => {
  const long = shortName("An agent that helps with sorting every support request that arrives in the shared inbox by urgency");
  expect(long.length).toBeLessThanOrEqual(SHORT_NAME_MAX);
  expect(long).toBe("Agent: sorting every support request");
  expect(shortName("Summarizer")).toBe("Summarizer");
  expect(shortName("   ")).toBe("");
  const unbroken = shortName("Supercalifragilisticexpialidociousandmoreandmoreandmore tool");
  expect(unbroken.length).toBeLessThanOrEqual(SHORT_NAME_MAX);
});
