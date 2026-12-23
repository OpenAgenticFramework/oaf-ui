// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { admitsFiles, fileNames, withFiles } from "./attachments";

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
