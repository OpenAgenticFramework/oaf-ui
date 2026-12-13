// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The parts of export and import that are decisions rather than drawing (oaf-ui#73): reading a
 * chosen file, every refusal in plain words, what the review calls a dependency, and the body an
 * import sends.
 *
 * The refusal tests assert the **resolved text**, in both languages, not the key: a key that
 * resolves to itself is what a missing translation looks like, and `expect(key).toBe(key)` ticks.
 */
import { describe, expect, test } from "vitest";
import { bundleAgent, bundleWorkflow } from "../../api/fake.definitions";
import { i18n, translate, type Language } from "../../i18n";
import {
  addedBecauseUsed,
  answersComplete,
  bundleFileName,
  importBody,
  leftOutOf,
  leftOutText,
  mayHoldSecretsOf,
  modelFromValue,
  modelValue,
  noAnswers,
  readBundle,
  refusalOf,
  type DefinitionBundle,
  type ImportPreview,
} from "./portability";

/** An error body in the one shape every service answers with. */
const refusal = (code: string, details: Record<string, unknown> = {}) => ({
  error: { code, message: code, message_key: code, details, request_id: "req_1" },
});

/** What `refusalOf` would put on screen, in `lang`. */
function said(error: ReturnType<typeof refusal>, lang: Language = "en"): string | null {
  const found = refusalOf(error);
  return found === null ? null : translate(lang, found.key, found.vars ?? {});
}

const bundle = (over: Partial<DefinitionBundle> = {}): DefinitionBundle => ({ format_version: 1, ...over });

describe("reading a chosen file", () => {
  test("an export is read whatever its format version, so the service can name the version", () => {
    const read = readBundle(JSON.stringify({ format_version: 9, agents: [] }));
    expect(read).toEqual({ bundle: { format_version: 9, agents: [] } });
  });

  test("something that is not JSON, or not an export, says which", () => {
    expect(readBundle("not json at all")).toEqual({ problem: "not_json" });
    expect(readBundle("")).toEqual({ problem: "not_json" });
    // Valid JSON, but not an object with a format version.
    expect(readBundle("[]")).toEqual({ problem: "not_a_bundle" });
    expect(readBundle("null")).toEqual({ problem: "not_a_bundle" });
    expect(readBundle('"a string"')).toEqual({ problem: "not_a_bundle" });
    expect(readBundle("{}")).toEqual({ problem: "not_a_bundle" });
    expect(readBundle('{"format_version": "1"}')).toEqual({ problem: "not_a_bundle" });
    expect(readBundle('{"format_version": 1.5}')).toEqual({ problem: "not_a_bundle" });
    expect(readBundle('{"format_version": 0}')).toEqual({ problem: "not_a_bundle" });
  });

  test("each way a file is not read has words of its own in both languages", () => {
    for (const problem of ["not_json", "not_a_bundle", "file_too_big"] as const)
      for (const lang of ["en", "es"] as const) {
        const text = translate(lang, `portability.${problem}`);
        expect(text, `${lang} ${problem}`).not.toBe(`portability.${problem}`);
        expect(text.length, `${lang} ${problem}`).toBeGreaterThan(20);
      }
  });
});

describe("a refusal in plain words", () => {
  test("every reason request.validation carries is said, and differently", () => {
    const reasons = ["unsupported", "too_many_items", "empty", "required", "duplicate_name", "unknown_reference", "holds_an_identifier", "too_deep", "missing", "unknown"];
    const texts = reasons.map((reason) => said(refusal("request.validation", { reason })));
    for (const [i, text] of texts.entries()) {
      expect(text, reasons[i]).not.toBeNull();
      expect(text, reasons[i]).not.toContain("portability.");
    }
    // Eleven codes-in-one is the whole point: no two reasons may read the same.
    expect(new Set(texts).size).toBe(reasons.length);
    // And each is translated, not echoed back from the English catalogue.
    for (const reason of reasons) expect(said(refusal("request.validation", { reason }), "es"), reason).not.toBe(said(refusal("request.validation", { reason })));
  });

  test("the newer-release file points at the two ways out rather than only at the file", () => {
    expect(said(refusal("request.validation", { reason: "unsupported" }))).toContain("newer release");
    expect(said(refusal("request.validation", { reason: "unsupported" }))).toMatch(/upgrade/i);
  });

  test("a wrong connection kind names the kind the blank wants when the details do", () => {
    expect(said(refusal("request.validation", { reason: "connection_kind", expected: "gmail" }))).toContain("gmail");
    // No kind named, or one that is not a plain name, still says the useful half.
    expect(said(refusal("request.validation", { reason: "connection_kind" }))).toBe("That account is the wrong kind for this blank.");
    expect(said(refusal("request.validation", { reason: "connection_kind", expected: "<b>x</b>" }))).toBe("That account is the wrong kind for this blank.");
  });

  test("a reason this release has never heard of is still a refusal about the file", () => {
    expect(said(refusal("request.validation", { reason: "something_new" }))).toBe("The file cannot be read.");
    expect(said(refusal("request.validation"))).toBe("The file cannot be read.");
  });

  test("too large names the limit the service sent, and reads without it", () => {
    expect(said(refusal("request.too_large", { limit: 1048576 }))).toContain("1048576");
    expect(said(refusal("request.too_large"))).not.toContain("{limit}");
    expect(said(refusal("request.too_large"))).toMatch(/fewer things/);
  });

  test("a missing tool or step kind lists everything this install lacks, in either detail shape", () => {
    expect(said(refusal("tool.version_not_found", { missing: ["email.send@2", "web.fetch@3"] }))).toContain("email.send@2, web.fetch@3");
    // The preview's own row shape, should the error carry it.
    expect(said(refusal("workflow.node_kind_not_found", { missing: [{ kind: "node_kind", ref: "tool.call@2" }] }))).toContain("tool.call@2");
    expect(said(refusal("workflow.node_kind_not_found", { missing: ["output.message@1"] }))).toMatch(/step kinds/);
  });

  test("a missing list with nothing nameable in it falls back, rather than saying an empty list", () => {
    expect(refusalOf(refusal("tool.version_not_found", {}))).toBeNull();
    expect(refusalOf(refusal("tool.version_not_found", { missing: [] }))).toBeNull();
    expect(refusalOf(refusal("tool.version_not_found", { missing: [{ nope: 1 }] }))).toBeNull();
  });

  test("the codes whose own words already say it are left to the general message", () => {
    for (const code of ["auth.forbidden", "agent.not_found", "connection.not_found", "connection.use_forbidden", "provider.not_found"]) {
      expect(refusalOf(refusal(code)), code).toBeNull();
      // Which is only right because the catalogue does say them.
      expect(i18n.exists(`errors.${code}`), code).toBe(true);
    }
  });

  test("a workflow that went away is said here, because the catalogue has no words for that code", () => {
    expect(i18n.exists("errors.workflow.not_found")).toBe(false);
    expect(said(refusal("workflow.not_found"))).toMatch(/was not found/);
  });

  test("anything unforeseen reaches the general fallback with its request id", () => {
    expect(refusalOf(refusal("something.nobody.wrote"))).toBeNull();
  });
});

