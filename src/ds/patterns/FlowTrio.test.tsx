// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The flow trio: three symbols from its own sprite, with arrows, words in both languages, and motion on hover only. */
import { fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, expect, test } from "vitest";
import { i18n } from "../../i18n";
import { TooltipProvider } from "../components/tooltip";
import words from "../../i18n/lazy/flowTrio.json";
import { ARROW_ID, INCOMPLETE_ID, isIncompleteDraft, SLUGS, STAGES, symbolId, wordKey } from "./flowTrioSlugs";
import { FlowSprite, FlowTrio } from "./FlowTrio";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

const hrefs = (root: Element) => [...root.querySelectorAll("use")].map((u) => u.getAttribute("href"));

test("draws input, process and output in that order with an arrow between each, named in one sentence", () => {
  render(<FlowTrio trio={{ input: "schedule", process: "approval", output: "notify" }} />);
  const trio = screen.getByRole("img", { name: "Input: Schedule. Process: Human approval. Output: Notice." });
  expect(hrefs(trio)).toEqual([
    "#oaf-flow-input-schedule",
    `#${ARROW_ID}`,
    "#oaf-flow-process-approval",
    `#${ARROW_ID}`,
    "#oaf-flow-output-notify",
  ]);
  // Each symbol has its word in sight (the legend), not only in the name.
  expect([...trio.querySelectorAll("[data-flow-word]")].map((w) => w.textContent)).toEqual(["Schedule", "Human approval", "Notice"]);
});

test("says it in Spanish", async () => {
  await i18n.changeLanguage("es");
  render(<FlowTrio trio={{ input: "manual", process: "agent", output: "document" }} />);
  expect(screen.getByRole("img", { name: "Entrada: Inicio manual. Proceso: Agente. Salida: Documento." })).toBeVisible();
});

test("a slot nothing says is drawn as unclassified", () => {
  render(<FlowTrio trio={{ input: "api", process: "unclassified", output: "unclassified" }} />);
  const trio = screen.getByRole("img", { name: "Input: API call. Process: Not classified. Output: Not classified." });
  expect(hrefs(trio).filter((h) => h === "#oaf-flow-unclassified")).toHaveLength(2);
});

test("an incomplete draft draws its unclassified slots as under construction and says it is an incomplete draft", () => {
  render(<FlowTrio trio={{ input: "manual", process: "unclassified", output: "unclassified" }} incomplete />);
  const trio = screen.getByRole("img", {
    name: "Incomplete draft. Input: Manual start. Process: Under construction. Output: Under construction.",
  });
  expect(trio).toHaveAttribute("data-flow-state", "incomplete");
  expect(hrefs(trio)).toEqual(["#oaf-flow-input-manual", `#${ARROW_ID}`, `#${INCOMPLETE_ID}`, `#${ARROW_ID}`, `#${INCOMPLETE_ID}`]);
  expect(hrefs(trio)).not.toContain("#oaf-flow-unclassified");
  // The word is in sight too, not only in the name.
  expect([...trio.querySelectorAll("[data-flow-word]")].map((w) => w.textContent)).toEqual(["Manual start", "Under construction", "Under construction"]);
  expect(trio.querySelectorAll("[data-flow-step][data-flow-incomplete]")).toHaveLength(2);
});

test("an incomplete draft says it in Spanish", async () => {
  await i18n.changeLanguage("es");
  render(<FlowTrio trio={{ input: "unclassified", process: "agent", output: "unclassified" }} incomplete />);
  expect(
    screen.getByRole("img", { name: "Borrador incompleto. Entrada: En construcción. Proceso: Agente. Salida: En construcción." }),
  ).toBeVisible();
});

test("only a draft with an unclassified slot is an incomplete draft; a published one keeps the generic symbol", () => {
  expect(isIncompleteDraft("draft", { input: "manual", process: "unclassified", output: "notify" })).toBe(true);
  expect(isIncompleteDraft("draft", { input: "unclassified", process: "unclassified", output: "unclassified" })).toBe(true);
  expect(isIncompleteDraft("draft", { input: "manual", process: "agent", output: "notify" })).toBe(false);
  expect(isIncompleteDraft("published", { input: "manual", process: "unclassified", output: "unclassified" })).toBe(false);
});

