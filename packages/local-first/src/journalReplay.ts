/**
 * Reading a journal back: fold its frames into the state they commit.
 *
 * A journal is a BASE (one `BFJF1` snapshot, or a `BFJF2` delta chain that starts with
 * `reset:true` — what compaction writes) followed by delta frames, one per commit. Opening
 * therefore walks every frame by header and crc, then parses and folds only from the LAST
 * base onward: the megabytes before it are checksummed and never decoded.
 *
 * `scanJournal` and `scanJournalAsync` are one algorithm. It is written once as a
 * generator that yields at the points where a host may want to give the thread back;
 * the sync driver ignores the yields and the async driver `await pause()`s on each.
 */

import { consumeSteps, consumeStepsAsync } from './consumeSteps.js';
import type { LocalFirstDelta } from './localFirstDelta.js';
import { CommittedState } from './storeState.js';
import type { LocalFirstSnapshot } from './storeContract.js';
import { damagedAfterStop, isBaseFrame, walkFrames, type JournalFrameBound } from './journalCodec.js';
import { expandBlocks } from './compactBlocks.js';

export function isLocalFirstSnapshot(value: unknown): value is LocalFirstSnapshot {
  if (!value || typeof value !== 'object') return false;
  const snapshot = value as Partial<LocalFirstSnapshot>;
  return Array.isArray(snapshot.records)
    && Array.isArray(snapshot.events)
    && Array.isArray(snapshot.mappings)
    && Array.isArray(snapshot.receipts)
    && Array.isArray(snapshot.conflicts)
    && !!snapshot.cursors
    && typeof snapshot.cursors === 'object'
    && typeof snapshot.nextSequence === 'number';
}

const isDelta = (value: unknown): value is LocalFirstDelta =>
  !!value && typeof value === 'object' && !Array.isArray(value);

type Parsed =
  | { readonly kind: 'snapshot'; readonly snapshot: LocalFirstSnapshot }
  | { readonly kind: 'delta'; readonly delta: LocalFirstDelta };

/** One decoder for every frame: `decode` without `stream` keeps no state between calls. */
const FRAME_DECODER = new TextDecoder();

function parseFrame(bytes: Uint8Array, bound: JournalFrameBound): Parsed | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(FRAME_DECODER.decode(bytes.subarray(bound.start, bound.end))) as unknown;
  } catch {
    return undefined;
  }
  if (bound.kind === 'snapshot') return isLocalFirstSnapshot(parsed) ? { kind: 'snapshot', snapshot: parsed } : undefined;
  if (!isDelta(parsed)) return undefined;
  try {
    // A base frame's column blocks become plain rows here, so the state never sees one.
    return { kind: 'delta', delta: expandBlocks(parsed) };
  } catch {
    return undefined; // a block whose columns do not line up is a damaged frame, like any other that fails to parse
  }
}

/** A parsed frame applied to a state: a snapshot or a reset starts a new one. */
function applyFrame(state: CommittedState, frame: Parsed): CommittedState {
  if (frame.kind === 'snapshot') return CommittedState.from(frame.snapshot);
  state.applyDelta(frame.delta);
  return state;
}

/**
 * Every COMPLETE frame, oldest first, each materialized as the snapshot it commits. Reading
 * stops at the first frame that is truncated, mis-checksummed, or not a frame — that is the
 * frame a kill cut short, and everything before it is committed. Folding every frame is
 * O(store) each: this is the test/tooling path, hosts open with `scanJournal`.
 */
export function decodeJournalFrames(bytes: Uint8Array): LocalFirstSnapshot[] {
  const frames: LocalFirstSnapshot[] = [];
  let state = new CommittedState();
  for (const bound of walkFrames(bytes)) {
    const parsed = parseFrame(bytes, bound);
    if (!parsed) return frames;
    state = applyFrame(state, parsed);
    frames.push(state.view());
  }
  return frames;
}

/** What an open needs from a journal: the state to open, and where the committed bytes end. */
export interface JournalScan {
  /** The last committed snapshot. Undefined when no frame committed. */
  readonly latest: LocalFirstSnapshot | undefined;
  /** Committed frames. */
  readonly frames: number;
  /** Byte length of the committed prefix. Anything after it is a torn tail. */
  readonly committedBytes: number;
}

