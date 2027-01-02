// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **Knowledge** on the agent profile (phase 3 Task 4c; design 6.6, ADR 0005): what the agent knows,
 * from typed text, an uploaded file (PDF, Word, spreadsheet) or a web page, through M06's
 * `getAgentKnowledge`, `addKnowledgeSource` and `removeKnowledgeSource` (oaf-api#482).
 *
 * - **Per source:** its kind, language, status and token count, and the PDF pages that gave no text.
 * - **For the whole set:** its status, its size, the mode the builder gets ("goes into the prompt" or
 *   "searched when needed", the set's own hint against ADR 0005 rule 1's cap; publish decides it
 *   against the pinned models' windows), and whether vectors are used, with the plain reason when
 *   the search is by words only (`knowledgeSearch`).
 * - **Changes are draft writes.** They are offered only while this person holds the draft's edit lock
 *   (which `agent.edit` from `listRoles` gates, as everywhere on the profile); each one moves the
 *   draft revision, so the profile re-reads the agent afterwards (`onDraftChanged`) and its next save
 *   names the revision that is current.
 * - **A file source is a file this person just uploaded** under the agent (M18 `createFile`, owner
 *   `agent`). The screen never sends a file id typed or picked from elsewhere, and the service still
 *   checks that the caller can read the file (`file.not_found` otherwise), which is shown by its key.
 * - While a set is building, the section reads it again every `pollMs` until it is ready or failed.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileText, Globe, LoaderCircle, Plus, Trash2, TriangleAlert, Type, XCircle, type LucideIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { useApi } from "../../api/react";
import type { components } from "../../api/schema";
import { dropReservation, uploadFile, uploadRetryHelps, type ReservedUpload } from "../../api/upload";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input, Textarea } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge, type BadgeTone } from "../../ds/patterns/Badge";
import { Loading, Skeleton } from "../../ds/patterns/Loading";
import { DETAILS_CLASS, DETAILS_ROW_CLASS } from "../../ds/patterns/Details";
import { Disclosure } from "../../ds/patterns/Disclosure";
import { useT } from "../../i18n";
import { addCatalogue } from "../../i18n/lazy";
import words from "../../i18n/lazy/agentKnowledge.json";
import { UploadRetry } from "../shared/UploadRetry";
import { ActivityLine } from "./ActivityLine";
import type { Agent } from "./agents";

/**
 * This section's own words (54 keys), loaded with it rather than with the first page.
 *
 * Moved out of `en.json` and `es.json` while adding the draft fields oaf-ui#58 asked for, because
 * the budget had all but run out: measured on this machine, main (`056bc08`) was **307,089 bytes of
 * its 307,200**, which is **111 bytes of headroom** — and the i18n chunk is 92.4 KB of that first
 * load. These 54 keys are read by this module and nothing else, and this module loads with the
 * agent profile, which is lazy, so the first load was paying for words nobody sees until a profile
 * is open.
 *
 * Measured after the move, same tree, same machine: **305,715 bytes, 1,485 of headroom** — so this
 * change ends up *below* the main it branched from rather than spending the last of the budget.
 * `src/i18n/lazy.ts` names this as the lever and oaf-ui#107 as the ticket; this is one block of it.
 */
addCatalogue(words);

export type AgentKnowledge = components["schemas"]["AgentKnowledge"];
export type KnowledgeSource = components["schemas"]["KnowledgeSource"];
type Language = KnowledgeSource["language"];
type SourceKind = KnowledgeSource["kind"];

export const knowledgeKey = (agentId: string) => ["agent-knowledge", agentId] as const;

/** How often a building set is read again: the ingestion run takes seconds, not milliseconds. */
export const KNOWLEDGE_POLL_MS = 2_000;

/** The file kinds the builder offers (design 6.6: PDF, Word, spreadsheet). */
export const KNOWLEDGE_FILE_TYPES: readonly string[] = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.oasis.opendocument.text",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.oasis.opendocument.spreadsheet",
  "text/csv",
];
/** The extensions the picker offers, which also decide a file whose browser type is empty. */
export const KNOWLEDGE_FILE_EXTENSIONS: readonly string[] = [".pdf", ".doc", ".docx", ".odt", ".xls", ".xlsx", ".ods", ".csv"];
const FILE_ACCEPT = [...KNOWLEDGE_FILE_EXTENSIONS, ...KNOWLEDGE_FILE_TYPES].join(",");
const knownExtension = (name: string) => KNOWLEDGE_FILE_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext));

