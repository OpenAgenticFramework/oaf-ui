// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** `pnpm gen:notices`: write THIRD_PARTY_NOTICES.md from the production dependency tree. */
import { writeFileSync } from "node:fs";

import { read, render, TARGET } from "./notices-policy.ts";

writeFileSync(TARGET, render(read()));
console.log(`gen:notices — wrote ${TARGET}`);
