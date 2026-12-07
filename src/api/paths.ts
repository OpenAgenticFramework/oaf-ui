// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The operations the client can call: oaf-api's published document (`schema.d.ts`) plus the few
 * operations it does not publish yet (`schema.pending.d.ts`, from `openapi/pending.json`, empty while
 * the pin carries every operation a screen calls). The two path sets are disjoint; delete a pending
 * entry the day oaf-api publishes it.
 */
import type { paths as published } from "./schema";
import type { paths as pending } from "./schema.pending";

export type paths = published & pending;
