// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * The run-event stream reader (ADR 0009 point 6, ADR 0015). `EventSource` cannot send a bearer, so the
 * stream is read with the generated client (`parseAs: "stream"`) and a stream reader. A dropped stream
 * reconnects with `Last-Event-ID`; an expired token is refreshed by the client's transport on the
 * reconnect, which then resumes from the last id.
 */
import type { ApiClient } from "./client";
import { isApiErrorBody, uiError, type ApiErrorBody } from "./errors";

export interface RawSseEvent {
  id: string;
  event: string;
  data: string;
}

export interface RunEvent {
  /** `<epoch>.<seq>` */
  id: string;
  type: string;
  data: unknown;
}

export type StreamStatus = "connecting" | "open" | "interrupted" | "closed";

/** An incremental parser for `text/event-stream` (the WHATWG rules the stream uses). */
export class SseParser {
  retryMs: number | null = null;
  private buffer = "";
  private id = "";
  private event = "";
  private data: string[] = [];

  push(chunk: string): RawSseEvent[] {
    this.buffer += chunk;
    const out: RawSseEvent[] = [];
    let newline: number;
    while ((newline = this.buffer.search(/\r\n|\r|\n/)) !== -1) {
      // A CR at the very end may be the first half of a CRLF split across chunks: wait for the next.
      if (newline === this.buffer.length - 1 && this.buffer.endsWith("\r")) break;
      const line = this.buffer.slice(0, newline);
      const width = this.buffer.startsWith("\r\n", newline) ? 2 : 1;
      this.buffer = this.buffer.slice(newline + width);
      if (line === "") {
        if (this.data.length > 0) out.push({ id: this.id, event: this.event || "message", data: this.data.join("\n") });
        this.data = [];
        this.event = "";
        continue;
      }
      if (line.startsWith(":")) continue;
      const colon = line.indexOf(":");
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? "" : line.slice(colon + 1);
      if (value.startsWith(" ")) value = value.slice(1);
      if (field === "data") this.data.push(value);
      else if (field === "event") this.event = value;
      else if (field === "id" && !value.includes("\0")) this.id = value;
      else if (field === "retry" && /^\d+$/.test(value)) this.retryMs = Number(value);
    }
    return out;
  }
}

export interface RunEventReaderOptions {
  /** Start after this cursor (`<epoch>.<seq>`). */
  after?: string;
  /** Wait before a reconnect when the server sent no `retry:`. */
  retryMs?: number;
}

export class RunEventReader {
  onEvent: (event: RunEvent) => void = () => {};
  onStatus: (status: StreamStatus) => void = () => {};
  /** The server answered `event: reset`: the epoch changed and the consumer must drop what it holds. */
  onReset: () => void = () => {};
  /**
   * Any bytes arrived, a keep-alive comment or the opening `retry:` included. A stream that opens and
   * then says nothing at all is being held by something in front of the service (a buffering proxy):
   * this is what lets a reader of it tell that from a quiet run.
   */
  onChunk: () => void = () => {};
  status: StreamStatus = "closed";
  error: ApiErrorBody | null = null;
  lastEventId: string | null = null;
  private controller: AbortController | null = null;
  private retryMs: number;

  constructor(
    private readonly client: ApiClient,
    private readonly runId: string,
    private readonly opts: RunEventReaderOptions = {},
  ) {
    this.retryMs = opts.retryMs ?? 1000;
  }

  start(): void {
    if (this.controller) return;
    this.controller = new AbortController();
    void this.loop(this.controller.signal);
  }

  stop(): void {
    this.controller?.abort();
    this.controller = null;
    this.setStatus("closed");
  }

  private setStatus(status: StreamStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.onStatus(status);
  }

  private async loop(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      this.setStatus(this.status === "interrupted" ? "interrupted" : "connecting");
      let refused = false;
      try {
        const resume = this.lastEventId;
        const { data, error, response } = await this.client.GET("/v1/runs/{run_id}/events/stream", {
          params: {
            path: { run_id: this.runId },
            header: resume ? { "Last-Event-ID": resume } : undefined,
            query: !resume && this.opts.after ? { after: this.opts.after } : undefined,
          },
          parseAs: "stream",
          signal,
        });
        if (!response.ok || !data) {
          refused = true;
          this.error = isApiErrorBody(error) ? error : uiError("ui.unknown_error_key");
          break;
        }
        this.error = null;
        this.setStatus("open");
        await this.read(data as ReadableStream<Uint8Array>, signal);
      } catch {
        // A network failure or a dropped stream: reconnect below.
      }
      if (signal.aborted || refused) break;
      this.setStatus("interrupted");
      await new Promise((r) => setTimeout(r, this.retryMs));
    }
    if (!signal.aborted) {
      this.controller = null;
      this.setStatus("closed");
    }
  }

  private async read(stream: ReadableStream<Uint8Array>, signal: AbortSignal): Promise<void> {
    const parser = new SseParser();
    const decoder = new TextDecoder();
    const reader = stream.getReader();
    const abort = () => void reader.cancel().catch(() => undefined);
    signal.addEventListener("abort", abort);
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        if (!signal.aborted) this.onChunk();
        for (const raw of parser.push(decoder.decode(value, { stream: true }))) {
          if (signal.aborted) return;
          if (raw.event === "reset") {
            this.lastEventId = null;
            this.onReset();
            continue;
          }
          let data: unknown = raw.data;
          try {
            data = JSON.parse(raw.data);
          } catch {
            // Not JSON: hand the text over as it is.
          }
          if (raw.id) this.lastEventId = raw.id;
          this.onEvent({ id: raw.id, type: raw.event, data });
        }
        if (parser.retryMs !== null) this.retryMs = parser.retryMs;
      }
    } finally {
      signal.removeEventListener("abort", abort);
    }
  }
}
