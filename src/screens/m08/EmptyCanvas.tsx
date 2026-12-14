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
import { Plus } from "lucide-react";
import { useId } from "react";
import { Button } from "../../ds/components/button";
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
        className="pointer-events-auto grid max-w-md gap-3 rounded-lg border border-dashed border-border-strong bg-surface p-5 text-center shadow-sm"
      >
        <h2 id={`${id}-title`} className="text-base font-semibold text-fg">
          {t("workflowPage.empty.title")}
        </h2>
        <p className="text-sm text-fg-muted">{t(onAdd ? "workflowPage.empty.body" : "workflowPage.empty.view_body")}</p>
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
