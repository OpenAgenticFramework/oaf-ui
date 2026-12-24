// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { admitsFiles, fileNames, readStoredTurn, withFiles } from "./attachments";

const ref = (name: string) => ({ $file: `fil_${name}`, name, content_type: "application/pdf", size: 4 });

test("files go in the input beside what was given, and no file leaves the input as it was", () => {
  expect(withFiles({ message: "Read it" }, [ref("a.pdf")])).toEqual({ message: "Read it", files: [ref("a.pdf")] });
  expect(withFiles(undefined, [ref("a.pdf")])).toEqual({ files: [ref("a.pdf")] });
  expect(withFiles(undefined, [])).toBeUndefined();
  expect(withFiles({ message: "Hi" }, [])).toEqual({ message: "Hi" });
});

test("only a list made of files is said by its names", () => {
  expect(fileNames([ref("a.pdf"), ref("b.pdf")])).toBe("a.pdf, b.pdf");
  expect(fileNames([ref("a.pdf"), "b.pdf"])).toBeNull();
  expect(fileNames([])).toBeNull();
  expect(fileNames("a.pdf")).toBeNull();
});

test("a declared input takes files only when the start would not be refused for them", () => {
  expect(admitsFiles(null)).toBe(true);
  expect(admitsFiles({ type: "object", properties: { topic: { type: "string" } } })).toBe(true);
  expect(admitsFiles({ type: "object", additionalProperties: true })).toBe(true);
  expect(admitsFiles({ type: "object", properties: { topic: { type: "string" } }, additionalProperties: false })).toBe(false);
  expect(admitsFiles({ type: "object", additionalProperties: { type: "string" } })).toBe(false);
  expect(admitsFiles({ type: "object", properties: { files: { type: "string" } } })).toBe(false);
});

test("a stored turn is read back as the message and its files", () => {
  // As the engine writes it: Python's json.dumps, keys sorted, after a blank line.
  const stored = '{"files": [{"$file": "fil_a.pdf", "content_type": "application/pdf", "name": "a.pdf", "size": 4}]}';
  expect(readStoredTurn(`Read it\n\nall of it\n\n${stored}`)).toEqual({ text: "Read it\n\nall of it", files: [ref("a.pdf")] });
  expect(readStoredTurn(stored)).toEqual({ text: "", files: [ref("a.pdf")] });
  // Another key sent beside the files is still shown.
  expect(readStoredTurn(`Read it\n\n${stored.replace("{", '{"due": "May", ')}`)).toEqual({ text: 'Read it\n\n{"due":"May"}', files: [ref("a.pdf")] });
});

test("a stored turn that names no files is left exactly as it is", () => {
  for (const text of ["Read it", "One\n\nTwo", 'Use this\n\n{"files": ["a.pdf"]}', 'Use this\n\n{"a": 1}', "Use this\n\n[1]", "Use this\n\nnull", "7", ""])
    expect(readStoredTurn(text)).toEqual({ text, files: [] });
});
