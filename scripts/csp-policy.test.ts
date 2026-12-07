// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { allows, checkCss, checkHtml, checkJs, parsePolicy, policyText } from "./csp-policy";

const conf = readFileSync("security-headers.conf", "utf8");
const policy = parsePolicy(policyText(conf, "https://api.example.test"));

describe("the served policy", () => {
  test("is tight where the issue asks: no inline or eval script, no framing, no plugins", () => {
    expect(policy.get("script-src")).toEqual(["'self'"]);
    expect(policy.get("frame-ancestors")).toEqual(["'none'"]);
    expect(policy.get("object-src")).toEqual(["'none'"]);
    expect(policy.get("base-uri")).toEqual(["'none'"]);
  });

  test("lets the page reach the API origin it was started with, and no other", () => {
    expect(policy.get("connect-src")).toEqual(["'self'", "https://api.example.test"]);
    expect(allows(policy, "connect-src", "https://api.example.test/v1/me")).toBe(true);
    expect(allows(policy, "connect-src", "https://evil.example.test/x")).toBe(false);
  });

  test("with no API origin (same origin), connect-src is 'self' alone", () => {
    expect(parsePolicy(policyText(conf)).get("connect-src")).toEqual(["'self'"]);
  });
});

const CLEAN = `<!doctype html><html><head>
<script type="module" crossorigin src="/assets/index-a.js"></script>
<link rel="modulepreload" crossorigin href="/assets/i18n-b.js">
<link rel="stylesheet" crossorigin href="/assets/index-c.css">
</head><body><div id="root"></div></body></html>`;

describe("checkHtml", () => {
  test("passes the shape Vite builds today", () => {
    expect(checkHtml(policy, "index.html", CLEAN)).toEqual([]);
  });

  test("passes a preload from this origin", () => {
    const html = CLEAN.replace("</head>", '<link rel="preload" as="font" href="/assets/a.woff2" crossorigin></head>');
    expect(checkHtml(policy, "index.html", html)).toEqual([]);
  });

  test.each([
    ["an inline script", "<script>window.x = 1</script>", "inline <script>"],
    ["an inline module script", '<script type="module">import "/a.js"</script>', "inline <script>"],
    ["an inline event handler", '<body onload="go()">', "inline event handler"],
    ["another origin's script", '<script src="https://cdn.example.com/a.js"></script>', "not allowed by script-src"],
    ["a protocol-relative script", '<script src="//cdn.example.com/a.js"></script>', "not allowed by script-src"],
    ["another origin's stylesheet", '<link rel="stylesheet" href="https://fonts.example.com/css">', "not allowed by style-src"],
    ["another origin's preload", '<link rel="modulepreload" href="https://cdn.example.com/a.js">', "not allowed by script-src"],
    ["another origin's image", '<img src="https://img.example.com/a.png">', "not allowed by img-src"],
    ["another origin's preloaded font", '<link rel="preload" as="font" href="https://fonts.example.com/a.woff2" crossorigin>', "not allowed by font-src"],
    ["another origin's preloaded script", '<link rel="preload" as="script" href="https://cdn.example.com/a.js">', "not allowed by script-src"],
    ["another origin's preloaded style", '<link rel="preload" as="style" href="https://cdn.example.com/a.css">', "not allowed by style-src"],
    ["another origin's prefetch", '<link rel="prefetch" href="https://cdn.example.com/next.js">', "not allowed by default-src"],
    ["any frame", '<iframe src="/inner.html"></iframe>', "not allowed by frame-src"],
  ])("fails on %s", (_name, html, problem) => {
    const found = checkHtml(policy, "index.html", CLEAN.replace("</head>", `${html}</head>`));
    expect(found.map((f) => f.problem).join("\n")).toContain(problem);
  });
});

describe("checkCss", () => {
  test("passes this origin's fonts and images, data: images, and fragment references", () => {
    const css = `@font-face{src:url(/assets/a.woff2)}.x{background:url("data:image/svg+xml,%3Csvg%3E")}.y{mask:url(#m)}`;
    expect(checkCss(policy, "a.css", css)).toEqual([]);
  });

  test.each([
    ["another origin's font", "@font-face{src:url(https://fonts.example.com/a.woff2)}", "font-src"],
    ["another origin's image", ".x{background:url('https://img.example.com/a.png')}", "img-src"],
    ["another origin's @import", '@import url("https://fonts.example.com/css");', "style-src"],
  ])("fails on %s", (_name, css, directive) => {
    expect(checkCss(policy, "a.css", css).map((f) => f.problem).join("\n")).toContain(directive);
  });
});

describe("checkJs", () => {
  test("passes code that does not evaluate strings, including a method named eval", () => {
    expect(checkJs(policy, "a.js", "const r = engine.eval(x); retrieval(y);")).toEqual([]);
  });

  test.each([
    ["new Function", 'const f = new Function("a", "return a")'],
    ["eval", "const v = eval(text)"],
  ])("fails on %s", (_name, js) => {
    expect(checkJs(policy, "a.js", js)).toHaveLength(1);
  });
});
