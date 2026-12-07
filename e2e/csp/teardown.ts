// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { existsSync, readFileSync } from "node:fs";
import { CONTROL_MARK } from "./control";

/**
 * Fails the run on any CSP violation a page reported, other than the deliberate ones `csp.spec.ts`
 * makes (their page address carries `CONTROL_MARK`). A short wait first: a browser sends a report
 * after the violation, and the last spec's may still be on its way.
 */
export default async function teardown(): Promise<void> {
  await new Promise((r) => setTimeout(r, 1_500));
  const file = process.env.OAF_CSP_REPORT_FILE!;
  if (!existsSync(file)) throw new Error(`CSP report file ${file} is missing: the reports were never collected`);
  const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
  // A frame-ancestors report is the framing control's: nothing else in the suite puts the app in a
  // frame, and some browsers report the framed address as its origin alone, so the mark cannot be
  // read from it.
  const real = lines.filter((l) => !l.includes(CONTROL_MARK) && !l.includes('"violated-directive":"frame-ancestors"'));
  const controls = lines.length - real.length;
  if (real.length) {
    throw new Error(`${real.length} CSP violation(s) reported by the suite (${controls} deliberate control(s) ignored):\n${real.slice(0, 20).join("\n")}`);
  }
  console.log(`CSP: no violation reported by the suite (${controls} deliberate control report(s) seen)`);
}
