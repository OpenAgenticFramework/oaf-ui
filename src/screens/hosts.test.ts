// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { hostValid } from "./hosts";

test("a_host_is_a_full_name_or_an_ip_address", () => {
  const longest = `${"a".repeat(63)}.${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`;
  for (const ok of ["api.example.com", "API.example.com", "xn--bcher-kva.example", "8.8.8.8", "2606:4700:4700::1111", longest]) {
    expect(hostValid(ok), ok).toBe(true);
  }
});

test("what_the_service_refuses_is_refused_as_it_is_typed", () => {
  for (const bad of [
    "*.example.com",
    "api.*.example.com",
    "api.example.com:8443",
    "https://api.example.com",
    "api.example.com/v1",
    "api example.com",
    " api.example.com",
    "localhost",
    "my_host.example.com",
    "-api.example.com",
    "api..example.com",
    "10.0.1",
    "",
    `${"a".repeat(64)}.example.com`,
    `${"a.".repeat(126)}aa`,
  ]) {
    expect(hostValid(bad), JSON.stringify(bad)).toBe(false);
  }
});
