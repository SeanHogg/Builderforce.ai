/**
 * Chunk delivery — every `REPLAY_LIMITS.flushMs` while visible, keepalive on
 * pagehide, gzip via `CompressionStream` when the browser has it, split on 413 /
 * oversize. The wire (POST, retry with backoff on 5xx, 429 `Retry-After`, gzip)
 * is `../shared/transport`.
 *
 * Queueing is the shared write outbox (`@builderforce/write-outbox`): events
 * and marks enter ONE ordered lane, a chunk leaves at `maxEventsPerChunk`
 * items or `flushMs` after the first, and only one chunk is on the wire at a
 * time — so chunks (and their retries) land in `seq` order. This class owns
 * only what is replay-specific: the chunk shape, seq, and the split policy.
 */

import {
  parseReplayChunk,
  REPLAY_LIMITS,
  type ReplayChunk,
  type ReplayMark,
} from '@builderforce/interaction-contract';
import { createOutbox, type Outbox } from '@builderforce/write-outbox';
import {
  createFetchSink,
  gzipJson,
  KEEPALIVE_MAX_BYTES,
  postWithRetry,
  type BatchSink,
  type Compressor,
} from '../shared/transport';

/** Everything a chunk carries except its seq and its payload. */
export type ChunkHeader = Omit<ReplayChunk, 'seq' | 'marks' | 'events'>;

export interface BatchOptions {
  url: string;
  /** Read at send time, so keep / tags / activeMs are current. */
  header: () => ChunkHeader;
  /** The visit's next seq (persisted across page loads). */
  nextSeq: () => number;
  sink?: BatchSink;
  compress?: Compressor;
}

/** One queued entry: an rrweb event or a mark, in the order they happened. */
type ChunkItem = { event: unknown } | { mark: ReplayMark };

const VISIT_LANE = 'visit';

export class ChunkBatch {
  private readonly url: string;
  private readonly header: () => ChunkHeader;
  private readonly nextSeq: () => number;
  private readonly sink: BatchSink;
  private readonly compress: Compressor;
  private readonly outbox: Outbox<ChunkItem, string>;

  constructor(opts: BatchOptions) {
    this.url = opts.url;
    this.header = opts.header;
    this.nextSeq = opts.nextSeq;
    this.sink = opts.sink ?? createFetchSink({ credentials: 'omit' });
    this.compress = opts.compress ?? gzipJson;
    this.outbox = createOutbox<ChunkItem>({
      maxItems: REPLAY_LIMITS.maxEventsPerChunk,
      maxWaitMs: REPLAY_LIMITS.flushMs,
      send: (_lane, items, ctx) => this.sendItems(items, ctx.final),
    });
  }

  pushEvent(event: unknown): void {
    this.outbox.enqueue(VISIT_LANE, { event });
  }

  addMark(mark: ReplayMark): void {
    this.outbox.enqueue(VISIT_LANE, { mark });
  }

  /** Send what is queued. `final` = the page is going away. */
  flush(final: boolean): Promise<void> {
    return this.outbox.flush(VISIT_LANE, { final });
  }

  private sendItems(items: ChunkItem[], final: boolean): Promise<void> {
    const events: unknown[] = [];
    const marks: ReplayMark[] = [];
    for (const item of items) {
      if ('mark' in item) marks.push(item.mark);
      else events.push(item.event);
    }
    const header = this.header();
    const chunk: ReplayChunk = { ...header, seq: this.nextSeq(), marks };
    // Events only ever exist on a kept session; never send them otherwise.
    if (events.length > 0 && header.keep !== null) chunk.events = events;
    return this.send(chunk, final);
  }

  private async send(chunk: ReplayChunk, final: boolean): Promise<void> {
    const parsed = parseReplayChunk(chunk);
    if (!parsed) return;
    const json = JSON.stringify(parsed);
    const gz = await this.compress(json).catch(() => null);
    const body: string | ArrayBuffer = gz ?? json;
    const bytes = typeof body === 'string' ? new TextEncoder().encode(body).length : body.byteLength;
    if (bytes > REPLAY_LIMITS.maxChunkBytes) {
      await this.split(parsed, final);
      return;
    }
    // Retry / backoff / 429 Retry-After are the shared transport's; only 413 is replay's to answer.
    const res = await postWithRetry(this.sink, this.url, body, {
      keepalive: final && bytes <= KEEPALIVE_MAX_BYTES,
      gzip: gz !== null,
    });
    if (res.status === 413) await this.split(parsed, final);
  }

  /** Halve the events (or, with none, the marks) into two chunks; a single item too large is dropped. */
  private async split(chunk: ReplayChunk, final: boolean): Promise<void> {
    const events = chunk.events ?? [];
    if (events.length >= 2) {
      const mid = Math.ceil(events.length / 2);
      const left: ReplayChunk = { ...chunk, events: events.slice(0, mid), marks: [] };
      const right: ReplayChunk = { ...chunk, seq: this.nextSeq(), events: events.slice(mid) };
      await this.send(left, final);
      await this.send(right, final);
      return;
    }
    if (events.length === 0 && chunk.marks.length >= 2) {
      const mid = Math.ceil(chunk.marks.length / 2);
      await this.send({ ...chunk, marks: chunk.marks.slice(0, mid) }, final);
      await this.send({ ...chunk, seq: this.nextSeq(), marks: chunk.marks.slice(mid) }, final);
    }
  }
}