/**
 * Whether search uses vectors, and why not when it does not (ADR 0005 rules 3-6, the two reasons
 * oaf-api's search answers with). `null` while there is no set to say it of.
 *
 * - The set was embedded: word search always, and meaning-based search for a question the engine
 *   can embed (this screen runs no search, so it never claims a query vector was used).
 * - The workspace has no embedding model (`no_embedding_model`): words only.
 * - The workspace has one but this set was built without it (`embedding_model_unavailable`): words
 *   only until the knowledge is built again.
 */
export type KnowledgeSearch =
  | { kind: "vectors"; model: string }
  | { kind: "text_only"; reason: "no_embedding_model" | "embedding_model_unavailable" };

export function knowledgeSearch(k: AgentKnowledge): KnowledgeSearch | null {
  const set = k.knowledge_set;
  if (!set) return null;
  if (set.embedding_model) return { kind: "vectors", model: set.embedding_model };
  return { kind: "text_only", reason: k.embedding_model ? "embedding_model_unavailable" : "no_embedding_model" };
}

const KIND_ICON: Record<SourceKind, LucideIcon> = { text: Type, file: FileText, url: Globe };
// In progress is the activity chip (a turning loader, a dashed circle under reduced motion), as the
// tests' Working is: one look for work under way (feedback states, working A).
const SOURCE_STATUS: Record<KnowledgeSource["status"], { tone: BadgeTone; icon: LucideIcon }> = {
  pending: { tone: "activity", icon: LoaderCircle },
  ready: { tone: "ok", icon: CheckCircle2 },
  failed: { tone: "danger", icon: XCircle },
};
const SET_STATUS: Record<AgentKnowledge["status"], { tone: BadgeTone; icon: LucideIcon | undefined }> = {
  none: { tone: "neutral", icon: undefined },
  building: { tone: "activity", icon: LoaderCircle },
  ready: { tone: "ok", icon: CheckCircle2 },
  failed: { tone: "danger", icon: XCircle },
};
const LANGUAGES: readonly Language[] = ["english", "spanish", "simple"];

