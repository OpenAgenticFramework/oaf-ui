// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The label/value list every details card uses (a run's details, a pending action's), so the label
 * column lines up the same way on every screen instead of each one picking its own width.
 *
 * On a phone the list is one column, label above value. From `sm` up it is two: labels as wide as
 * the widest label (`grid-cols-details`, defined beside the theme in `index.css`), values taking
 * the rest and allowed to be narrower than their content, so a long id wraps instead of pushing the
 * card wider than the page.
 *
 * `DETAILS_CLASS` goes on the `<dl>`. When each `dt`/`dd` pair is wrapped in its own `<div>`, the
 * wrapper takes `DETAILS_ROW_CLASS`, which lays it out on the list's columns (a subgrid), so every
 * row's label column is the same width. A row keeps a 12px column gap from `sm` up; the row's own
 * gap is vertical only (`gap-y-stack-xs`, label above value), so it never sets the column gap.
 */
export const DETAILS_CLASS = "grid grid-cols-1 gap-2 text-sm sm:grid-cols-details sm:gap-x-6";
export const DETAILS_ROW_CLASS = "grid gap-y-stack-xs sm:col-span-2 sm:grid-cols-subgrid sm:gap-x-3";
