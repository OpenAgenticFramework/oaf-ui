// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * M15's reads as the screens share them: the assistant's status, the person's onboarding profile,
 * one conversation's turns. Every call is an operation of oaf-api's published document, undo
 * (`undoAssistantChange`, oaf-api#529) included; the builders' change lists offer it.
 */
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useApi, useMyActions } from "../../api/react";
import type { components } from "../../api/schema";

export type AssistantStatus = components["schemas"]["NeedsProvider"] | components["schemas"]["ModelCannotUseTools"] | components["schemas"]["Ready"];
export type Conversation = components["schemas"]["Conversation"];
export type Turn = components["schemas"]["Turn"];
export type OnboardingProfile = components["schemas"]["OnboardingProfile"];
export type OnboardingSuggestion = components["schemas"]["OnboardingSuggestion"];
export type ModelRef = components["schemas"]["ModelRef"];

/** M15 rule 3 and the phase 3 exact values: the onboarding wizard asks at most five questions. */
export const MAX_QUESTIONS = 5;

/** How often a conversation's turns are read again while the assistant's run is working. */
export const TURNS_POLL_MS = 1000;

/** The kernel's M15 and M06 actions the screens ask `listRoles` about (a hint; the server decides). */
export const ASSISTANT_READ = "assistant.read";
export const ASSISTANT_CONVERSE = "assistant.converse";
export const ASSISTANT_PROFILE = "assistant.profile";
export const AGENT_EDIT = "agent.edit";
export const PROVIDER_MANAGE = "provider.manage";

/**
 * Who may build an agent with the assistant: `agent.edit` and `assistant.converse` together (the service
 * decides each call either way). The one place the agent builder's gate is read: the builder's route
 * (`AgentBuilder`), Home's start and the agent page's "Change with the assistant" all ask it.
 */
export const mayBuildAgent = (actions: ReadonlySet<string>) => actions.has(ASSISTANT_CONVERSE) && actions.has(AGENT_EDIT);
export const useMayBuildAgent = () => mayBuildAgent(useMyActions());

/** Where the workflow builder starts (oaf-ui#28): a sentence, then the split view under it. */
export const BUILD_WORKFLOW_PATH = "/workflows/build";
/** The agent builder's split view for one conversation (`AgentBuilder`, which shows its requests). */
export const agentBuilderPath = (conversationId: string) => `/agents/build/${encodeURIComponent(conversationId)}`;

export const STATUS_KEY = ["assistant", "status"] as const;
/**
 * The per-build switch's writes for one conversation (#610). The chat holds Send while one is out:
 * a message sent before the write lands would run its turn under the switch's old value. Here, not
 * beside the switch, so the chat (in the first load) does not pull the switch's module in with it.
 */
export const buildSwitchKey = (conversationId: string) => ["build-switch", conversationId] as const;
export const PROFILE_KEY = ["assistant", "profile"] as const;
/** The person's builds in progress (`listAssistantBuilds`). */
export const BUILDS_KEY = ["assistant", "builds"] as const;
export const conversationsKey = (mode: Conversation["mode"]) => ["assistant", "conversations", mode] as const;
export const turnsKey = (conversationId: string) => ["assistant", "turns", conversationId] as const;

export function useAssistantStatus(): AssistantStatus {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: STATUS_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/assistant/status");
      if (!data) throw error;
      return data as AssistantStatus;
    },
  }).data;
}

export function useOnboardingProfile(opts: { pollMs?: number | false } = {}): OnboardingProfile {
  return useOnboardingProfileQuery(opts).data;
}

/**
 * The same read, with when it was last answered (for a wait with a bound). `keepPolling`, when
 * given, decides each next read from when the last one was answered.
 */
export function useOnboardingProfileQuery(opts: { pollMs?: number | false; keepPolling?: (readAt: number) => boolean } = {}) {
  const client = useApi();
  return useSuspenseQuery({
    queryKey: PROFILE_KEY,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/assistant/profile");
      if (!data) throw error;
      return data;
    },
    refetchInterval: (query) => (opts.keepPolling ? (opts.keepPolling(query.state.dataUpdatedAt) ? (opts.pollMs ?? false) : false) : opts.pollMs),
  });
}

/** A turn page holds at most 200 (the kernel's page limit); the cap bounds the walk. */
const TURN_PAGE = 200;
const MAX_TURN_PAGES = 20;

