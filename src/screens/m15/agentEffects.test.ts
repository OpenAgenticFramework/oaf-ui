// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** What an agent would do outside its draft once published, as the agent builder's publish card lists it (oaf-ui#128). */
import { expect, test } from "vitest";
import { i18n } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/builderWords.json";
import { agentEffects } from "./agentEffects";

addCatalogue(words);
const t = (key: string, vars?: Record<string, unknown>) => i18n.t(key, vars);

const catalogue = new Map([
  ["email.send", { name: "Send email", effect: "write_act" }],
  ["crm.update", { name: "Update a CRM record", effect: "write_act" }],
  ["web.fetch", { name: "Read a web page", effect: "read" }],
]);

test("each acting tool is one line by its catalogue name; an unattended one says so; a read-only one is not an effect", () => {
  const lines = agentEffects(
    [{ tool_id: "web.fetch" }, { tool_id: "email.send", approval_off: false }, { tool_id: "crm.update", approval_off: true }, { tool_id: "email.send" }],
    catalogue,
    t,
  );
  expect(lines).toEqual(["Will be able to use Send email", "Will be able to use Update a CRM record without asking first"]);
});

test("a tool the catalogue does not know is said by its id, since it may act; no tools, no lines", () => {
  expect(agentEffects([{ tool_id: "acme.wire" }], catalogue, t)).toEqual(["Will be able to use acme.wire"]);
  expect(agentEffects([], catalogue, t)).toEqual([]);
});
