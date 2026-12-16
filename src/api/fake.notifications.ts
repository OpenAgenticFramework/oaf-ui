// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * FakeApi's M13 notification settings (M13 section 3, phase 4 Task 5d, oaf-api#63): a member's own
 * chat channels with their one-time code, the workspace's Mattermost adapter (admin) and the
 * installation's Telegram bot (operator). None of these operations is in oaf-api's published
 * document yet; their shapes are transcribed in `openapi/pending.json` from the contract.
 *
 * Held to the contract's rules, in the order it states them:
 *
 * - `addMyNotificationChannel` answers `notify.channel_kind_unavailable` while that adapter is not
 *   configured, and otherwise **sends a six-digit code on the channel** (here: records it in
 *   `sentCodes`, which is how a test reads the message the person would get). At most 3 codes per
 *   channel address and 10 per person per hour; a further add is `notify.verification_rate_limited`.
 * - `verifyMyNotificationChannel`: a wrong code is `notify.verification_failed`, the fifth wrong one
 *   or a late one `notify.verification_expired`.
 * - **A bot token is write-only.** Neither read ever carries one, and a Mattermost token is bound to
 *   the URL it was saved with: a changed `server_url` without a new `bot_token` is
 *   `notify.chat_settings_invalid` and changes nothing. A token in `rejectedTokens` is one the
 *   service's check against Mattermost or Telegram refuses (same code, nothing stored).
 */
import type { components } from "./schema";
import type { components as pending } from "./schema.pending";

type Schemas = components["schemas"];
export type FakeNotificationChannel = Schemas["NotificationChannel"];
export type FakeMattermostAdapter = Schemas["MattermostAdapter"];
export type FakeTelegramAdapter = pending["schemas"]["TelegramAdapter"];

export interface NotificationHost {
  userId(): string;
  may(action: string): boolean;
  clock(): string;
  json(body: unknown, status?: number): Response;
  error(status: number, code: string, details?: Record<string, unknown>): Response;
  page<T>(items: T[], prefix: string): Response;
}

export interface NotificationRequest {
  method: string;
  body: unknown;
}

/** M13's action for the Mattermost settings (`notification_settings.manage`, min role admin). */
export const NOTIFICATION_SETTINGS_MANAGE = "notification_settings.manage";

const CODE_TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const CODES_PER_ADDRESS = 3;
const CODES_PER_USER = 10;

interface Pending {
  code: string;
  expiresAt: number;
  attempts: number;
}

export class FakeNotifications {
  /** Every member's channels, oldest first; each person sees only their own. */
  readonly channels: (FakeNotificationChannel & { user_id: string })[] = [];
  /** The one-time code last sent on each channel, by channel id: what the person reads on it. */
  readonly sentCodes = new Map<string, string>();
  /** Tokens the service's check against the chat service refuses. */
  readonly rejectedTokens = new Set<string>();
  /** The stored bot tokens. Kept for a test to prove they never come back; no read returns them. */
  readonly storedTokens: { mattermost: string | null; telegram: string | null } = { mattermost: null, telegram: null };
  mattermost: FakeMattermostAdapter = { server_url: null, configured: false, configured_at: null };
  telegram: FakeTelegramAdapter = { bot_username: null, configured: false, configured_at: null };
  /** Milliseconds now; a test moves it to make a code late. */
  now: () => number = () => Date.now();
  private readonly pending = new Map<string, Pending>();
  private readonly sends: { userId: string; address: string; at: number }[] = [];
  private seq = 0;

  constructor(private readonly host: NotificationHost) {}

  configureMattermost(serverUrl: string, token = "mm-planted"): void {
    this.storedTokens.mattermost = token;
    this.mattermost = { server_url: serverUrl, configured: true, configured_at: this.host.clock() };
  }

  configureTelegram(botUsername: string, token = "tg-planted"): void {
    this.storedTokens.telegram = token;
    this.telegram = { bot_username: botUsername, configured: true, configured_at: this.host.clock() };
  }

  /** Plants a channel of the signed-in person's, verified unless `verified` is false. */
  plantChannel(kind: "mattermost" | "telegram", address: string, verified = true): string {
    const channel = this.newChannel(kind, address);
    if (verified) channel.verified_at = this.host.clock();
    return channel.id;
  }

