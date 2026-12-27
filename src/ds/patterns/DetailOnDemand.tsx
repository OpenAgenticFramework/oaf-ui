// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { ChevronRight } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { cn } from "../cn";
import { useTechnicalLevel } from "../technicalLevel";

/**
 * M16: detail on demand — raw JSON, ids and full logs one click away (6.14).
 *
 * **Open by default for a technical reader** (M15 rule 3: "JSON views by default for a technical
 * one"), closed for everyone else; either can still toggle it, and a toggle sticks.
 */
export function DetailOnDemand(props: { summary: ReactNode; raw: unknown }) {
  const t = useT();
  const technical = useTechnicalLevel() === "technical";
  // The reader's own choice wins once made; until then the level decides, including a level that
  // arrives after this mounted (the profile is read without holding the page up).
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? technical;
  const setOpen = (toggle: (open: boolean) => boolean) => setChosen(toggle(open));
  const id = useId();
  return (
    <div className="grid gap-2">
      <div>{props.summary}</div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-control-sm w-fit items-center gap-1 rounded-sm text-sm text-accent hit-target hover:underline"
      >
        <ChevronRight aria-hidden className={cn("size-4 transition-transform", open && "rotate-90")} />
        {open ? t("ds.detail.hide") : t("ds.detail.show")}
      </button>
      {open && (
        <pre id={id} className="max-h-96 overflow-auto rounded-md border border-border bg-surface-muted p-3 font-mono text-xs text-fg">
          {typeof props.raw === "string" ? props.raw : JSON.stringify(props.raw, null, 2)}
        </pre>
      )}
    </div>
  );
}