describe("what the review shows", () => {
  const file = bundle({
    agents: [bundleAgent({ name: "Reader" }), bundleAgent({ name: "Summariser", left_out: ["knowledge_files", "notes"] })],
    workflows: [bundleWorkflow({ name: "Digest", may_hold_secrets: ["settings.vars.api_key"] })],
  });

  test("what goes in beyond the pick is read from the answer, not guessed", () => {
    expect(addedBecauseUsed(file, { agents: ["Reader"], workflows: ["Digest"] })).toEqual({ agents: ["Summariser"], workflows: [] });
    // Nothing picked by name (one workflow asked for by id) still lists the file's whole contents.
    expect(addedBecauseUsed(file, { agents: [], workflows: [] })).toEqual({ agents: ["Reader", "Summariser"], workflows: ["Digest"] });
    expect(addedBecauseUsed(bundle(), { agents: [], workflows: [] })).toEqual({ agents: [], workflows: [] });
  });

  test("only the items that left something behind are listed as leaving something behind", () => {
    expect(leftOutOf(file)).toEqual([{ name: "Summariser", things: ["knowledge_files", "notes"] }]);
    expect(leftOutOf(bundle())).toEqual([]);
  });

  test("the password warning names the item and where to look in it", () => {
    expect(mayHoldSecretsOf(file)).toEqual([{ name: "Digest", where: ["settings.vars.api_key"] }]);
  });

  test("a left-out thing with words of its own gets them, and one without is still named", () => {
    const t = (key: string) => translate("en", key);
    const exists = (key: string) => i18n.exists(key);
    expect(leftOutText(t, exists, "knowledge_files")).toBe("its knowledge files");
    expect(leftOutText(t, exists, "pinned_samples_of_some_future_kind")).toBe("pinned_samples_of_some_future_kind");
  });

  test("the file is named for the day it was made", () => {
    expect(bundleFileName(new Date(2026, 11, 7))).toBe("oaf-definitions-2026-12-07.json");
  });
});

describe("the import body", () => {
  const preview: ImportPreview = {
    format_version: 1,
    agents: ["Reader"],
    workflows: ["Digest"],
    connections: [{ name: "mailbox", kind: "gmail" }],
    models: [{ name: "writer", model_name: "model-1", provider_kind: "openai" }],
  };

  test("nothing is sent until every blank is answered", () => {
    const answers = noAnswers();
    expect(answersComplete(preview, answers)).toBe(false);
    answers.connections.mailbox = "conn_1";
    expect(answersComplete(preview, answers)).toBe(false);
    answers.models.writer = { provider_id: "prv_1", model_name: "model-9" };
    expect(answersComplete(preview, answers)).toBe(true);
    // A blank answered with nothing is not answered.
    answers.connections.mailbox = "";
    expect(answersComplete(preview, answers)).toBe(false);
  });

  test("a file with no blanks is complete as it stands", () => {
    expect(answersComplete({ format_version: 1 }, noAnswers())).toBe(true);
  });

  test("only the blanks the file lists are sent, so a stale answer cannot make an unknown one", () => {
    const answers = { connections: { mailbox: "conn_1", gone: "conn_2" }, models: { writer: { provider_id: "prv_1", model_name: "model-9" }, old: { provider_id: "prv_2", model_name: "x" } } };
    const file = bundle({ agents: [bundleAgent({ name: "Reader" })] });
    expect(importBody(file, preview, answers)).toEqual({
      bundle: file,
      connections: { mailbox: "conn_1" },
      models: { writer: { provider_id: "prv_1", model_name: "model-9" } },
    });
  });

  test("a model choice survives a trip through one select value", () => {
    const choice = { provider_id: "prv_1", model_name: "gpt-4o/mini" };
    expect(modelFromValue(modelValue(choice))).toEqual(choice);
    expect(modelFromValue("")).toBeUndefined();
    expect(modelFromValue("nothing-separated")).toBeUndefined();
  });
});
