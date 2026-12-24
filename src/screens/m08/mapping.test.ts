// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { acceptCompletion, completionAt, defaultReference, fieldReference, fieldsOf, freeKey, referencedPath, selector, tokenize } from "./mapping";

const items = [{ name: "Ada", contact: { email: "a@x.test", "first-name": "Ada" }, tags: ["vip"], score: 1 }, { name: "Ben", vip: null }];

test("fieldsOf lists every path once, nested objects walked, lists as leaves", () => {
  const paths = fieldsOf(items).map((f) => `${f.path.join(".")}:${f.type}`);
  expect(paths).toEqual(["name:string", "contact:object", "contact.email:string", "contact.first-name:string", "tags:array", "score:number", "vip:null"]);
});

test("the picker writes a holed reference; a non-identifier key is indexed", () => {
  expect(fieldReference(["contact", "email"])).toBe("{{ item.contact.email }}");
  expect(fieldReference(["contact", "first-name"])).toBe('{{ item.contact["first-name"] }}');
});

test("a list or an object is picked whole: a hole would make it text (oaf-ui#272)", () => {
  expect(fieldReference(["files"], "array")).toBe("item.files");
  expect(fieldReference(["contact"], "object")).toBe("item.contact");
  expect(fieldReference(["score"], "number")).toBe("{{ item.score }}");
  expect(defaultReference(["files"], "", "array")).toBe("item.?files.orValue([])");
  expect(defaultReference(["files"], '["a"]', "array")).toBe('item.?files.orValue(["a"])');
  expect(defaultReference(["files"], '["{{x"]', "array")).toBe('item.?files.orValue(["{\\u007bx"])');
  expect(defaultReference(["files"], "{}", "array")).toBe("item.?files.orValue([])");
  expect(defaultReference(["contact"], "nobody", "object")).toBe("item.?contact.orValue({})");
  // A whole expression somebody typed stays whole, so a number keeps its type.
  expect(defaultReference(["score"], "0", "number", true)).toBe("item.?score.orValue(0)");
});

test("use a default when missing writes the optional form, the literal typed by the field's type", () => {
  expect(defaultReference(["contact", "email"], "none")).toBe('{{ item.?contact.?email.orValue("none") }}');
  expect(defaultReference(["score"], "0", "number")).toBe("{{ item.?score.orValue(0) }}");
  expect(defaultReference(["score"], "zero", "number")).toBe('{{ item.?score.orValue("zero") }}');
  expect(defaultReference(["vip"], "false", "boolean")).toBe("{{ item.?vip.orValue(false) }}");
  expect(selector(["a-b"], true)).toBe('item[?"a-b"]');
});

test("referencedPath reads back what the picker and the default form write, and nothing else", () => {
  expect(referencedPath(fieldReference(["contact", "first-name"]))).toEqual({ path: ["contact", "first-name"], optional: false, whole: false });
  expect(referencedPath(defaultReference(["contact", "email"], "x"))).toEqual({ path: ["contact", "email"], optional: true, whole: false });
  expect(referencedPath(fieldReference(["tags"], "array"))).toEqual({ path: ["tags"], optional: false, whole: true });
  expect(referencedPath(defaultReference(["tags"], "", "array"))).toEqual({ path: ["tags"], optional: true, whole: true });
  expect(referencedPath("{{ item.a }} and {{ item.b }}")).toBeNull();
  for (const text of ['[["a]b"],{"c":{"d":")"}}]', '["{{x"]']) {
    expect(referencedPath(defaultReference(["tags"], text, "array"))).toEqual({ path: ["tags"], optional: true, whole: true });
  }
  expect(referencedPath("item.a + 1")).toBeNull();
  // More than one field with its default: a person's own expression, never to be replaced by one.
  for (const typed of ["item.a.orValue(1) + item.b.orValue(2)", "item.?n.orValue(0) > size(item.tags)", 'item.a.orValue("x").startsWith("y")', "{{ item.a.orValue(1) }} and {{ item.b.orValue(2) }}"]) {
    expect(referencedPath(typed)).toBeNull();
  }
});

test("tokenize keeps every character, marks holes and the item variable", () => {
  const text = 'Hi {{ item.name + "!" }}, {{ 42 }}';
  const tokens = tokenize(text);
  expect(tokens.map((t) => t.text).join("")).toBe(text);
  expect(tokens.filter((t) => t.kind === "hole").map((t) => t.text)).toEqual(["{{", "}}", "{{", "}}"]);
  expect(tokens.find((t) => t.kind === "item")?.text).toBe("item");
  expect(tokens.find((t) => t.kind === "string")?.text).toBe('"!"');
  expect(tokens.find((t) => t.kind === "number")?.text).toBe("42");
  // An unclosed hole and a whole expression keep every character too.
  for (const t of ["{{ item.na", "item.score > 3 && true"]) expect(tokenize(t).map((x) => x.text).join("")).toBe(t);
});

test("completion offers the item's field names after item., nested, filtered by what is typed", () => {
  const fields = fieldsOf(items);
  expect(completionAt("{{ item.", 8, fields)?.options).toEqual(["name", "contact", "tags", "score", "vip"]);
  expect(completionAt("{{ item.co", 10, fields)).toEqual({ from: 8, prefix: "co", options: ["contact"] });
  // A key that is not an identifier cannot follow a dot, so it is not offered there.
  expect(completionAt("{{ item.contact.", 16, fields)?.options).toEqual(["email"]);
  expect(completionAt("{{ item.?contact.", 17, fields)?.options).toEqual(["email"]);
  // Outside a hole of holed text, nothing.
  expect(completionAt("{{ item.name }} item.", 21, fields)).toBeNull();
  const c = completionAt("{{ item.co }}", 10, fields)!;
  expect(acceptCompletion("{{ item.co }}", 10, c, "contact")).toEqual({ text: "{{ item.contact }}", caret: 15 });
});

test("freeKey makes a valid, unused mapping key", () => {
  expect(freeKey("email", ["email"])).toBe("email_2");
  expect(freeKey("first-name", [])).toBe("first_name");
  expect(freeKey("1st", [])).toBe("f_1st");
});
