// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Run this agent from code** (design 6.9, M09 `startRun`): the exact request, with **Copy**.
 *
 * - `definition: {kind: "agent", id}` with **no version**, which means the live published version at
 *   the moment the run is queued (P3S-17, Gaps 10), so the example keeps working across publishes.
 * - `input.message` is the question (M06 S0-2). `thread_key` is shown only when the agent keeps
 *   conversation memory, because a thread is refused (`agent.memory_off`) otherwise.
 * - **An API-key placeholder, never a key**: `$OAF_API_KEY` is an environment variable the reader
 *   sets; nothing secret is ever placed in this text.
 */
import { Code2, Copy } from "lucide-react";
import { useId } from "react";
import { useSessionHolder } from "../../api/react";
import { Button } from "../../ds/components/button";
import { useT } from "../../i18n";
import type { Agent } from "./agents";
import { useCopy } from "./entryPoints";
import { addCatalogue } from "../../i18n/lazy";
import agentTriggersWords from "../../i18n/lazy/agentTriggers.json";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";

addCatalogue(agentTriggersWords);
addCatalogue(agentsScreenWords);

/** The body of the example's request, as an object: what `apiExample` prints and a test can send. */
export function exampleBody(agent: Pick<Agent, "id" | "memory">, message: string): Record<string, unknown> {
  return {
    definition: { kind: "agent", id: agent.id },
    input: { message },
    ...(agent.memory?.conversation ? { thread_key: "customer-42" } : {}),
  };
}

export function apiExample(baseUrl: string, agent: Pick<Agent, "id" | "memory">, message: string): string {
  const body = JSON.stringify(exampleBody(agent, message), null, 2).replace(/'/g, "'\\''");
  return [
    `curl -X POST ${baseUrl}/v1/runs \\`,
    `  -H "Authorization: Bearer $OAF_API_KEY" \\`,
    `  -H "Content-Type: application/json" \\`,
    `  -d '${body}'`,
  ].join("\n");
}

export function ApiExample({ agent }: { agent: Agent }) {
  const t = useT();
  const id = useId();
  const session = useSessionHolder();
  const [copied, copy] = useCopy();
  const text = apiExample(session.baseUrl, agent, t("agents.entry.example_message"));
  return (
    <section aria-labelledby={`${id}-api`} className="grid gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 id={`${id}-api`} className="flex items-center gap-2 text-base font-semibold">
        <Code2 aria-hidden className="size-4" />
        {t("agents.entry.api_title")}
      </h2>
      <p className="text-sm text-fg-muted">{t("agents.entry.api_body")}</p>
      <pre className="overflow-x-auto rounded-md border border-border bg-surface-muted p-3 font-mono text-xs" data-testid="api-example" tabIndex={0} aria-label={t("agents.entry.api_title")}>
        {text}
      </pre>
      <Button size="sm" variant="secondary" className="w-fit" onClick={() => void copy(text)}>
        <Copy aria-hidden />
        {copied ? t("agents.entry.copied") : t("agents.entry.copy_example")}
      </Button>
      <p className="text-xs text-fg-muted">{t("agents.entry.api_key_note")}</p>
    </section>
  );
}
