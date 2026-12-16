// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * A profile tab whose body loads with the tab, not with the first page (`check:bundle-size`).
 *
 * `App` hands the profile its extra tabs (`TRIGGERS_TAB`, `TESTS_TAB`) as values, and `App` is in the
 * first load: so whatever module defines a tab is in it too, with everything that module imports.
 * Defining the tab here with its body behind `lazy()` keeps the panel, its editors and their run
 * views in their own chunk; only the tab's id and label key stay in the entry.
 */
import { Suspense, type ComponentType } from "react";
import { useT } from "../../i18n";
import { lazyRoute } from "../../lazyRoute";
import type { ProfileTab, ProfileTabProps } from "./profile";

export function lazyTab(id: string, labelKey: string, load: () => Promise<{ default: ComponentType<ProfileTabProps> }>): ProfileTab {
  const Body = lazyRoute(load);
  return { id, labelKey, render: (props) => <LazyTabBody body={Body} props={props} /> };
}

function LazyTabBody({ body: Body, props }: { body: ComponentType<ProfileTabProps>; props: ProfileTabProps }) {
  const t = useT();
  return (
    <Suspense fallback={<p className="text-sm text-fg-muted">{t("shell.loading")}</p>}>
      <Body {...props} />
    </Suspense>
  );
}
