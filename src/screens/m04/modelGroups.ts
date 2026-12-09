// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * How a long model list is cut into groups a person can scan.
 *
 * OpenRouter answers with hundreds of models, all named `<maker>/<model>`. One flat list sorted by
 * name was too long to use. So models are grouped by maker (the part before the first `/`), groups
 * and models sorted by name, recommended builder models in their own group on top, and models with
 * no maker in an "other" group at the end.
 */
import { byName } from "./modelOptions";

export interface ModelItem {
  /** What the select stores. */
  value: string;
  /** The model's name, as its provider lists it. */
  name: string;
  /** Shown before the maker in the group heading, e.g. the provider's name when several are mixed. */
  context?: string;
  /** The text shown for it, when not just its name (it is also what the closed select shows). */
  text?: string;
}

export interface ModelGroup {
  key: string;
  /** `recommended`, `other`, or a maker name. */
  kind: "recommended" | "other" | "maker";
  maker: string | null;
  context: string | null;
  items: ModelItem[];
}

export const makerOf = (name: string): string | null => {
  const at = name.indexOf("/");
  return at > 0 ? name.slice(0, at) : null;
};

/** Whether `item` matches what was typed in the search box: every word, anywhere, any case. */
export function matches(item: ModelItem, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = `${item.context ?? ""} ${item.name}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

export function groupModels(items: readonly ModelItem[], isRecommended?: (name: string) => boolean): ModelGroup[] {
  const recommended: ModelItem[] = [];
  const byKey = new Map<string, ModelGroup>();
  for (const item of items) {
    if (isRecommended?.(item.name)) {
      recommended.push(item);
      continue;
    }
    const maker = makerOf(item.name);
    const context = item.context ?? null;
    const key = `${context ?? ""}\u0000${maker ?? ""}`;
    let group = byKey.get(key);
    if (!group) {
      group = { key, kind: maker === null ? "other" : "maker", maker, context, items: [] };
      byKey.set(key, group);
    }
    group.items.push(item);
  }
  const sortItems = (list: ModelItem[]) => list.sort((a, b) => byName(a.name, b.name) || byName(a.context ?? "", b.context ?? ""));
  const groups = [...byKey.values()];
  for (const g of groups) sortItems(g.items);
  groups.sort((a, b) => byName(a.context ?? "", b.context ?? "") || Number(a.kind === "other") - Number(b.kind === "other") || byName(a.maker ?? "", b.maker ?? ""));
  return recommended.length > 0 ? [{ key: "\u0000recommended", kind: "recommended", maker: null, context: null, items: sortItems(recommended) }, ...groups] : groups;
}
