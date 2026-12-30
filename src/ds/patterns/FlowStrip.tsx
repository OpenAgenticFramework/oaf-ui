// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A card's flow strip** (user, 2026-12-29): at the top of a template card and of a workflow card, the LED drawing of
 * what it takes, does and gives, laid out from the card's data (`Illustration` with `flow`, `ds/illustration/flow.tsx`;
 * TOKENS.md "Illustrations"). It replaces the icon strip of oaf-ui#322.
 *
 * - **Still at rest**; while its card (which carries `FLOW_HOST`) is hovered or holds the focus a light runs through
 *   it, input to output; nothing moves under reduced motion.
 * - **Decoration**: the drawing is `aria-hidden`, never a control and never a stop. Its card says the flow once for a
 *   screen reader, in words, with `FlowSentence` (screen-reader-only text after the card's title): "Schedule, then
 *   Agent, then Human approval, then Notice.".
 * - **One size**: every strip is as high as the others (`--oaf-illustration-strip-height`), so titles line up; a card
 *   with no drawing among cards with one keeps the space, empty (`FlowStripSpace`), except on a phone's one column.
 *
 * Its words load with it (`i18n/lazy/flowTrio.json`), so a page that draws no strip pays nothing for them.
 */
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/flowTrio.json";
import { Illustration } from "../illustration";
import { ANSWER, drawnSteps, type Flow, type FlowStep } from "../illustration/flow";
import { UNCLASSIFIED, wordKey, type Trio } from "./flowTrioSlugs";

addCatalogue(words);

export function FlowStrip({ flow, className }: { flow: Flow; className?: string }) {
  return <Illustration flow={flow} draw={false} className={className} />;
}

/** The strip's space, empty: nothing in sight and nothing for assistive technology (TOKENS.md "Illustrations"). */
export function FlowStripSpace() {
  return <span aria-hidden="true" data-flow-space="" className="oaf-illustration-space" />;
}

/**
 * The flow in one sentence, for a screen reader only: every step of the main path (repeats of a kind in a row once, as
 * drawn; one that runs per item "for each item"), not only the ones the drawing has room for. An incomplete draft starts with "Incomplete draft." and says
 * "Under construction" for each slot not built yet.
 */
export function useFlowSentence(): (flow: Flow) => string {
  const t = useT();
  return (flow) => {
    const building = (slug: string) => flow.incomplete === true && slug === UNCLASSIFIED;
    const word = (stage: "input" | "process" | "output", slug: string) => (building(slug) ? t("flowTrio.incomplete") : t(wordKey(stage, slug)));
    const kind = (s: FlowStep) => (s.kind === "robot" ? t("flowTrio.process.agent") : word("process", s.kind));
    // A step that runs once per item says so, so two steps of one kind drawn apart (Newsletter's readers, then its
    // writer) are said apart too: every drawn step is said, in order.
    const step = (s: FlowStep) => (s.each ? t("flowTrio.each", { step: kind(s) }) : kind(s));
    const middle = drawnSteps(flow.steps).map(step);
    const parts = [word("input", flow.input), ...middle, flow.output === ANSWER ? t("flowTrio.answer") : word("output", flow.output)];
    const sentence = t("flowTrio.sentence", { flow: parts.reduce((before, after) => t("flowTrio.then", { before, after })) });
    return flow.incomplete ? t("flowTrio.incomplete_label", { trio: sentence }) : sentence;
  };
}

/** `FlowSentence`: the card's flow in words, screen-reader-only; put it after the card's title. */
export function FlowSentence({ flow }: { flow: Flow }) {
  const say = useFlowSentence();
  return <p className="sr-only">{say(flow)}</p>;
}

/**
 * A workflow's flow from its trio, which is all a list's summary carries (user, 2026-12-30: no path field): its input,
 * one step of its process kind, its output.
 */
export function flowOfTrio(trio: Trio, incomplete = false): Flow {
  return { tint: "line", input: trio.input, steps: [{ kind: trio.process }], output: trio.output, incomplete };
}
