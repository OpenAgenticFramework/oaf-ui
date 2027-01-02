// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A step's Input and Output, in one box** (runs step 2, ph3 section 3): the one place a step's input and output are
 * shown, on a workflow run and an agent run alike. Two tabs, "Input" and "Output", and Copy for the tab shown.
 *
 * - **ARIA tabs** (`tablist` / `tab` / `tabpanel`, `aria-selected`, roving tabindex; Left, Right, Home and End move
 *   and choose): the two switch which content one region shows, and only one can be on.
 * - **The active tab is filled** with the accent, semibold, with a check mark (`.oaf-iotab`), so it does not rest
 *   on colour or an underline alone (AA in light and dark; Highlight in forced colours).
 * - Which tab opens is the page's (`ioFor`): Output, Input while the step works and has no output yet, or the
 *   person's own choice, kept while they move between steps.
 * - A value is shown as indented JSON, credential-named fields masked and the text capped (`payload.ts`); Copy
 *   copies exactly what is shown. A tab with nothing to show says why instead (`empty`) and Copy is off.
 */
import { ArrowRight, Check, Copy } from "lucide-react";
import { Tabs as TabsPrimitive } from "radix-ui";
import type { ReactNode } from "react";
import { Button } from "../../ds/components/button";
import { useCopy } from "../../ds/patterns/copy";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import runsScreenWords from "../../i18n/lazy/runsScreen.json";
import { Link } from "../../shell/router";
import { payloadText } from "./payload";
import type { IoTab } from "./runSelection";

addCatalogue(runsScreenWords);

/** One half of the box: a value to show, or what to say in its place. */
export type IoContent = { value: unknown } | { empty: ReactNode };

/** One item of a step's output, numbered as the run numbers it (1-based), and the agent run it started, if any. */
export interface IoItem {
  n: number;
  value: unknown;
  run: string | null;
}

function textOf(content: IoContent): { text: string; truncated: boolean } | null {
  if (!("value" in content)) return null;
  const shown = payloadText(content.value);
  return shown.text === "" ? null : shown;
}

export function IoBox({
  input,
  output,
  outputItems,
  tab,
  onTab,
  emptyText,
}: {
  input: IoContent;
  output: IoContent;
  /** The output as item rows, each linking to its own agent run (runs step 2f); Copy still copies the whole output. */
  outputItems?: readonly IoItem[];
  tab: IoTab;
  onTab(tab: IoTab): void;
  /** What an empty value says ("No output"). */
  emptyText?: { input: string; output: string };
}) {
  const t = useT();
  const [copied, copy] = useCopy();
  const shown = { input: textOf(input), output: textOf(output) };
  const current = shown[tab];
  const label = (which: IoTab) => t(which === "input" ? "run_page.io.input" : "run_page.io.output");
  const panel = (which: IoTab, content: IoContent) => {
    const text = shown[which];
    return (
      <TabsPrimitive.Content
        value={which}
        // Focusable, so a keyboard reaches a long value's scroll; its name is its tab's.
        tabIndex={0}
        data-testid={`io-${which}`}
        className="min-h-0 flex-1 overflow-auto overscroll-contain focus-visible:outline-offset-[-2px]"
      >
        {which === "output" && text && outputItems && outputItems.length > 0 ? (
          <ItemRows items={outputItems} />
        ) : text ? (
          <>
            <pre className="m-0 p-inset-sm font-mono text-xs whitespace-pre-wrap break-all text-fg">{text.text}</pre>
            {text.truncated && (
              <p data-testid="payload-truncated" className="px-inset-sm pb-inset-sm text-xs text-fg-muted">
                {t("runs.workflow.panel.truncated")}
              </p>
            )}
          </>
        ) : (
          <div className="grid justify-items-start gap-stack-sm p-inset-md text-sm text-fg-muted">{"empty" in content ? content.empty : (emptyText?.[which] ?? t(which === "input" ? "run_page.io.no_input" : "run_page.io.no_output"))}</div>
        )}
      </TabsPrimitive.Content>
    );
  };
  return (
    <TabsPrimitive.Root
      value={tab}
      onValueChange={(v) => onTab(v === "input" ? "input" : "output")}
      activationMode="automatic"
      data-testid="io-box"
      className="flex min-h-60 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-inset"
    >
      {/* Wraps at large text: Copy drops under the switch, and the switch's two tabs stack, inside the box (review 312b P2-2). */}
      <div className="flex flex-none flex-wrap items-center gap-2 border-b border-border bg-surface p-1.5">
        <TabsPrimitive.List aria-label={t("run_page.io.label")} className="inline-flex max-w-full flex-wrap gap-0.5 rounded-md border border-border-strong bg-surface p-0.5">
          {(["input", "output"] as const).map((which) => (
            <TabsPrimitive.Trigger
              key={which}
              value={which}
              className="oaf-iotab inline-flex h-[calc(var(--spacing-control-sm)-2px)] items-center gap-1.5 rounded-sm px-3 text-sm font-medium text-fg-muted hover:bg-surface-hover hover:text-fg"
            >
              {tab === which && <Check aria-hidden className="size-icon-sm" />}
              {label(which)}
            </TabsPrimitive.Trigger>
          ))}
        </TabsPrimitive.List>
        <Button
          variant="ghost"
          size="sm"
          className="ms-auto"
          disabled={current === null}
          onClick={() => current && void copy(current.text)}
          aria-label={t("runs.workflow.panel.copy_named", { name: label(tab) })}
          data-testid="io-copy"
        >
          <Copy aria-hidden />
          <span aria-live="polite">{copied ? t("runs.workflow.panel.copied") : t("runs.workflow.panel.copy")}</span>
        </Button>
      </div>
      {panel("input", input)}
      {panel("output", output)}
    </TabsPrimitive.Root>
  );
}

/**
 * The output's items, one row each: its number, a link to the agent run it started when it names one (its accessible
 * name says which item), and its value. An item that names no run has no link.
 */
function ItemRows({ items }: { items: readonly IoItem[] }) {
  const t = useT();
  return (
    <ol className="m-0 grid list-none divide-y divide-border p-0">
      {items.map((item) => {
        const shown = payloadText(item.value);
        return (
          <li key={item.n} data-testid="io-item" className="grid gap-1 p-inset-sm">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="text-xs font-semibold text-fg">{t("runs.workflow.panel.item", { index: item.n })}</span>
              {item.run !== null && (
                <Link href={`/runs/${encodeURIComponent(item.run)}`} data-testid="io-item-run" className="inline-flex items-center gap-1 text-sm font-medium text-accent underline underline-offset-4">
                  {t("run_page.step.open_item_run", { n: item.n })}
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
              )}
            </div>
            <pre className="m-0 font-mono text-xs whitespace-pre-wrap break-all text-fg">{shown.text}</pre>
            {shown.truncated && <p className="text-xs text-fg-muted">{t("runs.workflow.panel.truncated")}</p>}
          </li>
        );
      })}
    </ol>
  );
}
