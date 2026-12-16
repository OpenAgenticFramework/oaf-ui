// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A short name for a suggestion** (oaf-ui#141, real-login pass A14). The onboarding suggestion
 * (`OnboardingSuggestion`) has a `title` the model writes as a sentence ("A summarizer that turns any
 * pasted text into three bullet points") and no name, so the New agent dialog proposed the whole sentence
 * as the agent's name. This proposes its head instead ("Summarizer"); the person can change it, and the
 * sentence stays the description's start. Until oaf-api sends a name of its own, it is derived here.
 *
 * - The leading article goes ("A", "An", "The"; "Un", "Una", "El", "La").
 * - The name is what comes before the first relative or purpose word ("that", "which", "to", "for",
 *   "que", "para", …).
 * - A head that only says what it is ("agent", "assistant", "workflow") keeps what it is about after it:
 *   "An agent that helps with triage" is "Agent: triage", "A workflow that handles invoices" is
 *   "Workflow: invoices".
 * - At most {@link SHORT_NAME_MAX} characters, cut at a word; a title that yields nothing is cut the same way.
 */
export const SHORT_NAME_MAX = 40;

const ARTICLE = /^(a|an|the|un|una|unos|unas|el|la|los|las)\s+/i;
const CONNECTOR = /\s+(?:that|which|who|to|for|with|and|so|que|quien|para|con|y)\s+/i;
const GENERIC = /^(agent|assistant|bot|helper|workflow|agente|asistente|ayudante|flujo(?: de trabajo)?)$/i;
const TOPIC = /\b(?:with|for|on|about|con|para|sobre|de)\s+(.+)$/i;

const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** `text` cut at a word to `max` characters, without a trailing comma or stop. */
function cut(text: string, max = SHORT_NAME_MAX): string {
  if (text.length <= max) return text;
  const words = text.split(/\s+/);
  let out = "";
  for (const word of words) {
    const next = out ? `${out} ${word}` : word;
    if (next.length > max) break;
    out = next;
  }
  return (out || text.slice(0, max)).replace(/[\s,;:.]+$/, "");
}

export function shortName(title: string): string {
  const sentence = title.trim().replace(/[.!?…]+$/, "");
  if (sentence === "") return "";
  const bare = sentence.replace(ARTICLE, "");
  const split = CONNECTOR.exec(bare);
  const head = (split ? bare.slice(0, split.index) : bare).trim();
  if (split && GENERIC.test(head)) {
    const rest = bare.slice(split.index + split[0].length).trim();
    // "helps with triage": what follows the preposition; "handles invoices": what follows the verb.
    const topic = TOPIC.exec(rest)?.[1]?.trim() ?? rest.split(/\s+/).slice(1).join(" ");
    if (topic) return cut(`${capital(head)}: ${topic}`);
    return capital(cut(bare));
  }
  if (head.split(/\s+/).length <= 5) return capital(cut(head));
  return capital(cut(bare));
}
