// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The run page's right panel** (wave 2 C4b, mockup `run.html`; LAYOUT.md "The run page's workbench"): "This run",
 * its views as tabs drawn as a segmented control. A workflow run: Summary (Step while a step is chosen), Timeline and
 * Logs. An agent run: Summary (Step) and Events. It replaces the bottom panel ("Timeline and logs"), whose tools
 * ("Only the selected step", "Wrap", "Download") now head the tab they act on.
 *
 * The head above the tabs is the caller's: the panel's title ("This run"), or the chosen step's head (Back to the
 * summary, Previous / Next). It holds the panel's F6 stop and names the panel.
 */
import { Download, WrapText } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "../../ds/components/button";
import { SegmentedTabsList, SegmentedTabsTrigger, Tabs } from "../../ds/components/tabs";
import { Tabs as TabsPrimitive } from "radix-ui";
import { useT } from "../../i18n";

export interface PanelTab {
  id: string;
  label: string;
  /** How many rows, said after the label ("Logs 14"). */
  count?: number;
  /** The tools that act on this tab's content, at its head. */
  tools?: ReactNode;
  content: ReactNode;
}

/** The head of the right panel while no step is chosen: its title, the panel's F6 stop. */
export function PanelTitle({ id }: { id: string }) {
  const t = useT();
  return (
    <div className="flex min-h-14 flex-none items-center border-b border-border px-inset-md py-inset-sm">
      <h2 id={id} tabIndex={-1} data-pane-stop="" className="text-lg font-semibold text-fg">
        {t("run_page.panel.title")}
      </h2>
    </div>
  );
}

export function RunSidePanel({
  headingId,
  head,
  tabs,
  tab,
  onTab,
  testId,
  node,
}: {
  /** The heading in `head` that names the panel. */
  headingId: string;
  head: ReactNode;
  tabs: readonly PanelTab[];
  tab: string;
  onTab(id: string): void;
  /** While a step is chosen: the step panel's test id, and its node or trace step (`data-node`). */
  testId?: string;
  node?: string;
}) {
  const t = useT();
  const shown = tabs.some((p) => p.id === tab) ? tab : tabs[0].id;
  // The tab list's roving tab stop stays on the tab that last had focus. When the tab changes by code (a step chosen
  // from a Timeline or Logs row shows Step), the list is drawn anew, so its one stop is the selected tab and Tab from
  // the step's head reaches it (WCAG 2.4.3). A tab the person picks keeps the list, and its focus, as it is.
  const [picked, setPicked] = useState(shown);
  const [epoch, setEpoch] = useState(0);
  if (picked !== shown) {
    setPicked(shown);
    setEpoch((n) => n + 1);
  }
  const pick = (id: string) => {
    setPicked(id);
    onTab(id);
  };
  return (
    <section aria-labelledby={headingId} className="flex min-h-0 flex-1 flex-col" data-testid={testId ?? "run-panel"} data-node={node} data-step={node} data-tab={shown}>
      {head}
      <Tabs value={shown} onValueChange={pick} className="flex min-h-0 flex-1 flex-col">
        <div className="flex-none border-b border-border px-inset-md py-inset-sm">
          <SegmentedTabsList key={epoch} aria-label={t("run_page.panel.title")} data-testid="run-panel-tabs">
            {tabs.map((part) => (
              <SegmentedTabsTrigger key={part.id} value={part.id} data-testid={`run-tab-${part.id}`}>
                {part.label}
                {part.count !== undefined && <span className="text-caption text-fg-muted tabular-nums">{part.count}</span>}
              </SegmentedTabsTrigger>
            ))}
          </SegmentedTabsList>
        </div>
        {/* Every tab stays mounted, hidden while another is shown: the log keeps its place, and focus can go back to
            the row that chose a step. */}
        {tabs.map((part) => (
          <TabsPrimitive.Content key={part.id} value={part.id} forceMount hidden={part.id !== shown} className="oaf-bench-scroll flex flex-col" data-testid={`run-panel-${part.id}`}>
            {part.tools && (
              <div className="flex flex-none flex-wrap items-center gap-x-inline-xs gap-y-0 px-inset-sm pt-inset-sm" role="group" aria-label={t("run_page.log.tools", { name: part.label })}>
                {part.tools}
              </div>
            )}
            {part.content}
          </TabsPrimitive.Content>
        ))}
      </Tabs>
    </section>
  );
}

/**
 * The tools of a log (a workflow run's Timeline and Logs, an agent run's Events): "Only the selected step" (off while no
 * step is chosen), "Wrap" where there are lines to wrap, and "Download".
 */
export function LogTools({
  tab,
  only,
  onOnly,
  canOnly,
  wrap,
  onWrap,
  onDownload,
}: {
  /** The tab they head, for their test ids ("logs-only"). */
  tab: string;
  only: boolean;
  onOnly(only: boolean): void;
  canOnly: boolean;
  wrap?: boolean;
  onWrap?(wrap: boolean): void;
  onDownload(): void;
}) {
  const t = useT();
  return (
    <>
      <Button variant={only ? "primary" : "ghost"} size="sm" aria-pressed={only} disabled={!canOnly} onClick={() => onOnly(!only)} data-testid={`${tab}-only`}>
        {t("run_page.log.only")}
      </Button>
      <span className="flex-1" />
      {onWrap && (
        <Button variant={wrap ? "secondary" : "ghost"} size="sm" aria-pressed={wrap} onClick={() => onWrap(!wrap)} data-testid={`${tab}-wrap`}>
          <WrapText aria-hidden />
          {t("run_page.log.wrap")}
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={onDownload} data-testid={`${tab}-download`}>
        <Download aria-hidden />
        {t("run_page.log.download")}
      </Button>
    </>
  );
}

/** Saves `text` as a file the person downloads, named `name`. */
export function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
