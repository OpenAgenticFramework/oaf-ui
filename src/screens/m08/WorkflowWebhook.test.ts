// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "vitest";
import { WEBHOOK_WORDS } from "./webhookWords";
import { curlExample, webhookOfStep } from "./WorkflowWebhook";
import type { components } from "../../api/schema";

type Trigger = components["schemas"]["Trigger"];

test("the webhook panel's words have the same keys in en and es, and none is empty", () => {
  expect(Object.keys(WEBHOOK_WORDS.es).sort()).toEqual(Object.keys(WEBHOOK_WORDS.en).sort());
  for (const lang of ["en", "es"] as const) for (const value of Object.values(WEBHOOK_WORDS[lang])) expect(value.trim()).not.toBe("");
});

test("a step's webhook is the one made from it, or the workflow's only one from a service that does not say", () => {
  const hook = (id: string, spec: Record<string, unknown>) => ({ id, kind: "webhook", spec_view: spec }) as unknown as Trigger;
  expect(webhookOfStep([hook("a", { source_node_id: "x" }), hook("b", { source_node_id: "y" })], "y")?.id).toBe("b");
  expect(webhookOfStep([hook("a", {})], "y")?.id).toBe("a");
  expect(webhookOfStep([hook("a", { source_node_id: "x" })], "y")).toBeUndefined();
  expect(webhookOfStep([hook("a", {}), hook("b", {})], "y")).toBeUndefined();
});

test("the example call signs timestamp, delivery key and body as the oaf profile does", () => {
  const signed = curlExample("https://api.example/v1/hooks/tok", "signature", "s3cret", "<secret>");
  expect(signed).toContain("SECRET='s3cret'");
  expect(signed).toContain(`printf 'v1:%s:%s:%s' "$TS" "$ID" "$BODY" | openssl dgst -sha256 -hmac "$SECRET"`);
  expect(signed).toContain('-H "OAF-Webhook-Signature: v1=$SIG" -H "Idempotency-Key: $ID"');
  expect(curlExample("u", "signature", null, "<secret>")).toContain("SECRET='<secret>'");
  expect(curlExample("u", "header_key", "k", "<key>")).toContain('-H "OAF-Webhook-Key: $KEY"');
});
