// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `TRIGGERS_TAB`, what `App` hands the profile through `extraTabs`. The tab itself is
 * `TriggersAndApi`, loaded with the tab (`lazyTab`) so its webhook and schedule editors stay out of
 * the first load.
 */
import { lazyTab } from "./lazyTab";

export const TRIGGERS_TAB = lazyTab("triggers_api", "agents.entry.tab", () => import("./TriggersAndApi"));
