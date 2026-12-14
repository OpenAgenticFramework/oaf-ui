// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { expect, test } from "@playwright/test";
import { axe, settled } from "./helpers";

const at = (path: string, theme: string) => `/ds-gallery.html?screens&role=admin&member&at=${encodeURIComponent(path)}&theme=${theme}`;

for (const theme of ["light", "dark"]) {
  test(`your role and the access check are readable (${theme})`, async ({ page }) => {
    await page.goto(at("/account/role", theme));
    await expect(page.getByRole("region", { name: "Cannot" }).getByText("Export or delete the workspace")).toBeVisible();
    await settled(page);
    expect(await axe(page), "/account/role").toEqual([]);

    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-mine-${theme}.png` });

    await page.goto(at("/settings/people", theme));
    await page.getByRole("button", { name: /^Check what / }).first().click();
    await expect(page.getByRole("dialog").getByRole("region", { name: "Cannot" })).toBeVisible();
    await settled(page);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${theme}.png` });
    expect(await axe(page), "the access check").toEqual([]);
  });
}
