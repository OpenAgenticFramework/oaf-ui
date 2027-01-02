// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * Adding a provider, editing one, and replacing its key (M04 section 3).
 *
 * **The key is write-only.** The field opens empty on every mode, including the replace-key one, and
 * nothing fills it from the server — M04 returns neither the key nor its handle, so there is nothing
 * to fill it from and no code here that would try. It is sent in the body of exactly one call and
 * the component is unmounted with the dialog, so the pasted value does not outlive the save.
 *
 * **Editing is not a door to the key.** `updateProvider` takes a name, an address and a region and
 * nothing else, and this form sends only the fields that changed, so saving a rename cannot put back
 * an address somebody else edited meanwhile.
 *
 * **Bedrock is not offered.** The service refuses `bedrock` with `provider.kind_unsupported` because
 * no SigV4 request can be signed until M10 lands in phase 2, and a key is never stored untested — so
 * the only outcome of choosing it would be that refusal. An existing Bedrock provider is still shown
 * and editable; what is withheld is the offer to add one.
 *
 * **In the Connections sheet** (not `inline`; oaf-ui#132, mockup V4) a new provider's kind is a set of
 * cards rather than a menu, its name is suggested from the kind until somebody types one, and the
 * submit says what it does: "Add and test". The inline form keeps its menu and its words.
 *
 * **`inline`** draws the same form on a page instead of in a dialog (Home's assistant place, M15
 * rule 2: "the place … offers the provider form"): a heading and a paragraph instead of the
 * dialog's title and description, and no Cancel unless `onCancel` is given. The fields, the checks
 * and the one call it makes are the same code, so the place cannot drift from the connections
 * screen.
 */
import { Plus } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useApi } from "../../api/react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { cn } from "../../ds/cn";
import { DialogDescription, DialogFooter, DialogTitle } from "../../ds/components/dialog";
import { Field, Form, Label } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import connectionsScreenWords from "../../i18n/lazy/connectionsScreen.json";
import type { ResultTone } from "../m05/parts";

addCatalogue(connectionsScreenWords);

export type Provider = components["schemas"]["Provider"];
export type ProviderKind = Provider["kind"];
export type ProviderWithTest = components["schemas"]["ProviderWithTest"];

/** The notice a finished save asks the list to show, as a catalogue key and its values. */
export interface SaveNotice {
  key: string;
  vars: Record<string, unknown>;
  /** How it came out (feedback states): success when left out; a refused key is a warning. */
  tone?: ResultTone;
}

export const PROVIDERS_KEY = ["providers"] as const;

/** The kinds this form offers, in the order the screen lists them. `bedrock` is absent: see above. */
export const OFFERED_KINDS: readonly ProviderKind[] = ["anthropic", "openai", "openrouter", "gemini", "ollama", "openai_compatible"];

/** M04's catalogue: the kinds reached at an address the person gives, rather than a published one. */
const NEEDS_BASE_URL: ReadonlySet<string> = new Set(["ollama", "openai_compatible"]);

/** M04 stores a key for every kind but Ollama, which is reached without one. */
export function needsKey(kind: string): boolean {
  return kind !== "ollama";
}

export function needsBaseUrl(kind: string): boolean {
  return NEEDS_BASE_URL.has(kind);
}

type Mode = "create" | "edit" | "key";

