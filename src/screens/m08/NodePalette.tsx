// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The node palette** (Task 6): the kinds a person may add (`addableKinds`: the newest version of
 * each, never a deprecated one), by group in the contract's order (Triggers, Agents, Logic, Data,
 * Tools, People, Outputs). Each kind is one button; a group with nothing installed is left out.
 *
 * It only says which kind was chosen; the editor adds the step, names it, and opens its panel.
 */
import { Plus } from "lucide-react";
import { NodeKindIcon } from "../../ds/canvas/nodeIcon";
import { useId } from "react";
import { NODE_KIND_GROUPS, addableKinds, type NodeKind } from "../../ds/canvas/nodeKinds";
import { useT } from "../../i18n";

export function NodePalette({ kinds, onAdd }: { kinds: readonly NodeKind[]; onAdd(kind: NodeKind): void }) {
  const t = useT();
  const id = useId();
  const addable = addableKinds(kinds);
  return (
    <nav aria-labelledby={`${id}-title`} className="grid content-start gap-3 rounded-lg border border-border bg-surface p-3" data-testid="node-palette">
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {t("workflows.palette.title")}
      </h2>
      {NODE_KIND_GROUPS.map((group) => {
        const inGroup = addable.filter((k) => k.group === group);
        if (inGroup.length === 0) return null;
        return (
          <section key={group} aria-labelledby={`${id}-${group}`} className="grid gap-1">
            <h3 id={`${id}-${group}`} className="text-xs font-semibold tracking-wide text-fg-muted uppercase">
              {t(`canvas.group.${group}`)}
            </h3>
            <ul className="grid gap-1">
              {inGroup.map((kind) => (
                <li key={kind.slug}>
                  <button
                    type="button"
                    onClick={() => onAdd(kind)}
                    aria-label={t("workflows.palette.add", { kind: t(kind.label_key) })}
                    className="flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm text-fg hover:bg-surface-muted"
                  >
                    <NodeKindIcon kind={kind} className="size-3.5 text-fg-muted" />
                    <span className="mr-auto">{t(kind.label_key)}</span>
                    <Plus aria-hidden className="size-3.5 shrink-0 text-fg-muted" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </nav>
  );
}
