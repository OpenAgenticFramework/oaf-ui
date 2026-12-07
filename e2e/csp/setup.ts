// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** Starts the run with an empty report file, so the teardown reads this run's violations only. */
export default function setup(): void {
  const file = process.env.OAF_CSP_REPORT_FILE!;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, "");
}