/** A scan plus where the last BASE ends, so a host can apply its compaction policy to the TAIL only. */
export interface JournalOpenScan extends JournalScan {
  /** Committed frames after the last base (commits since the journal was last compacted). */
  readonly tailFrames: number;
  /** Bytes of those frames. */
  readonly tailBytes: number;
  /**
   * The base GENERATION of the newest base chain — the `generation` id the first frame of
   * that base carries. A host compares it (not `(ino, birthtimeMs)`, weak on NTFS) to know
   * the file it is reading is still the one it tracked. `undefined` for a pre-migration
   * journal whose base frames carry no id: hosts fall back to stat identity for those.
   */
  readonly generation: string | undefined;
  /**
   * Set when the journal is DAMAGED, not merely torn: a frame failed with committed bytes
   * behind it (`damaged-frame`), or the newest base never reached its closing `endsBase`
   * (`unclosed-base`). A torn tail is not corruption. A host must not truncate a corrupt
   * journal: it keeps a copy and rebuilds from elsewhere.
   */
  readonly corrupt: 'damaged-frame' | 'unclosed-base' | undefined;
  /**
   * The newest base chain reached its closing frame (or there is no base). Separate from
   * `corrupt`: a `damaged-frame` after a closed base leaves `latest` a sound fold up to the damage.
   */
  readonly baseClosed: boolean;
}

interface Folded {
  state: CommittedState | undefined;
  applied: number;
  /** Index of the frame that ends the last base chain. */
  baseEnd: number;
  /** A base chain started and its closing frame was reached (or there is no base chain at all). */
  baseClosed: boolean;
  /** The base generation id the newest base chain opened with (a delta base frame's `generation`). */
  generation: string | undefined;
}

function* foldFrom(bytes: Uint8Array, bounds: readonly JournalFrameBound[], from: number): Generator<void, Folded> {
  let state: CommittedState | undefined;
  let applied = 0;
  let lastBase = -1;
  let closedAt: number | undefined;
  let generation: string | undefined;
  for (let index = from; index < bounds.length; index += 1) {
    const bound = bounds[index]!;
    const parsed = parseFrame(bytes, bound);
    if (!parsed) break;
    const base = isBaseFrame(bytes, bound);
    state = applyFrame(state ?? new CommittedState(), parsed);
    applied += 1;
    const endsBase = parsed.kind === 'snapshot' || (parsed.kind === 'delta' && parsed.delta.endsBase === true);
    if (base) {
      lastBase = index;
      closedAt = endsBase ? index : undefined;
      generation = parsed.kind === 'delta' ? parsed.delta.generation : undefined;
    } else if (endsBase && closedAt === undefined && lastBase >= 0) {
      closedAt = index;
    }
    yield;
  }
  return { state, applied, baseEnd: closedAt ?? lastBase, baseClosed: lastBase < 0 || closedAt !== undefined, generation };
}

export interface JournalStateScan extends Omit<JournalOpenScan, 'latest'> {
  readonly state: CommittedState | undefined;
}

