// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { expect, test } from "vitest";
import { createI18n } from "../../i18n";
import { PagerControls, usePager } from "./Pager";

const i18n = createI18n("en");

/**
 * A list whose read is pending until the page on screen is `loaded` (the test plays the query, which
 * reports itself fetching on the very render its key changes), or while a background `refresh` runs.
 */
function List({ loaded, next, refresh = false }: { loaded: string; next: string | null; refresh?: boolean }) {
  const pager = usePager("all");
  const busy = refresh || (pager.cursor ?? "first") !== loaded;
  return (
    <>
      <p data-testid="cursor">{pager.cursor ?? "first"}</p>
      <PagerControls pager={pager} nextCursor={next} busy={busy} />
    </>
  );
}
const wrap = (node: ReactNode) => <I18nextProvider i18n={i18n}>{node}</I18nextProvider>;

test("the pressed button is busy while its page is read, and ready again once it is there", async () => {
  const user = userEvent.setup();
  const view = render(wrap(<List loaded="first" next="c2" />));
  await user.click(screen.getByRole("button", { name: "Next page" }));
  const next = screen.getByRole("button", { name: /Next page|Loading/ });
  expect(next).toHaveAttribute("aria-busy", "true");
  expect(next).not.toBeDisabled();
  // The other one is not dimmed by a read it did not ask for.
  expect(screen.getByRole("button", { name: "Previous page" })).not.toBeDisabled();
  act(() => view.rerender(wrap(<List loaded="c2" next="c3" />)));
  expect(screen.getByTestId("cursor")).toHaveTextContent("c2");
  expect(screen.getByRole("button", { name: "Next page" })).not.toHaveAttribute("aria-busy");
});

test("a background refresh nobody asked for leaves both buttons as they are", () => {
  render(wrap(<List loaded="first" refresh next="c2" />));
  expect(screen.getByRole("button", { name: "Next page" })).not.toHaveAttribute("aria-busy");
  expect(screen.getByRole("button", { name: "Next page" })).not.toBeDisabled();
  // At the first page, Previous is simply disabled.
  expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
});
