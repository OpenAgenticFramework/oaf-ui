// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The open part of every model select: a search box, then the models grouped by maker
 * (`groupModels`), recommended builder models first when asked.
 *
 * - The search box shows only when the list is long enough to need it.
 * - The selected model is always rendered, even when the search hides it, because the select
 *   shows the chosen item's text and an item that is not rendered shows nothing.
 * - Keys typed in the box stay in the box: the select would otherwise read them as type-ahead
 *   and jump to another model.
 */
import { SearchX } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Input } from "../../ds/components/input";
import { SelectContent, SelectGroup, SelectItem, SelectLabel } from "../../ds/components/select";
import { useT } from "../../i18n";
import { groupModels, matches, type ModelItem } from "./modelGroups";

/** Lists at or under this many models open without a search box. */
export const SEARCH_FROM = 12;

export function ModelListContent(props: {
  items: readonly ModelItem[];
  selected?: string;
  isRecommended?: (name: string) => boolean;
  /** Extra text after a model's name, such as the recommended badge. */
  after?: (item: ModelItem) => ReactNode;
  /** Rendered first, above every group, such as a "no default" choice. */
  before?: ReactNode;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const shown = query.trim() === "" ? props.items : props.items.filter((i) => i.value === props.selected || matches(i, query));
  const groups = groupModels(shown, props.isRecommended);
  const heading = (g: (typeof groups)[number]) =>
    g.kind === "recommended"
      ? t("ds.model_list.recommended")
      : [g.context, g.kind === "other" ? t("ds.model_list.other") : g.maker].filter(Boolean).join(" · ");
  return (
    <SelectContent>
      {props.items.length > SEARCH_FROM && (
        <div className="sticky top-0 z-10 bg-surface p-1">
          <Input
            aria-label={t("ds.model_list.search")}
            placeholder={t("ds.model_list.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </div>
      )}
      {props.before}
      {groups.map((g) => (
        <SelectGroup key={g.key}>
          <SelectLabel>{heading(g)}</SelectLabel>
          {g.items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.text ?? item.name}
              {props.after?.(item)}
            </SelectItem>
          ))}
        </SelectGroup>
      ))}
      {/* No match inside a list: the crossed-out search in the empty tone and the words, said politely. */}
      {shown.length === 0 && (
        <p role="status" className="flex items-center gap-inline-xs px-2 py-2 text-sm text-fg-muted">
          <SearchX aria-hidden className="size-icon-sm shrink-0 text-empty" />
          {t("ds.model_list.no_match")}
        </p>
      )}
    </SelectContent>
  );
}