/**
 * Every turn of one conversation, oldest first by `seq` (never by `created_at`), read again every
 * `TURNS_POLL_MS` for as long as `keepPolling` says so about the turns held and when they were read
 * (or at the interval it answers with).
 */
export function useTurns(conversationId: string, keepPolling: (turns: readonly Turn[] | undefined, readAt: number) => boolean | number) {
  const client = useApi();
  return useQuery({
    queryKey: turnsKey(conversationId),
    queryFn: async () => {
      const items: Turn[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_TURN_PAGES; page++) {
        const { data, error } = await client.GET("/v1/assistant/conversations/{conversation_id}/turns", {
          params: { path: { conversation_id: conversationId }, query: { limit: TURN_PAGE, cursor } },
        });
        if (!data) throw error;
        items.push(...data.items);
        cursor = data.next_cursor ?? undefined;
        if (!cursor) break;
      }
      return items.sort((a, b) => a.seq - b.seq);
    },
    refetchInterval: (query) => {
      // `true` reads again every `TURNS_POLL_MS`; a number is the interval to read again at.
      const next = keepPolling(query.state.data, query.state.dataUpdatedAt);
      return next === true ? TURNS_POLL_MS : next;
    },
  });
}

/** The text a person reads in a stored message: its text parts, joined. */
export function textOf(turn: Turn): string {
  const text = turn.message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
  if (turn.message.role === "user") return messageText(text);
  // A reply that is only a tool call's arguments says nothing to the person (oaf-ui#379).
  return rawCallOf(turn) === null ? text : "";
}

/**
 * **A reply that is only the arguments of a tool call** (oaf-ui#379). A small model sometimes writes
 * the call it means to make as its message, and the chat drew that JSON as the assistant's words.
 * These are the objects when the assistant's whole text is one or more JSON objects and nothing
 * else, else `null`. The chat folds them into its tool-call line, behind "show details", and counts
 * the turn as saying nothing.
 */
export function rawCallOf(turn: Turn): Record<string, unknown>[] | null {
  if (turn.message.role !== "assistant") return null;
  return jsonObjects(turn.message.parts.map((p) => (p.type === "text" ? p.text : "")).join("").trim());
}

/**
 * What a person said, when the run stored their message as the input it was handed: the envelope
 * `{"kind": "message", "text": …}` reads as its text (oaf-ui#112, the onboarding wizard showed the
 * JSON). A conversation's first message is stored with the run's own input glued in front of it
 * (`{"mode": "build_workflow", …}{"kind": "message", …}`, oaf-ui#116): that input is dropped, so the
 * person reads only what they wrote. Anything else, JSON the person typed included, is shown as it is.
 */
export function messageText(text: string): string {
  const objects = jsonObjects(text.trim());
  if (objects === null) return text;
  const said: string[] = [];
  for (const object of objects) {
    if (object.kind === "message" && typeof object.text === "string") said.push(object.text);
    // The run's input: it names the conversation's mode. Anything else was typed.
    else if (typeof object.mode !== "string") return text;
  }
  return said.length > 0 ? said.join("\n\n") : text;
}

/**
 * **The approval the platform hands the run, not something the person typed** (OpenAgenticFramework#600).
 * When a person approves a request, M9 queues `{"approved_action_id": …}` (with or without a
 * `message`) as the run's next input, and the engine stores it as a user turn. The chat showed that
 * JSON under "You". This is the pending action's id when `turn` is that input, else `null`.
 */
export function approvalOf(turn: Turn): string | null {
  if (turn.message.role !== "user") return null;
  const objects = jsonObjects(turn.message.parts.map((p) => (p.type === "text" ? p.text : "")).join("").trim());
  // Exactly the platform's shape: one object, the id and at most its own message. A person's message
  // is stored in its `{"kind": "message", …}` envelope, so even typed JSON does not look like this;
  // and the chat still checks the id names a pending action before it reads the turn as one.
  if (objects === null || objects.length !== 1) return null;
  const [object] = objects;
  const keys = Object.keys(object);
  if (typeof object.approved_action_id !== "string" || !keys.every((k) => k === "approved_action_id" || k === "message")) return null;
  return object.approved_action_id;
}

