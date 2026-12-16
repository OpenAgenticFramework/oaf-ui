// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * What a run answered, read the same way wherever a run is shown (the run page, the live run card
 * in Run, Chat and Test): the text answer, or the structured one of an agent with an output schema.
 */
import type { Run, RunEvent } from "../../api/runs";

/** The answer a succeeded run produced, from the run's output or the event that carried it. */
export function answerOf(run: Run | undefined, events: readonly RunEvent[]): string | null {
  const fromRun = (run?.output as { answer?: unknown } | null | undefined)?.answer;
  if (typeof fromRun === "string" && fromRun !== "") return fromRun;
  for (const event of [...events].reverse()) {
    const answer = (event.payload as { answer?: unknown }).answer;
    if (event.type === "run.output.produced" && typeof answer === "string" && answer !== "") return answer;
  }
  return null;
}

/**
 * The structured answer of an agent with an output schema (OpenAgenticFramework#601): `data` on an
 * output that carries no text `answer`. An agent without a schema answers in text and may put a pull
 * request under `data` beside it, which is not an answer to show as fields.
 */
export function structuredOf(run: Run | undefined, events: readonly RunEvent[]): unknown {
  const pick = (output: unknown, interim: boolean): unknown => {
    if (output === null || typeof output !== "object") return undefined;
    const { answer, data } = output as { answer?: unknown; data?: unknown };
    if (typeof answer === "string" && answer !== "") return undefined;
    if (data === undefined || data === null) return undefined;
    // A schema-less agent's *interim* output carries only its pull request under `data`, with its
    // text still to come. Its final output always has the text, so a run's own output with no
    // `answer` is a schema agent's, whatever its fields are called.
    if (interim && typeof data === "object" && !Array.isArray(data) && Object.keys(data).length === 1 && "pull_request" in data) return undefined;
    return data;
  };
  const fromRun = pick(run?.output, false);
  if (fromRun !== undefined) return fromRun;
  for (const event of [...events].reverse()) {
    if (event.type !== "run.output.produced") continue;
    const found = pick(event.payload, true);
    if (found !== undefined) return found;
  }
  return undefined;
}
