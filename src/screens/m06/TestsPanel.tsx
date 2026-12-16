// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * `TESTS_TAB`, what `App` hands the profile through `extraTabs`. The panel itself is
 * `AgentTestsPanel`, loaded with the tab (`lazyTab`) so it and the run panel stay out of the first load.
 */
import { lazyTab } from "./lazyTab";

export const TESTS_TAB = lazyTab("tests", "agents.tests.tab", () => import("./AgentTestsPanel").then((m) => ({ default: m.TestsPanel })));
