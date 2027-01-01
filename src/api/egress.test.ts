// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { addressOf, admits, neverAllowed, OFFERED_ROUTE_KINDS, publicAddress, sameAddress } from "./egress";

test("loopback, unspecified, link-local, multicast and metadata addresses are never allowed (M10)", () => {
  for (const target of ["localhost", "LOCALHOST.", "ollama.localhost", "127.0.0.1", "127.1.2.3", "0.0.0.0", "169.254.169.254", "169.254.0.0/16", "100.100.100.200", "224.0.0.1", "::1", "[::1]", "::", "fe80::1", "fd00:ec2::254", "ff02::1", "fec0::1", "fd20:ce::254", "168.63.129.16", "240.0.0.1", "255.255.255.255", "198.18.0.1", "192.0.0.8", "::7f00:1"])
    expect(neverAllowed(target), target).toBe(true);
  for (const target of ["10.0.0.20", "192.168.0.0/16", "172.16.4.5", "100.64.0.1", "fd12:3456::1", "ollama.internal", "api.example.com"])
    expect(neverAllowed(target), target).toBe(false);
});

test("a provider's base address gives the host and port its calls reach", () => {
  expect(addressOf("http://10.0.0.20:11434")).toEqual({ host: "10.0.0.20", port: 11434 });
  expect(addressOf(" https://Ollama.Internal/v1 ")).toEqual({ host: "ollama.internal", port: 443 });
  expect(addressOf("http://ollama.internal")).toEqual({ host: "ollama.internal", port: 80 });
  expect(addressOf("http://[fd12::1]:8080")).toEqual({ host: "fd12::1", port: 8080 });
  expect(addressOf("ollama.internal:11434")).toBeNull();
  expect(addressOf("not an address")).toBeNull();
});

test("an entry matches its address as the runner compares it, and admits a workspace for every kind asked", () => {
  const entry = { target: "Ollama.Internal.", port: 11434, tenants: ["ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61"], route_kinds: ["provider", "key_test"] as ("provider" | "key_test")[], reason: "Lab" };
  expect(sameAddress(entry, "ollama.internal", 11434)).toBe(true);
  expect(sameAddress(entry, "ollama.internal", 80)).toBe(false);
  expect(admits(entry, "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61", ["provider", "key_test"])).toBe(true);
  expect(admits(entry, "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62", ["provider"])).toBe(false);
  expect(admits({ ...entry, tenants: "all" }, "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a62", ["key_test"])).toBe(true);
  expect(admits(entry, "ten_0193f1a05c2b7e4d8a9b1c2d3e4f5a61", ["mcp"])).toBe(false);
});

test("an IP target outside the private ranges is public: it needs no entry and the kernel takes none (review of #425)", () => {
  for (const target of ["8.8.8.8", "1.1.1.0/24", "10.0.0.0/7", "172.32.0.1", "100.128.0.1", "2001:db8::1", "fc00::/6"]) expect(publicAddress(target), target).toBe(true);
  for (const target of ["10.0.0.20", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "fd12::5", "fc00::/7", "ollama.internal", "localhost", "127.0.0.1"])
    expect(publicAddress(target), target).toBe(false);
});

test("mail is not offered to new entries while the runner refuses it (review of #425)", () => {
  expect(OFFERED_ROUTE_KINDS).not.toContain("mail");
  expect(OFFERED_ROUTE_KINDS).toHaveLength(9);
});
