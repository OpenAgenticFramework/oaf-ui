// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import type { ComponentProps } from "react";
import { cn } from "../cn";
import "./metaLine.css";

/**
 * **A page's meta line** (mockup `oaf-page-header__meta`): short facts after the title, separated by "·"
 * ("seo · Published v1 · daniel · 2 min. ago · 46 sec"). Each child is one item; the separators are the
 * line's own (metaLine.css), so a line that wraps never starts with a stray "·" (oaf-ui#140), and a long
 * unbroken item (an id, a name) wraps inside the line rather than running past it. Any other prop
 * (`aria-label`, `data-testid`) goes to the line itself.
 */
export function MetaLine({ className, ...rest }: ComponentProps<"p">) {
  return <p {...rest} className={cn("oaf-meta-line", className)} />;
}