function* scanSteps(bytes: Uint8Array): Generator<void, JournalStateScan> {
  const bounds: JournalFrameBound[] = [];
  for (const bound of walkFrames(bytes)) {
    bounds.push(bound);
    yield;
  }
  const walkedTo = bounds.length === 0 ? 0 : bounds[bounds.length - 1]!.end;
  const damaged = walkedTo < bytes.byteLength && damagedAfterStop(bytes, walkedTo);
  if (bounds.length === 0) {
    return { state: undefined, frames: 0, committedBytes: 0, tailFrames: 0, tailBytes: 0, generation: undefined, corrupt: damaged ? 'damaged-frame' : undefined, baseClosed: !damaged };
  }
  let start = 0;
  for (let index = bounds.length - 1; index >= 0; index -= 1) {
    if (isBaseFrame(bytes, bounds[index]!)) { start = index; break; }
  }
  let from = start;
  let folded = yield* foldFrom(bytes, bounds, from);
  // A crc-valid frame that still fails to parse (never seen in practice): fall back to
  // folding from the very start, so the result is exactly what `decodeJournalFrames` commits.
  if (from > 0 && from + folded.applied < bounds.length) {
    from = 0;
    folded = yield* foldFrom(bytes, bounds, from);
  }
  const committed = from + folded.applied;
  // A crc-valid frame that fails to parse leaves committed < bounds.length: that is damage too, never truncated.
  const corrupt = damaged || committed < bounds.length ? 'damaged-frame' : folded.baseClosed ? undefined : 'unclosed-base';
  const baseClosed = folded.baseClosed;
  if (!folded.state || folded.applied === 0) return { state: undefined, frames: 0, committedBytes: 0, tailFrames: 0, tailBytes: 0, generation: undefined, corrupt, baseClosed: false };
  const committedBytes = bounds[committed - 1]!.end;
  const tailFrames = Math.max(0, committed - 1 - folded.baseEnd);
  const tailBytes = folded.baseEnd >= 0 ? committedBytes - bounds[folded.baseEnd]!.end : committedBytes;
  return { state: folded.state, frames: committed, committedBytes, tailFrames, tailBytes, generation: folded.generation, corrupt, baseClosed };
}

/**
 * Open a journal: the last committed snapshot, how many frames committed, and where the
 * committed bytes end. Only the frames from the last base onward are parsed.
 */
export function scanJournal(bytes: Uint8Array): JournalScan {
  const { state, frames, committedBytes } = consumeSteps(scanSteps(bytes));
  return { latest: state?.view(), frames, committedBytes };
}

/** `scanJournal` for a host's open: gives the thread back (`pause`) between frames. */
export async function scanJournalAsync(bytes: Uint8Array, pause: () => Promise<void>): Promise<JournalOpenScan> {
  const { state, ...scan } = await scanJournalStateAsync(bytes, pause);
  return { ...scan, latest: state?.view() };
}

/** Open a store from the replayed state without indexing the same rows twice. */
export async function scanJournalStateAsync(bytes: Uint8Array, pause: () => Promise<void>): Promise<JournalStateScan> {
  return consumeStepsAsync(scanSteps(bytes), pause);
}

/** What follows a position the reader already holds. */
export interface JournalTail {
  /** Complete delta frames, oldest first. */
  readonly deltas: readonly LocalFirstDelta[];
  /** Bytes the deltas span. */
  readonly consumedBytes: number;
  /** A base frame (a compaction landed on this file): the reader must reload, not apply. */
  readonly needsReload: boolean;
  /** The bytes stop at a DAMAGED frame (see `JournalOpenScan.corrupt`), not a torn tail: reload, never cut. */
  readonly damaged: boolean;
}

/**
 * Parse the bytes AFTER a reader's tracked offset: complete delta frames, stopping at a
 * torn tail (left for the next committer to cut) or at a base frame (`needsReload`).
 */
function* tailSteps(bytes: Uint8Array): Generator<void, JournalTail> {
  const deltas: LocalFirstDelta[] = [];
  let consumedBytes = 0;
  let walkedTo = 0;
  for (const bound of walkFrames(bytes)) {
    if (isBaseFrame(bytes, bound)) return { deltas, consumedBytes, needsReload: true, damaged: false };
    walkedTo = bound.end;
    const parsed = parseFrame(bytes, bound);
    if (!parsed || parsed.kind !== 'delta') return { deltas, consumedBytes, needsReload: false, damaged: true };
    deltas.push(parsed.delta);
    consumedBytes = bound.end;
    yield;
  }
  const damaged = walkedTo < bytes.byteLength && damagedAfterStop(bytes, walkedTo);
  return { deltas, consumedBytes, needsReload: false, damaged };
}

export function readJournalTail(bytes: Uint8Array): JournalTail {
  return consumeSteps(tailSteps(bytes));
}

/** Catch up a live host without decoding its entire foreign tail in one event-loop turn. */
export function readJournalTailAsync(bytes: Uint8Array, pause: () => Promise<void>): Promise<JournalTail> {
  return consumeStepsAsync(tailSteps(bytes), pause);
}
