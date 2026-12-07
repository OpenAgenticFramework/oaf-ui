// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** A change-risk card read back into words, and a request digest left out (OpenAgenticFramework#646). */
import { expect, test } from "vitest";
import { readChangeRisk, withoutDigest } from "./changeRisk";

const BODY =
  "The assistant wants to call agents.update_draft on agt_e2c0c353, which has been published. It changes: examples, input_schema (widens what it can do or reach), output_schema, prompt. Approve to let this change be written to its next version; reject to refuse it.";

test("the platform's change-risk text is read into its target and fields, risky ones marked", () => {
  expect(readChangeRisk("Approve agents.update_draft", BODY)).toEqual({
    tool: "agents.update_draft",
    target: "agt_e2c0c353",
    changes: [
      { element: "examples", risky: false },
      { element: "input_schema", risky: true },
      { element: "output_schema", risky: false },
      { element: "prompt", risky: false },
    ],
  });
});

test("any other card is left as the platform wrote it", () => {
  expect(readChangeRisk("Approve agents.update_draft", "The run wants to call agents.update_draft, which writes or acts.")).toBeNull();
  expect(readChangeRisk("Approve workflows.update", BODY)).toBeNull();
  expect(readChangeRisk("Publish Triage", BODY)).toBeNull();
});

test("a request digest is left out of the text, and nothing else is", () => {
  expect(withoutDigest("Run a test of Triage with the sample.\nRequest digest: sha256:0123abcd")).toBe("Run a test of Triage with the sample.");
  expect(withoutDigest("Run a test (request digest: `sha256:ffee`) of Triage.")).toBe("Run a test of Triage.");
  expect(withoutDigest("Nothing to hide here.")).toBe("Nothing to hide here.");
});
