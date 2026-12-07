// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { afterEach, expect, test, vi } from "vitest";
import { checkApiBaseUrl, InsecureApiOrigin, loadConfig, resetConfigCache } from "./config";

const PAGE = "http://192.168.1.10/";

afterEach(() => {
  vi.restoreAllMocks();
  resetConfigCache();
});

test.each([
  "https://api.example.com",
  "https://api.example.com:8443/base/",
  "http://localhost:8000",
  "http://LOCALHOST:8000",
  "http://ui.localhost:8000",
  "http://127.0.0.1:8000",
  "http://127.10.0.1",
  "http://[::1]:8000",
])("accepted silently: %s", (raw) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(checkApiBaseUrl(raw, PAGE)).toBe(raw);
  expect(warn).not.toHaveBeenCalled();
});

test.each([
  "http://192.168.1.10:8000", // a LAN test install
  "http://10.0.0.5",
  "http://172.16.0.1:8000",
  "http://172.31.255.254",
  "http://[fd12:3456::1]:8000",
])("accepted with a warning, a private-network literal: %s", (raw) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(checkApiBaseUrl(raw, PAGE)).toBe(raw);
  expect(warn).toHaveBeenCalledOnce();
});

test.each([
  "http://api.example.com",
  "http://api.example.com:8000/",
  "http://8.8.8.8",
  "http://172.32.0.1", // just outside 172.16/12
  "http://172.15.0.1",
  "http://192.169.0.1",
  "http://11.0.0.1",
  "http://192.168.1.1.example.com", // a name, not a literal
  "http://localhost.example.com",
  "http://[2001:db8::1]",
  "http://[fd::1]", // 00fd::, not fc00::/7
])("refused, cleartext to a public address: %s", (raw) => {
  expect(() => checkApiBaseUrl(raw, PAGE)).toThrow(InsecureApiOrigin);
  expect(() => checkApiBaseUrl(raw, PAGE)).toThrow(/is http:\/\/ on a public address: use https:\/\//);
});

test("a relative address is judged by the page it resolves against", () => {
  expect(checkApiBaseUrl("/api", "https://oaf.example.com/")).toBe("/api");
  expect(() => checkApiBaseUrl("/api", "http://oaf.example.com/")).toThrow(InsecureApiOrigin);
});

test.each(["javascript:alert(1)", "ftp://api.example.com", "data:text/plain,x"])("refused, another scheme: %s", (raw) => {
  expect(() => checkApiBaseUrl(raw, PAGE)).toThrow(/has scheme .*: use https:\/\//);
});

test("loadConfig refuses a cleartext public origin and names why", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ apiBaseUrl: "http://api.example.com/" })));
  await expect(loadConfig()).rejects.toThrow(InsecureApiOrigin);
});

test("loadConfig keeps an accepted origin, without its trailing slash", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ apiBaseUrl: "https://api.example.com/" })));
  await expect(loadConfig()).resolves.toEqual({ apiBaseUrl: "https://api.example.com" });
});

test.each([
  "https://user:pass@api.example.com",
  "https://user@api.example.com/v1",
  "http://user:pass@localhost:8000",
  "http://admin:x@192.168.1.10:18000",
])("refused, a user name or password in the address: %s", (raw) => {
  expect(() => checkApiBaseUrl(raw, PAGE)).toThrow(InsecureApiOrigin);
  expect(() => checkApiBaseUrl(raw, PAGE)).toThrow(/carries a user name or password/);
});

test("the refusal's origin carries no credential", () => {
  try {
    checkApiBaseUrl("https://user:secret@api.example.com", PAGE);
  } catch (err) {
    expect((err as InsecureApiOrigin).origin).toBe("https://api.example.com");
    expect(String(err)).not.toContain("secret");
  }
  expect.assertions(2);
});