/**
 * **Which rule approved an action nobody was asked about** (OpenAgenticFramework#611). M9 stores an
 * action the workspace's *Act without asking* or a build's own rule answered with
 * `answered_by_kind = "setting"` for all of them; which rule it was is only on the run's
 * `run.pending_action.approved` event, as `approval` (`act_without_asking`, `first_build` or
 * `build_without_asking`). This maps each such action id to its rule, from the events a builder
 * already polls.
 */
export function approvalRulesOf(events: readonly { type: string; payload?: unknown }[]): ReadonlyMap<string, string> {
  const rules = new Map<string, string>();
  for (const event of events) {
    if (event.type !== "run.pending_action.approved") continue;
    const payload = (event.payload ?? {}) as Record<string, unknown>;
    if (typeof payload.pending_action_id === "string" && typeof payload.approval === "string") rules.set(payload.pending_action_id, payload.approval);
  }
  return rules;
}

/**
 * **A reply that meant to make a call and made none** (oaf-ui#379): `rawCallOf`'s objects, when the
 * turn holds no real tool call. With one, the turn did something and the same arguments written
 * as text add nothing.
 */
export function rawRequestOf(turn: Turn): Record<string, unknown>[] | null {
  return turn.message.parts.some((p) => p.type === "tool_call") ? null : rawCallOf(turn);
}

/** `text` as one or more JSON objects written back to back, or `null` when it is anything else. */
function jsonObjects(text: string): Record<string, unknown>[] | null {
  if (!text.startsWith("{") || !text.endsWith("}")) return null;
  const out: Record<string, unknown>[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{") {
      if (depth === 0) {
        // Only whitespace may sit between two objects.
        if (text.slice(start, i).trim() !== "") return null;
        start = i;
      }
      depth += 1;
    } else if (c === "}") {
      depth -= 1;
      if (depth < 0) return null;
      if (depth === 0) {
        try {
          const parsed: unknown = JSON.parse(text.slice(start, i + 1));
          if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
          out.push(parsed as Record<string, unknown>);
        } catch {
          return null;
        }
        start = i + 1;
      }
    }
  }
  return depth === 0 && out.length > 0 ? out : null;
}

/** Whether a stored message is something a person said or the assistant wrote to them. */
export function isSpoken(turn: Turn): boolean {
  return (turn.message.role === "user" || turn.message.role === "assistant") && textOf(turn).trim() !== "";
}

/** The `seq` of the person's last message in `turns`, or `null` when they have said nothing. */
export function lastUserSeq(turns: readonly Turn[]): number | null {
  let last: number | null = null;
  for (const turn of turns) if (turn.message.role === "user" && (last === null || turn.seq > last)) last = turn.seq;
  return last;
}

/**
 * **A message sent and not stored yet** (oaf-ui#123), per conversation, in memory only: what the
 * person wrote and the highest turn `seq` held when it left. The engine stores a turn's messages,
 * the person's included, only when the turn ends, so a long turn would show nothing at all; the chat
 * shows this until a person's turn after `after` is stored. The builders' start pages send the
 * first message before the chat exists, so they leave it here for the chat to pick up.
 *
 * Kept in session storage too (OpenAgenticFramework#704): a turn that waits on a request can wait for
 * hours, and a reload, or coming back through Continue building after one, showed the conversation
 * without the message that started it. Dropped once the message is stored. Blocked storage only costs
 * the reload.
 */
export interface Unstored {
  text: string;
  after: number;
  /** When it was sent (ms): what bounds how long it may hold the message box. */
  at: number;
}
const unstored = new Map<string, Unstored>();
const unstoredKey = (conversationId: string) => `oaf.unstored-message.${conversationId}`;
export function rememberUnstored(conversationId: string, text: string, after: number, at = Date.now()): void {
  const held: Unstored = { text, after, at };
  unstored.set(conversationId, held);
  try {
    sessionStorage.setItem(unstoredKey(conversationId), JSON.stringify(held));
  } catch {
    // storage blocked: kept in memory for this tab
  }
}
/** Forget every message held as unsent-to-the-store: a test's conversation ids repeat across fakes. */
export function forgetUnstored(): void {
  unstored.clear();
  try {
    for (const key of Object.keys(sessionStorage)) if (key.startsWith(unstoredKey(""))) sessionStorage.removeItem(key);
  } catch {
    // nothing kept there
  }
}
/** The message is stored: the conversation shows it from here on. */
export function dropUnstored(conversationId: string): void {
  unstored.delete(conversationId);
  try {
    sessionStorage.removeItem(unstoredKey(conversationId));
  } catch {
    // nothing kept there
  }
}
/**
 * **A suggestion's request, prefilled and not sent** (M15, OpenAgenticFramework#569). Build this opens
 * a builder conversation and leaves the request here for its message box; the chat clears the
 * profile's suggestion when that conversation's first message is sent, and forgets this then. Kept
 * in session storage too, so a reload of the builder keeps both the text and the clear; storage that
 * is blocked only costs that, never the page.
 */