test("every slug of every stage has a symbol in the sprite and words in English and Spanish", () => {
  const { container } = render(<FlowSprite />);
  const sprite = container.querySelector("svg")!;
  expect(sprite).toHaveAttribute("aria-hidden", "true");
  const ids = new Set([...sprite.querySelectorAll("symbol")].map((s) => s.id));
  const lookup = (lang: "en" | "es", key: string) => key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], words[lang]);
  for (const stage of STAGES) {
    for (const slug of SLUGS[stage]) {
      expect(ids, `${stage}.${slug}`).toContain(symbolId(stage, slug));
      for (const lang of ["en", "es"] as const) expect(typeof lookup(lang, wordKey(stage, slug)), `${lang} ${stage}.${slug}`).toBe("string");
    }
  }
  expect(ids).toContain(ARROW_ID);
  expect(ids).toContain(INCOMPLETE_ID);
  for (const lang of ["en", "es"] as const) {
    expect(typeof lookup(lang, "flowTrio.incomplete"), `${lang} incomplete`).toBe("string");
    expect(typeof lookup(lang, "flowTrio.incomplete_label"), `${lang} incomplete_label`).toBe("string");
  }
  // 9 inputs, 7 processes, 7 outputs, unclassified, under construction and the arrow: nothing else.
  expect(ids.size).toBe(26);
});

test("the sprite and the header use no lucide icon and no inline style (CSP)", () => {
  const source = readFileSync("src/ds/patterns/FlowTrio.tsx", "utf8");
  expect(source).not.toMatch(/from "lucide-react"/);
  expect(source).not.toMatch(/style=/);
});

test("still at rest; it moves only while its card is hovered or holds the focus, and never under reduced motion", () => {
  const css = readFileSync("src/ds/patterns/flowTrio.css", "utf8");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));
  const moving = rules.filter((r) => /\banimation(-name)?\s*:/.test(r.body) && !/animation:\s*none/.test(r.body));
  expect(moving.length).toBeGreaterThan(0);
  for (const rule of moving) expect(rule.selector, rule.selector).toMatch(/:hover|:focus-within/);
  // Under reduced motion every moving part stops; the arrows are drawn at rest, so the direction stays.
  const reduced = /@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  expect(reduced).toMatch(/animation:\s*none/);
  expect(reduced).not.toMatch(/oaf-flow-arrow[^{]*\{[^}]*display:\s*none/);
  // The keyframes change only opacity and transform (TOKENS.md "Motion").
  const frames = [...css.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)].map(([, body]) => body);
  expect(frames.length).toBeGreaterThan(0);
  for (const body of frames) {
    const properties = [...body.matchAll(/([\w-]+)\s*:/g)].map(([, p]) => p);
    expect(properties.length).toBeGreaterThan(0);
    for (const property of properties) expect(["opacity", "transform"]).toContain(property);
  }
});

test("the header has a border from the design tokens, the card's radius, and the same one when it is an incomplete draft", () => {
  const css = readFileSync("src/ds/patterns/flowTrio.css", "utf8");
  const trioRule = /\.oaf-flow-trio \{([^}]*)\}/.exec(css)?.[1] ?? "";
  expect(trioRule).toMatch(/border:\s*var\(--oaf-border-width\) solid var\(--oaf-flow-trio-border-color\)/);
  expect(trioRule).toMatch(/border-radius:\s*var\(--oaf-flow-trio-radius\)/);
  // No rule changes it for the incomplete state.
  expect(css).not.toMatch(/data-flow-state[^{]*\{[^}]*border/);
  const tokens = readFileSync("src/ds/tokens.css", "utf8");
  // A non-text line (3:1, measured by check:contrast) and the card's own radius (CardGrid: rounded-lg).
  expect(tokens).toMatch(/--oaf-flow-trio-border-color:\s*var\(--oaf-color-border-strong\);/);
  expect(tokens).toMatch(/--oaf-flow-trio-radius:\s*var\(--oaf-radius-lg\);/);
});

test("a tap opens the note and a second tap closes it (the tooltip by itself ignores touch)", async () => {
  render(
    <TooltipProvider>
      <FlowTrio trio={{ input: "schedule", process: "approval", output: "notify" }} note="Can ask for approval" />
    </TooltipProvider>,
  );
  const trio = screen.getByRole("img", { name: /Can ask for approval\.$/ });
  const tap = () => {
    fireEvent.pointerDown(trio, { pointerType: "touch" });
    fireEvent.pointerUp(trio, { pointerType: "touch" });
    fireEvent.click(trio);
  };
  tap();
  expect(await screen.findByRole("tooltip", { name: "Can ask for approval" })).toBeInTheDocument();
  tap();
  expect(screen.queryByRole("tooltip")).toBeNull();
});
