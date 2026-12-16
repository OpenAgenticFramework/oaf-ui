// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The New workflow modal (oaf-ui#121, decision 27), for the specs that start a workflow build. The
 * builder's start page is retired: `/workflows/build` opens this modal over the workflows list, and
 * "With the assistant" sends the sentence as the build's first message, as the start page did.
 */
import { expect, type Page } from "@playwright/test";

export const newWorkflowDialog = (page: Page) => page.getByRole("dialog", { name: "New workflow" });

/**
 * Describes the workflow in the modal (open on the assistant, its default) and starts the build. Returns
 * `Date.now()` read just before the click that sends the sentence, so never later than the send.
 */
export async function startWorkflowBuild(page: Page, sentence: string): Promise<number> {
  const dialog = newWorkflowDialog(page);
  await expect(dialog.getByRole("radio", { name: "With the assistant" })).toBeChecked({ timeout: 15_000 });
  await dialog.getByLabel(/^Describe the workflow in one sentence/).fill(sentence);
  const sentAt = Date.now();
  await dialog.getByRole("button", { name: "Start with the assistant" }).click();
  await expect(dialog).toHaveCount(0);
  return sentAt;
}