const prefills = new Map<string, string>();
const prefillKey = (conversationId: string) => `oaf.suggestion-prefill.${conversationId}`;
export function rememberSuggestionPrefill(conversationId: string, text: string): void {
  prefills.set(conversationId, text);
  try {
    sessionStorage.setItem(prefillKey(conversationId), text);
  } catch {
    // storage blocked: kept in memory for this tab
  }
}
export function suggestionPrefillOf(conversationId: string): string | undefined {
  const held = prefills.get(conversationId);
  if (held !== undefined) return held;
  try {
    return sessionStorage.getItem(prefillKey(conversationId)) ?? undefined;
  } catch {
    return undefined;
  }
}
/** Forget every prefill held in memory: a test's conversation ids repeat across fakes. */
export function forgetSuggestionPrefills(): void {
  prefills.clear();
}
export function forgetSuggestionPrefill(conversationId: string): void {
  prefills.delete(conversationId);
  try {
    sessionStorage.removeItem(prefillKey(conversationId));
  } catch {
    // nothing kept there
  }
}
export function unstoredOf(conversationId: string): Unstored | undefined {
  const held = unstored.get(conversationId);
  if (held !== undefined) return held;
  try {
    const kept = JSON.parse(sessionStorage.getItem(unstoredKey(conversationId)) ?? "null") as Partial<Unstored> | null;
    if (typeof kept?.text !== "string" || typeof kept.after !== "number" || typeof kept.at !== "number") return undefined;
    const found = { text: kept.text, after: kept.after, at: kept.at };
    unstored.set(conversationId, found);
    return found;
  } catch {
    return undefined;
  }
}

/**
 * Whether the message `sent` is stored: a person's turn after `sent.after` that reads as its text.
 * Any person's turn would not do: one stored before the message, at a pause for a request, is not it.
 */
export const holds = (turns: readonly Turn[], sent: { text: string; after: number }) =>
  turns.some((turn) => turn.seq > sent.after && turn.message.role === "user" && textOf(turn) === sent.text);

/**
 * The turns in the order a person reads them (oaf-ui#123). The engine stores a turn as the calls it
 * finished on resuming after a request, then the person's message, then the rest; so a person's
 * message is shown above the tool steps (unspoken turns) stored just before it, as it was sent first.
 */
export function readingOrder(turns: readonly Turn[]): Turn[] {
  const shown: Turn[] = [];
  for (const turn of turns) {
    let at = shown.length;
    // Only over steps: a tool call or its result, never a turn that said or asked nothing else.
    while (turn.message.role === "user" && at && shown[at - 1].message.parts.some((p) => p.type === "tool_call" || p.type === "tool_result") && !isSpoken(shown[at - 1])) at--;
    shown.splice(at, 0, turn);
  }
  return shown;
}

/** The highest turn `seq` held, or `0` when there are none: the baseline a sent message is read against. */
export function latestSeq(turns: readonly Turn[] | undefined): number {
  return (turns ?? []).reduce((max, turn) => Math.max(max, turn.seq), 0);
}

/**
 * Whether the message sent when the screen held turns up to `after` is among the stored turns yet:
 * a person's turn later than that baseline. `null` means nothing is in flight.
 *
 * **Not the number `sendAssistantMessage` returns.** That is the message's sequence number as the
 * run's input (M15 section 2, `send_message`: "returns its sequence number" of the queued input),
 * which is not a turn `seq`: the run stores its turns in one batch when the turn ends, tool calls and
 * results included. Comparing the two answered "stored" for every message after the first -- the
 * input count is far below the turn count -- so the screen stopped reading at once and the reply
 * appeared only after a reload. Measured on a fresh install with a real model (glue#417).
 */
export function isStored(turns: readonly Turn[] | undefined, after: number | null): boolean {
  return after === null || (turns ?? []).some((turn) => turn.seq > after && turn.message.role === "user");
}