  route(req: NotificationRequest, path: string): Response | null {
    const call = `${req.method} ${path}`;
    if (call === "GET /v1/me/notification-channels") return this.host.page(this.mine().map(publicView), "nchcur");
    if (call === "POST /v1/me/notification-channels") return this.add(req.body);
    const one = /^\/v1\/me\/notification-channels\/([^/]+)(\/verify)?$/.exec(path);
    if (one) {
      const channel = this.mine().find((c) => c.id === one[1]);
      if (one[2] && req.method === "POST") return channel ? this.verify(channel, req.body) : this.host.error(404, "notify.channel_not_found");
      if (!one[2] && req.method === "DELETE") {
        if (!channel) return this.host.error(404, "notify.channel_not_found");
        this.channels.splice(this.channels.indexOf(channel), 1);
        this.pending.delete(channel.id);
        return new Response(null, { status: 204 });
      }
      return null;
    }
    if (path === "/v1/settings/notifications/mattermost") {
      if (!this.host.may(NOTIFICATION_SETTINGS_MANAGE)) return this.host.error(403, "auth.forbidden");
      if (req.method === "GET") return this.host.json(this.mattermost);
      if (req.method === "PUT") return this.putMattermost(req.body);
      return null;
    }
    // The operator gate is the caller's (`routeSetup` passes every `/v1/operator/` path first).
    if (path === "/v1/operator/notifications/telegram") {
      if (req.method === "GET") return this.host.json(this.telegram);
      if (req.method === "PUT") return this.putTelegram(req.body);
      return null;
    }
    return null;
  }

  private mine() {
    const me = this.host.userId();
    return this.channels.filter((c) => c.user_id === me);
  }

  private newChannel(kind: "mattermost" | "telegram", address: string) {
    this.seq += 1;
    const channel = { id: `nch_${this.seq.toString(16).padStart(32, "0")}`, kind, address, verified_at: null as string | null, created_at: this.host.clock(), user_id: this.host.userId() };
    this.channels.push(channel);
    return channel;
  }

  private add(body: unknown): Response {
    const { kind, address } = (body ?? {}) as { kind?: unknown; address?: unknown };
    if ((kind !== "mattermost" && kind !== "telegram") || typeof address !== "string" || address.trim() === "") {
      return this.host.error(422, "request.validation");
    }
    if (!(kind === "mattermost" ? this.mattermost : this.telegram).configured) return this.host.error(409, "notify.channel_kind_unavailable");
    const now = this.now();
    const recent = this.sends.filter((s) => s.userId === this.host.userId() && now - s.at < 3_600_000);
    if (recent.length >= CODES_PER_USER || recent.filter((s) => s.address === `${kind}:${address}`).length >= CODES_PER_ADDRESS) {
      return this.host.error(429, "notify.verification_rate_limited");
    }
    const channel = this.newChannel(kind, address.trim());
    this.sends.push({ userId: this.host.userId(), address: `${kind}:${address}`, at: now });
    const code = String(100_000 + ((this.seq * 7919) % 900_000));
    this.pending.set(channel.id, { code, expiresAt: now + CODE_TTL_MS, attempts: 0 });
    this.sentCodes.set(channel.id, code);
    return this.host.json(publicView(channel), 201);
  }

  private verify(channel: FakeNotificationChannel, body: unknown): Response {
    if (channel.verified_at) return this.host.json(publicView(channel));
    const pending = this.pending.get(channel.id);
    if (!pending || this.now() > pending.expiresAt) return this.host.error(400, "notify.verification_expired");
    const { code } = (body ?? {}) as { code?: unknown };
    if (code !== pending.code) {
      pending.attempts += 1;
      if (pending.attempts >= MAX_ATTEMPTS) {
        this.pending.delete(channel.id);
        return this.host.error(400, "notify.verification_expired");
      }
      return this.host.error(400, "notify.verification_failed");
    }
    this.pending.delete(channel.id);
    channel.verified_at = this.host.clock();
    return this.host.json(publicView(channel));
  }

  private putMattermost(body: unknown): Response {
    const { server_url: url, bot_token: token } = (body ?? {}) as { server_url?: unknown; bot_token?: unknown };
    if (typeof url !== "string" || !/^https?:\/\/[^/\s]+/.test(url)) return this.host.error(400, "notify.chat_settings_invalid");
    const hasToken = typeof token === "string" && token !== "";
    // A stored token is bound to the URL it was saved with: a new URL needs a new token.
    if (!hasToken && (url !== this.mattermost.server_url || this.storedTokens.mattermost === null)) return this.host.error(400, "notify.chat_settings_invalid");
    if (hasToken && this.rejectedTokens.has(token)) return this.host.error(400, "notify.chat_settings_invalid");
    if (hasToken) this.storedTokens.mattermost = token;
    this.mattermost = { server_url: url, configured: true, configured_at: this.host.clock() };
    return this.host.json(this.mattermost);
  }

  private putTelegram(body: unknown): Response {
    const { bot_token: token } = (body ?? {}) as { bot_token?: unknown };
    if (typeof token !== "string" || token === "" || this.rejectedTokens.has(token)) return this.host.error(400, "notify.chat_settings_invalid");
    this.storedTokens.telegram = token;
    // `getMe` names the bot; the fake answers with one fixed name.
    this.telegram = { bot_username: "oaf_alerts_bot", configured: true, configured_at: this.host.clock() };
    return this.host.json(this.telegram);
  }
}

function publicView(channel: FakeNotificationChannel & { user_id?: string }): FakeNotificationChannel {
  return { id: channel.id, kind: channel.kind, address: channel.address, verified_at: channel.verified_at, created_at: channel.created_at };
}