export function KnowledgeSection({
  agent,
  editable,
  ensureLock,
  onDraftChanged,
  pollMs = KNOWLEDGE_POLL_MS,
}: {
  agent: Agent;
  /**
   * True while this person may change the draft and their role allows `agent.edit`: they hold its edit
   * lock, or (the agent page) it is free and `ensureLock` takes it before a write.
   */
  editable: boolean;
  /** The agent page: takes the edit lock before a source is added or removed (slice C3b). */
  ensureLock?: () => Promise<boolean>;
  onDraftChanged(): Promise<void> | void;
  pollMs?: number;
}) {
  const t = useT();
  const id = useId();
  const { i18n } = useTranslation();
  const client = useApi();
  const queryClient = useQueryClient();
  const knowledge = useQuery({
    queryKey: knowledgeKey(agent.id),
    retry: false,
    queryFn: async () => {
      const { data, error } = await client.GET("/v1/agents/{agent_id}/knowledge", { params: { path: { agent_id: agent.id } } });
      if (!data) throw error;
      return data;
    },
    refetchInterval: (query) => (query.state.data?.status === "building" ? pollMs : false),
  });
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const number = new Intl.NumberFormat(i18n.language);
  const k = knowledge.data;
  const search = k ? knowledgeSearch(k) : null;

  const changed = async () => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: knowledgeKey(agent.id) }), onDraftChanged()]);
  };
  const remove = async (source: KnowledgeSource) => {
    setRemoving(source.id);
    setError(null);
    try {
      if (ensureLock && !(await ensureLock())) return;
      const { error: refused, response } = await client.DELETE("/v1/agents/{agent_id}/knowledge/sources/{source_id}", {
        params: { path: { agent_id: agent.id, source_id: source.id } },
      });
      if (!response.ok) throw refused;
      await changed();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setRemoving(null);
    }
  };

  return (
    <section aria-labelledby={`${id}-knowledge`} className="grid gap-4 rounded-lg border border-border bg-surface p-4" data-testid="knowledge-section">
      <div className="grid gap-1">
        <h2 id={`${id}-knowledge`} className="text-base font-semibold">
          {t("agents.knowledge.title")}
        </h2>
        <p className="text-sm text-fg-muted">{t("agents.knowledge.intro")}</p>
      </div>
      {knowledge.isError && <ApiErrorMessage error={asErrorBody(knowledge.error)} />}
      {!k && !knowledge.isError && (
        <Loading
          skeleton={
            <div className="grid gap-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          }
        />
      )}
      {k && (
        <>
          {k.status === "none" ? (
            <p className="text-sm text-fg-muted">{t("agents.knowledge.empty")}</p>
          ) : (
            <dl className={DETAILS_CLASS} aria-label={t("agents.knowledge.summary")}>
              <div className={DETAILS_ROW_CLASS}>
                <dt className="text-fg-muted">{t("agents.knowledge.status")}</dt>
                <dd>
                  <Badge tone={SET_STATUS[k.status].tone} icon={SET_STATUS[k.status].icon}>
                    {t(`agents.knowledge.set_${k.status}`)}
                  </Badge>
                </dd>
              </div>
              {k.status === "failed" && (
                <div className={DETAILS_ROW_CLASS}>
                  <dt className="text-fg-muted">{t("agents.knowledge.failed_why")}</dt>
                  <dd data-testid="knowledge-failed">{failedReason(t, i18n.exists, k.knowledge_set?.reason_code ?? null)}</dd>
                </div>
              )}
              <div className={DETAILS_ROW_CLASS}>
                <dt className="text-fg-muted">{t("agents.knowledge.size")}</dt>
                <dd>
                  {k.status === "building" ? (
                    <ActivityLine role={null} gerund={false} className="text-sm">
                      {t("agents.knowledge.counting")}
                    </ActivityLine>
                  ) : (
                    t("agents.knowledge.tokens", { n: number.format(k.token_count) })
                  )}
                </dd>
              </div>
              {k.mode && (
                <div className={DETAILS_ROW_CLASS}>
                  <dt className="text-fg-muted">{t("agents.knowledge.mode")}</dt>
                  <dd data-testid="knowledge-mode">{t(`agents.knowledge.mode_${k.mode}`)}</dd>
                </div>
              )}
              {search && (
                <div className={DETAILS_ROW_CLASS}>
                  <dt className="text-fg-muted">{t("agents.knowledge.search")}</dt>
                  <dd data-testid="knowledge-search">
                    {search.kind === "vectors" ? (
                      <>
                        {t("agents.knowledge.search_vectors")} <span className="font-mono text-xs">{search.model}</span>
                      </>
                    ) : (
                      // A weaker search than asked for: a warning, with the warning icon in its tone.
                      <span className="inline-flex items-start gap-inline-xs">
                        <TriangleAlert aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-warning" />
                        <span>
                          <span className="font-medium">{t("agents.knowledge.search_text_only")}</span> {t(`agents.knowledge.reason_${search.reason}`)}
                        </span>
                      </span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          )}

          {k.sources.length > 0 && (
            <ul className="grid gap-2" aria-label={t("agents.knowledge.sources")}>
              {k.sources.map((source) => {
                const Icon = KIND_ICON[source.kind];
                const status = SOURCE_STATUS[source.status];
                return (
                  <li key={source.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border p-3 text-sm" data-testid="knowledge-source">
                    <Icon aria-hidden className="size-4 shrink-0 text-fg-muted" />
                    <span className="min-w-0 flex-1 basis-40 break-words font-medium">{source.name}</span>
                    <span className="text-fg-muted">{t(`agents.knowledge.kind_${source.kind}`)}</span>
                    <span className="text-fg-muted">{t(`agents.knowledge.language_${source.language}`)}</span>
                    <Badge tone={status.tone} icon={status.icon}>
                      {t(`agents.knowledge.source_${source.status}`)}
                    </Badge>
                    <span className="tabular-nums text-fg-muted">
                      {source.token_count == null ? t("agents.knowledge.no_count") : t("agents.knowledge.tokens", { n: number.format(source.token_count) })}
                    </span>
                    {editable && (
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={t("agents.knowledge.remove", { name: source.name })}
                        // The one being removed is busy; the others wait while it goes (a moment).
                        busy={removing === source.id}
                        disabled={removing !== null && removing !== source.id}
                        onClick={() => void remove(source)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    )}
                    <PagesWithoutText pages={source.pages_without_text ?? []} />
                  </li>
                );
              })}
            </ul>
          )}
          {error && <ApiErrorMessage error={error} />}

          {editable ? (
            <AddSource agentId={agent.id} onAdded={changed} ensureLock={ensureLock} />
          ) : (
            <p className="text-sm text-fg-muted">
              {t("agents.knowledge.edit_to_change")}
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Page numbers (the service sends each once, in order) with neighbours joined: `[2, 5, 6, 7]` is `["2", "5–7"]`. */
export function pageRanges(pages: readonly number[]): string[] {
  const ranges: [number, number][] = [];
  for (const page of pages) {
    const last = ranges.at(-1);
    if (last && page === last[1] + 1) last[1] = page;
    else ranges.push([page, page]);
  }
  return ranges.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`));
}

/** More ranges than this are folded, so a long list does not push the other sources off a phone. */
const RANGES_SHOWN = 12;

/**
 * The PDF pages the agent does not have (oaf-box#32). "No readable text", never "scanned": a blank
 * page gives none either.
 */
function PagesWithoutText({ pages }: { pages: readonly number[] }) {
  const t = useT();
  if (pages.length === 0) return null;
  const ranges = pageRanges(pages);
  const list = t("agents.knowledge.no_text_pages", { pages: ranges.join(", ") });
  const folded = ranges.length > RANGES_SHOWN;
  return (
    <div className="flex basis-full items-start gap-inline-xs" data-testid="knowledge-no-text">
      <TriangleAlert aria-hidden className="mt-0.5 size-icon-sm shrink-0 text-warning" />
      <div className="min-w-0 wrap-anywhere">
        {t("agents.knowledge.no_text", { count: pages.length, pages: ranges[0] })} {pages.length > 1 && !folded && `${list} `}
        {t("agents.knowledge.no_text_fix", { count: pages.length })}
        {folded && (
          <Disclosure bare summary={t("agents.knowledge.no_text_show")}>
            <p className="m-0">{list}</p>
          </Disclosure>
        )}
      </div>
    </div>
  );
}

function failedReason(t: (key: string) => string, exists: (key: string) => boolean, code: string | null): string {
  const key = code ? `agents.knowledge.failed_${code}` : "";
  return code && exists(key) ? t(key) : t("agents.knowledge.failed_other");
}

/** The form that adds one source: text, a file, or a web page. */
function AddSource({ agentId, onAdded, ensureLock }: { agentId: string; onAdded(): Promise<void>; ensureLock?: () => Promise<boolean> }) {
  const t = useT();
  const id = useId();
  const client = useApi();
  const [kind, setKind] = useState<SourceKind>("text");
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<Language>("simple");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  /** A file reserved under the agent whose bytes did not arrive: Try again carries on with it (oaf-ui#62). */
  const [reserved, setReserved] = useState<ReservedUpload | null>(null);

  const urlValid = /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(url.trim());
  // The browser's type when it gives one; when it gives none (common for .docx and .ods on some
  // systems), the file's extension against the picker's own list, and the service decides from there.
  const fileValid = file !== null && (file.type === "" ? knownExtension(file.name) : KNOWLEDGE_FILE_TYPES.includes(file.type));
  const problem =
    kind === "text" ? (text.trim() === "" ? t("agents.knowledge.text_required") : null)
    : kind === "url" ? (urlValid ? null : t("agents.knowledge.url_invalid"))
    : file === null ? t("agents.knowledge.file_required")
    : fileValid ? null
    : t("agents.knowledge.file_type");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (problem) return;
    setBusy(true);
    setError(null);
    try {
      if (ensureLock && !(await ensureLock())) return;
      const label = name.trim() === "" ? null : name.trim();
      let source: components["schemas"]["AddKnowledgeSourceRequest"];
      if (kind === "file") {
        // Uploaded under this agent, then named by the id the upload answered with — never an id from
        // anywhere else.
        try {
          const stored = await uploadFile(client, { kind: "agent", id: agentId }, file!, {
            resume: reserved,
            onReserved: (next) => {
              // Another file was picked after a stopped upload: its reservation is not carried on, so it goes.
              if (reserved !== null && reserved.meta.id !== next.meta.id) void dropReservation(client, reserved);
              setReserved(next);
            },
          });
          setReserved(null);
          source = { file_id: stored.id, name: label, language };
        } catch (refused) {
          // A reservation the service no longer holds cannot be carried on: the next Add reserves anew.
          if (asErrorBody(refused).error.code === "file.not_found") setReserved(null);
          throw refused;
        }
      } else if (kind === "url") source = { url: url.trim(), name: label, language };
      else source = { text, name: label, language };
      const { data, error: refused } = await client.POST("/v1/agents/{agent_id}/knowledge/sources", {
        params: { path: { agent_id: agentId } },
        body: source,
      });
      if (!data) throw refused;
      setName("");
      setText("");
      setUrl("");
      setFile(null);
      setFileKey((n) => n + 1);
      setTried(false);
      await onAdded();
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={(e) => void submit(e)} aria-labelledby={`${id}-add`} className="grid gap-3 rounded-md border border-border p-3">
      <h3 id={`${id}-add`} className="text-sm font-medium">
        {t("agents.knowledge.add_title")}
      </h3>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">{t("agents.knowledge.kind")}</legend>
        <div className="flex flex-wrap gap-4">
          {(["text", "file", "url"] as const).map((option) => (
            <label key={option} className="inline-flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`${id}-kind`}
                value={option}
                checked={kind === option}
                onChange={() => {
                  setKind(option);
                  setTried(false);
                }}
                className="size-4 accent-accent"
              />
              {t(`agents.knowledge.kind_${option}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {kind === "text" && (
        <Field label={t("agents.knowledge.text")} error={tried ? problem : undefined}>
          {(p) => <Textarea {...p} rows={5} value={text} maxLength={1_000_000} onChange={(e) => setText(e.target.value)} />}
        </Field>
      )}
      {kind === "file" && (
        <Field label={t("agents.knowledge.file")} description={t("agents.knowledge.file_hint")} error={tried ? problem : undefined}>
          {(p) => (
            <Input
              {...p}
              key={fileKey}
              type="file"
              accept={FILE_ACCEPT}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="h-auto py-1.5"
            />
          )}
        </Field>
      )}
      {kind === "url" && (
        <Field label={t("agents.knowledge.url")} error={tried ? problem : undefined}>
          {(p) => <Input {...p} type="url" inputMode="url" value={url} maxLength={2048} placeholder={t("agents.knowledge.url_placeholder")} onChange={(e) => setUrl(e.target.value)} />}
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("agents.knowledge.name")} description={t("agents.knowledge.name_hint")}>
          {(p) => <Input {...p} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={t("agents.knowledge.language")} description={t("agents.knowledge.language_hint")}>
          {(p) => (
            <Select value={language} onValueChange={(v) => setLanguage(v as Language)}>
              <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGES.map((lang) => (
                  <SelectItem key={lang} value={lang}>
                    {t(`agents.knowledge.language_${lang}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      </div>
      {error && <ApiErrorMessage error={error} />}
      {/* The upload stopped half way: carry on with the same file, or drop its reservation. */}
      {error && uploadRetryHelps(error) && kind === "file" && reserved !== null && reserved.file === file && (
        <UploadRetry
          reserved={reserved}
          busy={busy}
          retrySubmits
          onDiscarded={() => {
            setReserved(null);
            setError(null);
          }}
        />
      )}
      <Button type="submit" className="w-fit" busy={busy} busyLabel={t(kind === "file" ? "ds.busy.importing" : "ds.busy.saving")}>
        <Plus aria-hidden />
        {t("agents.knowledge.add")}
      </Button>
    </Form>
  );
}
