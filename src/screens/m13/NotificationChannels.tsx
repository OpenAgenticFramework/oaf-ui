// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **My notifications** (M13 section 3, P4S-31; phase 4 Task 7d), at `/account/notifications`: where
 * approvals and form requests reach this person besides email.
 *
 * - **Email needs no row**: the account's verified address is always a channel, so it is shown first
 *   and cannot be removed.
 * - **Adding** a Mattermost username sends a six-digit code on that channel
 *   (`addMyNotificationChannel`). Until the code is entered the channel receives nothing but its code,
 *   so the row says it is waiting and offers the code field. The code lasts 10 minutes and allows 5
 *   tries; a late or fifth wrong one is `notify.verification_expired`, and the way on is to remove the
 *   channel and add it again, which the message says.
 * - An adapter the workspace has not configured is
 *   `notify.channel_kind_unavailable`, shown by its key like every refusal.
 */
import { useInfiniteQuery, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { ArrowLeft, CircleCheck, Clock, Mail } from "lucide-react";
import { useState, type FormEvent } from "react";
import { asErrorBody, type ApiErrorBody } from "../../api/errors";
import { readPage } from "../../api/paging";
import { useApi, useMe } from "../../api/react";
import type { components } from "../../api/schema";
import { Button } from "../../ds/components/button";
import { Field, Form } from "../../ds/components/form";
import { Input } from "../../ds/components/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ds/components/select";
import { ApiErrorBanner, ApiErrorMessage } from "../../ds/patterns/ApiErrorMessage";
import { Badge } from "../../ds/patterns/Badge";
import { Page, PageHeader } from "../../ds/patterns/Page";
import { Loading } from "../../ds/patterns/Loading";
import { DrawIcon } from "../../ds/patterns/DrawIcon";
import { useT } from "../../i18n";
import { Link } from "../../shell/router";

export type NotificationChannel = components["schemas"]["NotificationChannel"];
type ChatKind = components["schemas"]["NotificationChannelCreate"]["kind"];

export const CHANNELS_KEY = ["me", "notification-channels"] as const;
/** A screenful; the list takes the kernel's `limit` (1..200) and `cursor`. */
export const CHANNELS_PAGE = 25;
/** Telegram joins when its adapter exists (oaf-api#534). */
const KINDS: ChatKind[] = ["mattermost"];

type ChannelPage = { items: NotificationChannel[]; next_cursor?: string | null };

/** Changes the loaded pages in place, so a row added, confirmed or removed shows without a re-read. */
function updateRows(queryClient: QueryClient, change: (pages: ChannelPage[]) => ChannelPage[]): void {
  queryClient.setQueryData<InfiniteData<ChannelPage, string | null>>(CHANNELS_KEY, (data) => (data ? { ...data, pages: change(data.pages) } : data));
}

export default function NotificationChannels() {
  const t = useT();
  const client = useApi();
  const me = useMe();
  const query = useInfiniteQuery({
    queryKey: CHANNELS_KEY,
    initialPageParam: null as string | null,
    getNextPageParam: (last: ChannelPage) => last.next_cursor,
    queryFn: (query): Promise<ChannelPage> =>
      readPage(async (cursor, signal) => {
        const { data, error } = await client.GET("/v1/me/notification-channels", { params: { query: { limit: CHANNELS_PAGE, cursor } }, signal });
        if (!data) throw error;
        return data;
      }, query.pageParam ?? undefined, { query }),
  });
  const rows = query.data?.pages.flatMap((page) => page.items);

  return (
    <Page width="form">
      {/* The page's head is one group, as on the run page: the way back, the title and what the page is for
          read together, and the shell keeps the group beside its menu button on a phone. */}
      <div className="grid gap-stack-xs">
        <Link href="/account" className="inline-flex w-fit items-center gap-inline-xs text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline">
          <ArrowLeft aria-hidden className="size-icon-sm" />
          {t("notifications.back")}
        </Link>
        <PageHeader title={t("notifications.title")} />
        <p className="text-sm text-fg-muted">{t("notifications.intro")}</p>
      </div>

      <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="channels-list">
        <h2 id="channels-list" className="text-base font-semibold text-fg">
          {t("notifications.channels")}
        </h2>
        <ul className="grid gap-3">
          <li className="flex flex-wrap items-center gap-3 text-sm">
            <Mail aria-hidden className="size-4 text-fg-muted" />
            <span className="font-medium text-fg">{t("notifications.kind.email")}</span>
            <span className="break-all text-fg">{me.email}</span>
            <span className="text-fg-muted">{t("notifications.email_always")}</span>
          </li>
          {query.isPending && <li>
            <Loading />
          </li>}
          {rows?.map((channel) => <ChannelRow key={channel.id} channel={channel} />)}
        </ul>
        {query.hasNextPage && (
          <Button variant="secondary" className="w-fit" busy={query.isFetchingNextPage} busyLabel={t("ds.busy.loading")} onClick={() => void query.fetchNextPage()}>
            {t("notifications.load_more")}
          </Button>
        )}
        {query.isError && <ApiErrorBanner error={asErrorBody(query.error)} onRetry={() => void query.refetch()} />}
      </section>

      <AddChannel />
    </Page>
  );
}

function ChannelRow({ channel }: { channel: NotificationChannel }) {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const verified = channel.verified_at !== null;

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || code.trim() === "") return;
    setBusy(true);
    setError(null);
    try {
      const { data, error: refused } = await client.POST("/v1/me/notification-channels/{channel_id}/verify", {
        params: { path: { channel_id: channel.id } },
        body: { code: code.trim() },
      });
      if (!data) throw refused;
      updateRows(queryClient, (pages) => pages.map((page) => ({ ...page, items: page.items.map((r) => (r.id === data.id ? data : r)) })));
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const { error: refused, response } = await client.DELETE("/v1/me/notification-channels/{channel_id}", { params: { path: { channel_id: channel.id } } });
      if (!response.ok) throw refused;
      updateRows(queryClient, (pages) => pages.map((page) => ({ ...page, items: page.items.filter((r) => r.id !== channel.id) })));
    } catch (thrown) {
      setError(asErrorBody(thrown));
      setBusy(false);
    }
  };

  const kindName = t(`notifications.kind.${channel.kind}`);
  return (
    <li className="grid gap-2 border-t border-border pt-3" data-channel-id={channel.id}>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-medium text-fg">{kindName}</span>
        <span className="font-mono break-all text-fg">{channel.address}</span>
        <span className="inline-flex" data-channel-state={verified ? "verified" : "waiting"}>
          <Badge tone={verified ? "ok" : "neutral"} icon={verified ? CircleCheck : Clock}>
            {t(verified ? "notifications.verified" : "notifications.waiting")}
          </Badge>
        </span>
        <Button variant="secondary" size="sm" className="ml-auto" busy={busy} busyLabel={t("ds.busy.deleting")} onClick={() => void remove()} aria-label={t("notifications.remove_named", { kind: kindName, address: channel.address })}>
          {t("notifications.remove")}
        </Button>
      </div>
      {!verified && (
        <Form onSubmit={(e) => void verify(e)} className="flex flex-wrap items-end gap-2">
          <Field label={t("notifications.code")} description={t("notifications.code_help", { kind: kindName })} className="min-w-0 flex-1">
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              />
            )}
          </Field>
          <Button type="submit" busy={busy} busyLabel={t("ds.busy.checking")} disabled={code.length === 0}>
            {t("notifications.confirm")}
          </Button>
        </Form>
      )}
      {error && <ApiErrorMessage error={error} />}
    </li>
  );
}

