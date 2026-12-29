// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, test, vi } from "vitest";
import { createI18n } from "../../i18n";
import { EmptyState, NO_MATCH_DEBOUNCE_MS, NoMatch, NoMatchStatus } from "./EmptyState";

const wrap = (node: ReactNode, lang: "en" | "es" = "en") => render(<I18nextProvider i18n={createI18n(lang)}>{node}</I18nextProvider>);

describe("empty and no-match drawings", () => {
  test("EmptyState: the generic empty drawing by default, decorative and drawn in", () => {
    wrap(<EmptyState titleKey="pages.agents.title" bodyKey="pages.agents.body" />);
    const drawing = document.querySelector("[data-illustration]");
    expect(drawing).toHaveAttribute("data-illustration", "empty");
    expect(drawing).toHaveAttribute("aria-hidden", "true");
    expect(drawing?.querySelector(".oaf-illustration__reveal")).not.toBeNull();
  });

  test("EmptyState: the area's own drawing when it names one", () => {
    wrap(<EmptyState titleKey="pages.agents.title" bodyKey="pages.agents.body" illustration="agents" />);
    expect(document.querySelector("[data-illustration]")).toHaveAttribute("data-illustration", "agents");
  });

  test("EmptyState: draw={false} keeps the drawing still (an often seen empty state)", () => {
    wrap(<EmptyState titleKey="pages.agents.title" bodyKey="pages.agents.body" illustration="needsYou" draw={false} />);
    expect(document.querySelector("[data-illustration]")).toHaveAttribute("data-illustration", "needsYou");
    expect(document.querySelector("[data-illustration] mask")).toBeNull();
  });

  test("NoMatch: the no-match drawing, and Clear search when offered", async () => {
    const clear = vi.fn();
    wrap(<NoMatch title="No agent matches" body="Try another word." onClearSearch={clear} />);
    expect(document.querySelector("[data-illustration]")).toHaveAttribute("data-illustration", "noMatch");
    // It comes and goes while a person types: no draw-in each time (motion.md › Providing feedback).
    expect(document.querySelector("[data-illustration] mask")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(clear).toHaveBeenCalledOnce();
  });

  test("NoMatch: no Clear search unless offered", () => {
    wrap(<NoMatch title="No agent matches" body="Try another word." />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("NoMatchStatus", () => {
  test("mounted empty; says the sentence only after the search rests, and empties again when something matches", () => {
    vi.useFakeTimers();
    try {
      const view = wrap(<NoMatchStatus query="" matches={3} />);
      const status = screen.getByRole("status");
      expect(status).toBeEmptyDOMElement();
      view.rerender(
        <I18nextProvider i18n={createI18n("en")}>
          <NoMatchStatus query="zzqx" matches={0} />
        </I18nextProvider>,
      );
      act(() => vi.advanceTimersByTime(NO_MATCH_DEBOUNCE_MS - 1));
      expect(status).toBeEmptyDOMElement();
      act(() => vi.advanceTimersByTime(1));
      expect(status).toHaveTextContent('Nothing matches "zzqx".');
      view.rerender(
        <I18nextProvider i18n={createI18n("en")}>
          <NoMatchStatus query="z" matches={2} />
        </I18nextProvider>,
      );
      act(() => vi.advanceTimersByTime(0));
      expect(status).toBeEmptyDOMElement();
      expect(screen.getAllByRole("status")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  test("the list's own sentence wins, in Spanish too", () => {
    vi.useFakeTimers();
    try {
      wrap(<NoMatchStatus query="zzqx" matches={0} sentence='Ningún agente coincide con "zzqx".' />, "es");
      act(() => vi.advanceTimersByTime(NO_MATCH_DEBOUNCE_MS));
      expect(screen.getByRole("status")).toHaveTextContent('Ningún agente coincide con "zzqx".');
    } finally {
      vi.useRealTimers();
    }
  });
});