export function ProviderForm({
  mode,
  provider,
  onDone,
  onCancel,
  inline,
  description,
}: {
  mode: Mode;
  provider?: Provider;
  /** Answered with what to show, and the provider when one was created (with its key test). */
  onDone(notice: SaveNotice, created?: ProviderWithTest): void;
  onCancel?(): void;
  inline?: boolean;
  /** Replaces the default description (the inline form says why the assistant needs it). */
  description?: string;
}) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<ProviderKind>(provider?.kind ?? OFFERED_KINDS[0]);
  /** The sheet suggests the kind's name until somebody types one (mockup V4: "Anthropic"). */
  const sheet = !inline;
  const [name, setName] = useState(provider?.name ?? (mode === "create" && sheet ? suggestedName(OFFERED_KINDS[0], t) : ""));
  const [named, setNamed] = useState(false);
  const [baseUrl, setBaseUrl] = useState(provider?.base_url ?? "");
  const [region, setRegion] = useState(provider?.region ?? "");
  /** Never seeded, never read back: the only way a value gets in here is somebody typing it. */
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);

  const pickKind = (next: ProviderKind) => {
    setKind(next);
    if (!named) setName(suggestedName(next, t));
  };

  const title =
    mode === "create" ? t("connections.provider_form.add_title") : t(`connections.provider_form.${mode === "key" ? "key_title" : "edit_title"}`, { name: provider?.name ?? "" });
  // The sheet says what happens on Add: the key is tested at once (`createProvider` answers with the test).
  const submitLabel = mode === "create" && sheet ? t("connections.list.add_and_test") : t(`connections.provider_form.save_${mode === "create" ? "add" : mode}`);
  const wantsKey = needsKey(kind);
  const wantsBaseUrl = needsBaseUrl(kind);
  const ready =
    mode === "key"
      ? key.trim() !== ""
      : name.trim() !== "" && (!wantsBaseUrl || baseUrl.trim() !== "") && (mode === "edit" || !wantsKey || key.trim() !== "");

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const [notice, created] = await send();
      await queryClient.invalidateQueries({ queryKey: PROVIDERS_KEY });
      onDone(notice, created);
    } catch (thrown) {
      // What was typed stays: a refusal should cost a correction, not a retype. The key included —
      // `provider.key_rejected` is often a key pasted with a stray character.
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const send = async (): Promise<[SaveNotice, ProviderWithTest?]> => {
    if (mode === "key") {
      const { data, error: refused } = await client.PUT("/v1/providers/{provider_id}/key", {
        params: { path: { provider_id: provider!.id } },
        body: { key },
      });
      if (!data) throw refused;
      return [{ key: "connections.provider_form.key_replaced", vars: { name: data.name, count: data.test.models_found } }];
    }
    if (mode === "edit") {
      // Only what changed, so this form cannot put back a field somebody else has since edited.
      const changes: { name?: string; base_url?: string | null; region?: string | null } = {};
      if (name !== provider!.name) changes.name = name;
      if (wantsBaseUrl && baseUrl !== (provider!.base_url ?? "")) changes.base_url = baseUrl;
      if (provider!.kind === "bedrock" && region !== (provider!.region ?? "")) changes.region = region;
      const { data, error: refused } = await client.PATCH("/v1/providers/{provider_id}", {
        params: { path: { provider_id: provider!.id } },
        body: changes,
      });
      if (!data) throw refused;
      return [{ key: "connections.provider_form.saved", vars: { name: data.name } }];
    }
    const { data, error: refused } = await client.POST("/v1/providers", {
      body: {
        kind,
        name,
        ...(wantsBaseUrl ? { base_url: baseUrl } : {}),
        ...(wantsKey ? { key } : {}),
      },
    });
    if (!data) throw refused;
    if (!data.test.ok) return [{ key: "connections.provider_form.added_refused", vars: { name: data.name }, tone: "warning" }, data];
    return [{ key: "connections.provider_form.added", vars: { name: data.name, count: data.test.models_found } }, data];
  };

  const body = description ?? (mode === "key" ? t("connections.provider_form.key_hint") : t("connections.providers.body"));
  const Footer = inline ? InlineFooter : DialogFooter;
  return (
    <>
      {inline ? (
        <>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-fg-muted">{body}</p>
        </>
      ) : (
        <>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </>
      )}
      {error && <ApiErrorMessage error={error} />}
      <Form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void save();
        }}
      >
        {mode === "create" && sheet ? (
          // The sheet (mockup V4): the kinds as cards, one choice, the native radios keep the keyboard.
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium text-fg">{t("connections.provider_form.kind")}</legend>
            <div className="grid gap-2 tablet:grid-cols-2">
              {OFFERED_KINDS.map((k) => (
                <KindCard key={k} kind={k} checked={kind === k} onPick={() => pickKind(k)} />
              ))}
            </div>
          </fieldset>
        ) : mode === "create" ? (
          <Field label={t("connections.provider_form.kind")}>
            {(p) => (
              <Select value={kind} onValueChange={(v) => setKind(v as ProviderKind)}>
                <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OFFERED_KINDS.map((k) => (
                    <SelectItem key={k} value={k}>
                      {t(`connections.provider_form.kind_${k}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        ) : (
          <div className="grid gap-stack-sm">
            <Label>{t("connections.provider_form.kind")}</Label>
            <p className="text-sm text-fg">{t(`connections.provider_form.kind_${provider!.kind}`)}</p>
          </div>
        )}

        {mode !== "key" && (
          <Field label={t("connections.provider_form.name")} description={t("connections.provider_form.name_hint")}>
            {(p) => (
              <Input
                {...p}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNamed(true);
                }}
                // The sheet suggests a name; typing replaces it rather than adding to it.
                onFocus={sheet && !named ? (e) => e.target.select() : undefined}
                autoComplete="off"
                autoFocus={mode === "create" && !inline}
              />
            )}
          </Field>
        )}

        {mode !== "key" && wantsBaseUrl && (
          <Field label={t("connections.provider_form.base_url")} description={t("connections.provider_form.base_url_hint")}>
            {(p) => <Input {...p} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} inputMode="url" autoComplete="off" />}
          </Field>
        )}

        {mode === "edit" && provider!.kind === "bedrock" && (
          <Field label={t("connections.provider_form.region")}>
            {(p) => <Input {...p} value={region} onChange={(e) => setRegion(e.target.value)} autoComplete="off" />}
          </Field>
        )}

        {mode === "create" &&
          (wantsKey ? (
            <Field label={t("connections.provider_form.key")} description={t("connections.provider_form.key_hint")}>
              {(p) => <Input {...p} type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} />}
            </Field>
          ) : (
            <p className="text-sm text-fg-muted">{t("connections.provider_form.key_not_needed")}</p>
          ))}

        {mode === "key" && (
          <Field label={t("connections.provider_form.key")} description={t("connections.provider_form.key_hint")}>
            {(p) => <Input {...p} type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} autoFocus />}
          </Field>
        )}

        {mode === "edit" && provider!.has_key && <p className="text-sm text-fg-muted">{t("connections.provider_form.key_kept")}</p>}

        <Footer>
          {onCancel && (
            <Button variant="secondary" onClick={onCancel}>
              {t("ds.cancel")}
            </Button>
          )}
          <Button type="submit" disabled={!busy && !ready} busy={busy} busyLabel={t(mode === "create" ? "ds.busy.creating" : "ds.busy.saving")}>
            {mode === "create" && sheet && <Plus aria-hidden />}
            {submitLabel}
          </Button>
        </Footer>
      </Form>
    </>
  );
}

function InlineFooter({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-2">{children}</div>;
}

/** The name the sheet suggests for `kind`: its own name, but none for a server only its owner can name. */
function suggestedName(kind: ProviderKind, t: (key: string) => string): string {
  return kind === "openai_compatible" ? "" : t(`connections.provider_form.kind_${kind}`);
}

/**
 * One kind as a card: the whole card is the radio's label. Its name is the kind's; the line under it,
 * for the kinds that need one, says what is different about it.
 */
function KindCard({ kind, checked, onPick }: { kind: ProviderKind; checked: boolean; onPick(): void }) {
  const t = useT();
  const titleId = useId();
  const bodyId = useId();
  const hint = KIND_HINTS[kind];
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-md border border-border bg-surface p-3 text-sm hover:border-border-strong has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent",
        checked && "border-border-strong bg-accent-subtle",
      )}
    >
      <input
        type="radio"
        name="provider-kind"
        value={kind}
        className="mt-0.5 size-4 shrink-0 accent-accent"
        checked={checked}
        onChange={onPick}
        aria-labelledby={titleId}
        aria-describedby={hint ? bodyId : undefined}
      />
      <span className="grid min-w-0 gap-stack-xs">
        <span id={titleId} className="font-medium text-fg">
          {t(`connections.provider_form.kind_${kind}`)}
        </span>
        {hint && (
          <span id={bodyId} className="text-fg-muted">
            {t(hint)}
          </span>
        )}
      </span>
    </label>
  );
}

/** The kinds whose card says one more thing: where it runs, or what it covers. */
const KIND_HINTS: Partial<Record<ProviderKind, string>> = {
  ollama: "connections.list.kind_hint_ollama",
  openai_compatible: "connections.list.kind_hint_compatible",
};
