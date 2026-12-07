// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, test } from "vitest";

// scripts/runtime-config.sh as the container runs it at start: what it writes for the CSP's
// connect-src from each shape of OAF_API_BASE_URL (oaf-ui#188).
const dir = mkdtempSync(join(tmpdir(), "oaf-runtime-config-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function originFor(url: string): string {
  execFileSync("sh", ["scripts/runtime-config.sh", dir, dir], { env: { ...process.env, OAF_API_BASE_URL: url } });
  const line = readFileSync(join(dir, "api-origin.conf"), "utf8");
  const m = /^set \$oaf_api_origin "([^"]*)";\n$/.exec(line);
  if (!m) throw new Error(`unexpected api-origin.conf: ${line}`);
  return m[1];
}

test.each([
  ["https://api.example.com", "https://api.example.com"],
  ["https://api.example.com/v1/", "https://api.example.com"],
  ["https://api.example.com?version=1", "https://api.example.com"],
  ["https://api.example.com#frag", "https://api.example.com"],
  ["https://api.example.com:8443/v1?x=1#y", "https://api.example.com:8443"],
  ["http://192.168.1.10:18000", "http://192.168.1.10:18000"],
  ["http://[::1]:8000/", "http://[::1]:8000"],
  ["HTTPS://API.example.com", "HTTPS://API.example.com"],
  // Protocol-relative: a scheme-less host source, which CSP matches against the page's own scheme.
  ["//api.example.com:8000/v1", "api.example.com:8000"],
  ["//api.example.com?x", "api.example.com"],
])("%s -> %s", (url, origin) => {
  expect(originFor(url)).toBe(origin);
});

test.each([
  ["a relative path (this page's origin, already 'self')", "/api"],
  ["userinfo", "http://user:pw@api.example.com"],
  ["another scheme", "ftp://api.example.com"],
  ["a quote that would end the nginx string", 'http://x";evil'],
  ["a brace and a semicolon", "http://x;}server{"],
  ["a backslash in the host", "https://a.b\\x"],
])("writes no origin for %s", (_name, url) => {
  expect(originFor(url)).toBe("");
});

test("reads only the first line of the value", () => {
  expect(originFor("https://a.example.com\nhttps://b.example.com")).toBe("https://a.example.com");
});

test("still writes config.json with the value as given", () => {
  originFor("https://api.example.com?version=1");
  expect(JSON.parse(readFileSync(join(dir, "config.json"), "utf8"))).toEqual({ apiBaseUrl: "https://api.example.com?version=1" });
});
