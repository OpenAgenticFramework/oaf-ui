// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **ActionLink**: a link that stands on its own line ("See the test run", "Edit the settings as JSON"). An action on
 * its own line is a control, not inline text (TOKENS.md "Sizes"): it is drawn as a link, at least 28 px tall and
 * lined up with the text around it, and has a 44 px hit region at every pointer (`hit-target`). A link inside a
 * sentence stays a plain link in the sentence.
 *
 * `ACTION_LINK` is the same look for an element that is not a router link (an external `<a>`, a download).
 */
import type { ComponentProps } from "react";
import { Link } from "../../shell/router";
import { cn } from "../cn";

export const ACTION_LINK =
  "inline-flex min-h-control-sm items-center gap-inline-xs text-accent underline-offset-4 hover:underline hit-target [&_svg]:size-icon-sm [&_svg]:shrink-0";

export function ActionLink({ className, ...props }: ComponentProps<typeof Link>) {
  return <Link className={cn(ACTION_LINK, className)} {...props} />;
}
