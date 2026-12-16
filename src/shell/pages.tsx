// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { EmptyState } from "../ds/patterns/EmptyState";
import { Page, PageHeader } from "../ds/patterns/Page";
import { useT } from "../i18n";
import { helpUrl } from "./help";
import type { NavItem } from "./nav";

/**
 * Each area's place until its module's screens land (they replace these, one task at a time).
 *
 * **Every one of them teaches and offers a way on** (design 6.14, audit amendment A5a): what goes
 * there, the assistant, and the area's help page. A navigation entry with nothing behind it and
 * nothing to read is a dead end, and there are five of those between here and phase 5.
 *
 * Home is the exception to the assistant offer, and only to that: the offer's whole action is to go
 * to Home, where the assistant lives, so on Home it would be a button that does nothing.
 *
 * The page's title is the navigation entry's own word, above the empty state, as it is on every
 * screen that has landed.
 */
export function PlaceholderPage({ id }: { id: NavItem["id"] }) {
  const t = useT();
  return (
    <Page width="content">
      <PageHeader title={t(`nav.${id}`)} />
      <EmptyState
        titleKey={`pages.${id}.title`}
        bodyKey={`pages.${id}.body`}
        offerAssistant={id !== "home"}
        helpHref={helpUrl(id)}
      />
    </Page>
  );
}
