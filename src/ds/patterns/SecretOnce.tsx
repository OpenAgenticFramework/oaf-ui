// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **A secret shown once** (M16; rule 3, "secrets are write-only or shown once"), and what showing it
 * needs: copying to the clipboard on any origin, and one request at a time for an answer that carries
 * a one-time secret. Used by an agent's webhooks (m06) and a published workflow's webhook step (m08).
 */
import { Check, Copy, KeyRound } from "lucide-react";
import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import agentsScreenWords from "../../i18n/lazy/agentsScreen.json";
import { Button } from "../components/button";
import { Input } from "../components/input";
import { drawIconRef } from "./Banner";

addCatalogue(agentsScreenWords);

/**
 * Puts `text` on the clipboard. `navigator.clipboard` exists only in a secure context, so a page
 * opened at a plain-HTTP LAN address (oaf-ui#110) falls back to selecting a hidden field and
 * `execCommand("copy")`, which browsers still honour from a click; so does a page whose Clipboard API
 * refuses. Rejects when neither copied.
 */
export async function copyText(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Refused (permission, focus): the older way below may still be allowed.
    }
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  const focused = document.activeElement as HTMLElement | null;
  document.body.appendChild(field);
  try {
    field.focus();
    field.select();
    if (!document.execCommand("copy")) throw new Error("copy refused");
  } finally {
    field.remove();
    focused?.focus();
  }
}

/** Copies `text`, and says for two seconds that it did. A browser that refuses says nothing false. */
export function useCopy(): [copied: boolean, copy: (text: string) => Promise<void>] {
  const [copied, setCopied] = useState(false);
  const copy = useCallback(async (text: string) => {
    try {
      await copyText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, []);
  return [copied, copy];
}

/**
 * One request at a time: for a request whose answer carries a **one-time secret** (create a
 * webhook, rotate its secret). While one is pending, `pending` is true (its button is disabled) and a
 * second `run` is refused at once with `null`, before any request leaves. So the answer that arrives
 * is always the latest request's: no older answer can replace a secret on screen, and no secret is
 * issued that the person never sees.
 */
export function useLatestRequest(): { pending: boolean; run<T>(request: () => Promise<T>): Promise<T | null> } {
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const run = useCallback(async <T,>(request: () => Promise<T>): Promise<T | null> => {
    if (inFlight.current) return null;
    inFlight.current = true;
    setPending(true);
    try {
      return await request();
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }, []);
  return { pending, run };
}

/**
 * Shows a secret once, with Copy, until it is closed; then it is gone from the page. In the warning tone
 * (feedback states): losing it means making a new one, so it reads as a caution, not as news (info) nor as
 * a person waiting (Needs you's teal fill is for that). The key icon in the warning colour and the words
 * "shown only once" carry it, never the colour alone. It arrives once; Copied draws its check.
 *
 * The words default to a webhook secret's. A caller showing another kind of secret (an API key, Settings →
 * API keys) passes its own `words`, a `note` under the title, and may replace the closing button with its own
 * `actions` (a replaced key's "Revoke the old one").
 */
export function SecretOnce({
  secret,
  onClose,
  words,
  note,
  actions,
  testId = "webhook-secret",
}: {
  secret: string;
  onClose(): void;
  words?: { once: string; label: string; copy: string; saved: string };
  note?: ReactNode;
  actions?: ReactNode;
  testId?: string;
}) {
  const t = useT();
  const w = words ?? { once: t("agents.entry.secret_once"), label: t("agents.entry.secret"), copy: t("agents.entry.copy_secret"), saved: t("agents.entry.secret_saved") };
  const id = useId();
  const [copied, copy] = useCopy();
  return (
    <div role="alert" data-tone="warning" className="fb-enter grid gap-2 rounded-md border border-transparent bg-warning-bg p-3 text-sm text-fg">
      <p className="flex items-center gap-2 font-medium">
        <KeyRound aria-hidden className="size-4 shrink-0 text-warning" />
        {w.once}
      </p>
      {note}
      <label htmlFor={id} className="sr-only">
        {w.label}
      </label>
      <Input id={id} readOnly value={secret} className="font-mono text-xs" data-testid={testId} onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => void copy(secret)}>
          {copied ? <Check aria-hidden ref={drawIconRef} data-copied className="fb-draw text-success" /> : <Copy aria-hidden />}
          {copied ? t("agents.entry.copied") : w.copy}
        </Button>
        {actions ?? (
          <Button size="sm" data-secret-close onClick={onClose}>
            {w.saved}
          </Button>
        )}
      </div>
    </div>
  );
}