function AddChannel() {
  const t = useT();
  const client = useApi();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<ChatKind>("mattermost");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiErrorBody | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || address.trim() === "") return;
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      const { data, error: refused } = await client.POST("/v1/me/notification-channels", { body: { kind, address: address.trim() } });
      if (!data) throw refused;
      // The newest is last in the service's order: it joins the last loaded page.
      updateRows(queryClient, (pages) => pages.map((page, i) => (i === pages.length - 1 ? { ...page, items: [...page.items, data] } : page)));
      setSent(t("notifications.code_sent", { kind: t(`notifications.kind.${data.kind}`), address: data.address }));
      setAddress("");
    } catch (thrown) {
      setError(asErrorBody(thrown));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="grid gap-3 rounded-lg border border-border bg-surface p-4" aria-labelledby="channels-add">
      <h2 id="channels-add" className="text-base font-semibold text-fg">
        {t("notifications.add_title")}
      </h2>
      <Form onSubmit={(e) => void add(e)}>
        <Field label={t("notifications.kind_label")}>
          {(p) => (
            <Select value={kind} onValueChange={(v) => setKind(v as ChatKind)}>
              <SelectTrigger id={p.id} aria-describedby={p["aria-describedby"]} className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`notifications.kind.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field label={t(`notifications.address.${kind}`)} description={t(`notifications.address_help.${kind}`)}>
          {(p) => (
            <Input
              {...p}
              autoComplete="off"
              spellCheck={false}
              inputMode={kind === "telegram" ? "numeric" : "text"}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          )}
        </Field>
        {error && <ApiErrorMessage error={error} />}
        {sent && (
          <p role="status" className="inline-flex items-center gap-inline-xs text-sm text-success">
            <DrawIcon icon={CircleCheck} className="size-icon-sm shrink-0" />
            {sent}
          </p>
        )}
        <Button type="submit" className="w-fit" busy={busy} busyLabel={t("ds.busy.sending")} disabled={address.trim() === ""}>
          {t("notifications.add")}
        </Button>
      </Form>
    </section>
  );
}
