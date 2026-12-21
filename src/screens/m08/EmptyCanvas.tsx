// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **An empty canvas says where to start** (oaf-ui#107): a workflow with no steps shows "Add a trigger"
 * over its canvas, with one button per trigger kind a person may add (`addableKinds`, the palette's
 * own list), rather than a blank box. Choosing one adds it as the palette would (the editor names it
 * and opens its panel). Read-only, it says that Edit is the way in.
 *
 * Drawn over the canvas box by the page, not by the canvas (`ds/canvas` stays the same everywhere);
 * the overlay lets clicks through except on its card, so the canvas's own controls keep working.
 */
import { Plus, Workflow } from "lucide-react";
import { useId } from "react";
import { Button } from "../../ds/components/button";
import { cn } from "../../ds/cn";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { EMPTY_BOX } from "../../ds/patterns/EmptyState";
import { addableKinds, type NodeKind } from "../../ds/canvas/nodeKinds";
import { NodeKindIcon } from "../../ds/canvas/nodeIcon";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import workflowPageWords from "../../i18n/lazy/workflowPage.json";

addCatalogue(workflowPageWords);

/** The trigger kinds a person may add, in the palette's order. */
export function triggerKinds(kinds: readonly NodeKind[]): NodeKind[] {
  return addableKinds(kinds).filter((k) => k.group === "trigger");
}

export function EmptyCanvas({ kinds, onAdd }: { kinds: readonly NodeKind[]; onAdd?(kind: NodeKind): void }) {
  const t = useT();
  const id = useId();
  const triggers = onAdd ? triggerKinds(kinds) : [];
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-4" data-testid="empty-canvas">
      <section
        aria-labelledby={`${id}-title`}
        className={cn(EMPTY_BOX, "pointer-events-auto w-auto max-w-md shadow-sm")}
      >
        {/* The empty tone's tile, its picture drawn once (feedback states, empty A), as EmptyState's. */}
        <span aria-hidden className="oaf-feedback-tile" data-feedback-tile>
          <DrawIcon icon={Workflow} illustrate />
        </span>
        <h2 id={`${id}-title`} className="text-title font-semibold text-fg">
          {t("workflowPage.empty.title")}
        </h2>
        <p className="text-ui text-fg-muted">{t(onAdd ? "workflowPage.empty.body" : "workflowPage.empty.view_body")}</p>
        {triggers.length > 0 && (
          <ul className="flex flex-wrap justify-center gap-2">
            {triggers.map((kind) => (
              <li key={kind.slug}>
                <Button variant="secondary" size="sm" onClick={() => onAdd?.(kind)}>
                  <NodeKindIcon kind={kind} className="size-3.5" />
                  {t(kind.label_key)}
                  <Plus aria-hidden className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
