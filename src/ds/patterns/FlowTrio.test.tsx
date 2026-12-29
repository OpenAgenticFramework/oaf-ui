// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/** The flow trio: three symbols from its own sprite, with arrows, words in both languages, and motion on hover only. */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { i18n } from "../../i18n";
import { TooltipProvider } from "../components/tooltip";
import words from "../../i18n/lazy/flowTrio.json";
import { ARROW_ID, FLOW_HOST, INCOMPLETE_ID, isIncompleteDraft, SLUGS, STAGES, symbolId, wordKey } from "./flowTrioSlugs";
import { FlowSprite, FlowTrio, NAME_DELAY_MS } from "./FlowTrio";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

const hrefs = (root: Element) => [...root.querySelectorAll("use")].map((u) => u.getAttribute("href"));

test("draws input, process and output in that order with an arrow between each, named in one sentence", () => {
  render(<TooltipProvider><FlowTrio trio={{ input: "schedule", process: "approval", output: "notify" }} /></TooltipProvider>);
  const trio = screen.getByRole("img", { name: "Schedule, then Human approval, then Notice." });
  expect(hrefs(trio)).toEqual([
    "#oaf-flow-input-schedule",
    `#${ARROW_ID}`,
    "#oaf-flow-process-approval",
    `#${ARROW_ID}`,
    "#oaf-flow-output-notify",
  ]);
  // Symbols only: no word in sight (the names are the header's name and its tooltips); the arrows are hidden.
  expect(trio.textContent).toBe("");
  for (const arrow of trio.querySelectorAll(".oaf-flow-link")) expect(arrow).toHaveAttribute("aria-hidden", "true");
});

test("says it in Spanish", async () => {
  await i18n.changeLanguage("es");
  render(<TooltipProvider><FlowTrio trio={{ input: "manual", process: "agent", output: "document" }} /></TooltipProvider>);
  expect(screen.getByRole("img", { name: "Inicio manual, luego Agente, luego Documento." })).toBeVisible();
});

test("a slot nothing says is drawn as unclassified", () => {
  render(<TooltipProvider><FlowTrio trio={{ input: "api", process: "unclassified", output: "unclassified" }} /></TooltipProvider>);
  const trio = screen.getByRole("img", { name: "API call, then Not classified, then Not classified." });
  expect(hrefs(trio).filter((h) => h === "#oaf-flow-unclassified")).toHaveLength(2);
});

test("an incomplete draft draws its unclassified slots as under construction and says it is an incomplete draft", () => {
  render(<TooltipProvider><FlowTrio trio={{ input: "manual", process: "unclassified", output: "unclassified" }} incomplete /></TooltipProvider>);
  const trio = screen.getByRole("img", {
    name: "Incomplete draft. Manual start, then Under construction, then Under construction.",
  });
  expect(trio).toHaveAttribute("data-flow-state", "incomplete");
  expect(hrefs(trio)).toEqual(["#oaf-flow-input-manual", `#${ARROW_ID}`, `#${INCOMPLETE_ID}`, `#${ARROW_ID}`, `#${INCOMPLETE_ID}`]);
  expect(hrefs(trio)).not.toContain("#oaf-flow-unclassified");
  expect(trio.textContent).toBe("");
  expect(trio.querySelectorAll("[data-flow-step][data-flow-incomplete]")).toHaveLength(2);
});

