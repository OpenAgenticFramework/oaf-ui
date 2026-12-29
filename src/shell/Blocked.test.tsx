// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

import { render } from "@testing-library/react";
import { MapPinOff } from "lucide-react";
import type { ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import { describe, expect, test } from "vitest";
import { createI18n } from "../i18n";
import NotFoundPage, { BlockedState } from "./Blocked";

const wrap = (node: ReactNode) => render(<I18nextProvider i18n={createI18n("en")}>{node}</I18nextProvider>);
const drawing = () => document.querySelector("[data-illustration]");

describe("BlockedState drawing", () => {
  test("the blocked drawing by default", () => {
    wrap(<BlockedState word="Can't open" title="We can't open this" hint="Check the link." />);
    expect(drawing()).toHaveAttribute("data-illustration", "blocked");
  });

  test("the drawing is the caller's explicit choice, not inferred from the icon", () => {
    wrap(<BlockedState icon={MapPinOff} word="Can't open" title="We can't open this" hint="Check the link." />);
    expect(drawing()).toHaveAttribute("data-illustration", "blocked");
  });

  test("the not-found page draws the broken edge", () => {
    wrap(<NotFoundPage path="/nowhere" />);
    expect(drawing()).toHaveAttribute("data-illustration", "notFound");
  });
});
