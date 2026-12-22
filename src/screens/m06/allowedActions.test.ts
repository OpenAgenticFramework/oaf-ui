// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { agentAllowed } from "./allowedActions";

const BUILDER = new Set(["agent.read", "agent.edit", "agent.test", "agent.run", "agent.publish", "agent.stop", "agent.copy", "agent.delete"]);
const NOTHING = { edit: false, test: false, draft: false, run: false, publish: false, stop: false, copy: false, delete: false };

test("getAgent's list decides, whatever the role", () => {
  expect(agentAllowed({ allowed_actions: ["run"] }, BUILDER)).toEqual({ ...NOTHING, run: true });
  expect(agentAllowed({ allowed_actions: ["test", "draft", "copy"] }, new Set())).toEqual({ ...NOTHING, test: true, draft: true, copy: true });
  // An empty list (a suspended workspace, a restore session) allows nothing.
  expect(agentAllowed({ allowed_actions: [] }, BUILDER)).toEqual(NOTHING);
});

test("without the list, the role decides, and the draft takes edit and test", () => {
  expect(agentAllowed({ allowed_actions: null }, BUILDER)).toEqual({
    edit: true,
    test: true,
    draft: true,
    run: true,
    publish: true,
    stop: true,
    copy: true,
    delete: true,
  });
  const noTest = new Set([...BUILDER].filter((a) => a !== "agent.test"));
  expect(agentAllowed(undefined, noTest)).toMatchObject({ edit: true, test: false, draft: false, copy: false, delete: true });
});