test("an incomplete draft says it in Spanish", async () => {
  await i18n.changeLanguage("es");
  render(<TooltipProvider><FlowTrio trio={{ input: "unclassified", process: "agent", output: "unclassified" }} incomplete /></TooltipProvider>);
  expect(
    screen.getByRole("img", { name: "Borrador incompleto. En construcción, luego Agente, luego En construcción." }),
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
  expect(await screen.findByRole("tooltip", { name: "Schedule, then Human approval, then Notice. Can ask for approval." })).toBeInTheDocument();
  tap();
  expect(screen.queryByRole("tooltip")).toBeNull();
});

/** A card the way the list draws one: the header, then the card's own link, the only stop of the keyboard. */
function Card({ note }: { note?: string }) {
  return (
    <TooltipProvider>
      <div className={FLOW_HOST}>
        <FlowTrio trio={{ input: "manual", process: "agent", output: "document" }} note={note} />
        <a href="/workflows/wf_1">Lead finder</a>
      </div>
    </TooltipProvider>
  );
}

test("the header adds no stop of the keyboard to a card (without a note)", () => {
  render(<Card />);
  expect(screen.getByRole("img", { name: "Manual start, then Agent, then Document." })).not.toHaveAttribute("tabindex");
});

test("stop={false}: a header with a note adds no stop either, and the card's focus still says the note", async () => {
  const user = userEvent.setup();
  render(
    <TooltipProvider>
      <div className={FLOW_HOST}>
        <FlowTrio trio={{ input: "manual", process: "agent", output: "document" }} note="Can ask for approval" stop={false} />
        <a href="/templates/lead-finder">Lead finder</a>
      </div>
    </TooltipProvider>,
  );
  const header = screen.getByRole("img", { name: "Manual start, then Agent, then Document. Can ask for approval." });
  expect(header).not.toHaveAttribute("tabindex");
  expect(header).not.toHaveClass("cursor-help");
  await user.tab();
  expect(screen.getByRole("link", { name: "Lead finder" })).toHaveFocus();
  expect(await screen.findByRole("tooltip", { name: "Manual start, then Agent, then Document. Can ask for approval." })).toBeInTheDocument();
});

test("the card's keyboard focus shows the whole sentence as a tooltip, and leaving the card or Escape hides it", async () => {
  const user = userEvent.setup();
  render(<Card />);
  const link = screen.getByRole("link", { name: "Lead finder" });
  await user.tab();
  expect(link).toHaveFocus();
  expect(await screen.findByRole("tooltip", { name: "Manual start, then Agent, then Document." })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  await user.tab({ shift: true });
  await user.tab();
  expect(await screen.findByRole("tooltip")).toBeInTheDocument();
  await user.tab();
  await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
});

/** jsdom has no layout: the strip 0 to 300 wide, each step a 60 px box at 0, 100, 200 with an arrow between. */
function layOut(host: HTMLElement) {
  const box = (left: number, width: number) => () => ({ left, right: left + width, top: 0, bottom: 46, width, height: 46, x: left, y: 0, toJSON: () => ({}) });
  host.querySelector<HTMLElement>(".oaf-flow-trio")!.getBoundingClientRect = box(0, 300);
  host.querySelectorAll<HTMLElement>("[data-flow-step]").forEach((step, i) => {
    step.getBoundingClientRect = box(i * 100, 60);
  });
}

const point = (host: HTMLElement, clientX: number, clientY = 20) => fireEvent.pointerMove(host, { pointerType: "mouse", clientX, clientY });
const settle = () => act(async () => undefined);
const wait = () => act(async () => vi.advanceTimersByTime(NAME_DELAY_MS));

/** Renders a card laid out as above, with fake timers; returns its host. */
function hoverCard(note?: string) {
  vi.useFakeTimers();
  render(<Card note={note} />);
  const host = screen.getByRole("link", { name: "Lead finder" }).parentElement!;
  layOut(host);
  return host;
}

afterEach(() => {
  vi.useRealTimers();
});

test("resting the pointer on a symbol names that step after a moment, even with the card's link over it", async () => {
  const host = hoverCard();
  point(host, 130);
  expect(screen.queryByRole("tooltip")).toBeNull();
  await wait();
  expect(screen.getByRole("tooltip", { name: "Agent" })).toBeInTheDocument();
  // On to the next symbol: at once.
  point(host, 230);
  await settle();
  expect(screen.getByRole("tooltip", { name: "Document" })).toBeInTheDocument();
  fireEvent.pointerLeave(host, { pointerType: "mouse" });
  await settle();
  expect(screen.queryByRole("tooltip")).toBeNull();
});

test("crossing an arrow to the next symbol keeps the name in sight and switches at once (no second wait)", async () => {
  const host = hoverCard();
  point(host, 130);
  await wait();
  expect(screen.getByRole("tooltip", { name: "Agent" })).toBeInTheDocument();
  // Over the arrow between Agent and Document.
  point(host, 180);
  await settle();
  expect(screen.getByRole("tooltip", { name: "Agent" })).toBeInTheDocument();
  point(host, 230);
  await settle();
  expect(screen.getByRole("tooltip", { name: "Document" })).toBeInTheDocument();
  // Out of the strip (the card's title below it): gone.
  point(host, 230, 80);
  await settle();
  expect(screen.queryByRole("tooltip")).toBeNull();
});

test("Escape hides the name under the pointer, wherever the focus is, until the pointer leaves the strip", async () => {
  const host = hoverCard();
  point(host, 130);
  await wait();
  expect(screen.getByRole("tooltip", { name: "Agent" })).toBeInTheDocument();
  fireEvent.keyDown(document.body, { key: "Escape" });
  await settle();
  expect(screen.queryByRole("tooltip")).toBeNull();
  // Still on the strip: it stays hidden, on this symbol and the next.
  point(host, 230);
  await wait();
  expect(screen.queryByRole("tooltip")).toBeNull();
  // Out and back: names again.
  point(host, 230, 80);
  point(host, 30);
  await wait();
  expect(screen.getByRole("tooltip", { name: "Manual start" })).toBeInTheDocument();
});

test("a quick pass over a symbol leaves no stale wait: a later Escape elsewhere does not mute the names (review 322b P2-1)", async () => {
  const host = hoverCard();
  // The pointer sweeps across the card: over a symbol for less than the wait, then out and away.
  point(host, 130);
  await act(async () => vi.advanceTimersByTime(NAME_DELAY_MS / 4));
  point(host, 130, 80);
  fireEvent.pointerLeave(host, { pointerType: "mouse" });
  await settle();
  // Escape for something else (a menu, a dialog, a field).
  fireEvent.keyDown(document.body, { key: "Escape" });
  await settle();
  // Back on the strip from above or the side: the name shows after the usual wait.
  point(host, 30);
  await wait();
  expect(screen.getByRole("tooltip", { name: "Manual start" })).toBeInTheDocument();
});

test("the process symbol's name carries the note on hover", async () => {
  const host = hoverCard("Can ask for approval");
  point(host, 130);
  await wait();
  expect(screen.getByRole("tooltip", { name: "Agent. Can ask for approval." })).toBeInTheDocument();
});

test("with its tooltip open, the note header is named once: no description repeating its name", async () => {
  const user = userEvent.setup();
  render(<Card note="Can ask for approval" />);
  const header = screen.getByRole("img", { name: "Manual start, then Agent, then Document. Can ask for approval." });
  await user.tab();
  expect(header).toHaveFocus();
  expect(await screen.findByRole("tooltip")).toBeInTheDocument();
  expect(header).not.toHaveAttribute("aria-describedby");
});

test("the names are said in Spanish too", async () => {
  await i18n.changeLanguage("es");
  render(<Card note="Puede pedir aprobación" />);
  expect(screen.getByRole("img", { name: "Inicio manual, luego Agente, luego Documento. Puede pedir aprobación." })).toBeVisible();
});
