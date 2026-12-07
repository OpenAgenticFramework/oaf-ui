// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A change-risk card in words** (OpenAgenticFramework#646). The platform asks before the assistant
 * changes a published agent or workflow in a way that widens it, and words the card itself: "Approve
 * agents.update_draft" over "The assistant wants to call agents.update_draft on agt_…, which has
 * been published. It changes: examples, input_schema (widens what it can do or reach), …". A person
 * should read the agent's name and plain field names instead.
 *
 * `readChangeRisk` reads that text back into its parts, and only when it is exactly that shape: any
 * other card is shown as the platform wrote it. The platform's text stays one click away on the card.
 */
export interface ChangeRisk {
  tool: string;
  target: string;
  changes: { element: string; risky: boolean }[];
}

const SUBJECT = /^Approve ([a-z0-9_.]+)$/;
const DESCRIPTION = /^The assistant wants to call ([a-z0-9_.]+) on ([A-Za-z0-9_]+), which has been published\. It changes: (.+)\. Approve to let this change be written to its next version; reject to refuse it\.$/;
const RISKY = " (widens what it can do or reach)";

export function readChangeRisk(subject: string, description: string): ChangeRisk | null {
  const s = SUBJECT.exec(subject);
  const d = DESCRIPTION.exec(description.trim());
  if (!s || !d || s[1] !== d[1]) return null;
  const changes = d[3].split(", ").map((part) => (part.endsWith(RISKY) ? { element: part.slice(0, -RISKY.length), risky: true } : { element: part, risky: false }));
  if (changes.some((c) => !/^[a-z0-9_]+$/.test(c.element))) return null;
  return { tool: d[1], target: d[2], changes };
}

/**
 * `text` without a request digest ("Request digest: sha256:…", OpenAgenticFramework#646): a test-run
 * request names the input it is bound to by its hash, which tells a person nothing. The card keeps
 * the full text behind its details.
 */
export function withoutDigest(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t]*\(?\brequest[ _]digest\b\s*[:=]?\s*`?sha256:[0-9a-f]+`?\)?\.?/gi, ""))
    .filter((line, i, all) => line.trim() !== "" || all[i] === "")
    .join("\n")
    .trim();
}
