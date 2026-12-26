/**
 * What a row may tell the account it goes up to. A host may SCREEN a type's payloads on their way out
 * ({@link OutgoingPayloads}): what the row says stays on the device, and what the destination may be told is
 * what goes up, fixed by one commit before the push (`materializeRound`, `syncRound.ts`).
 *
 * A screen that cannot decide yet ({@link OutgoingScreen.undecided}) HOLDS the row: the round goes past it, so
 * held rows never starve the queue behind them, and asks again next round. The hold is bounded by the age every
 * other hold has (`HOLD_MAX_AGE_MS`), counted from when holding began for the destination (a read mark, so it
 * survives a restart) and never from before the row was written. Past it the screen answers with what it can show.
 *
 * What went up comes back: the server's change log carries this device's own pushes, so the pull after a push
 * returns the screened payload. The device keeps its own ({@link withOwnPayload}).
 *
 * Two upgrade cases are accepted. An event an older build pushed without recording that its bytes were fixed
 * (`materializedAt`), and never heard back about, is screened now: the server already holds the older bytes under
 * that event id, refuses the resend, and the event becomes one stray dead letter. And a row an older build already
 * fixed for its push keeps those bytes: a resend must carry what the server hashed.
 */

import { destinationKey, type EntityDestination, type JournalEvent, type LocalRecord } from './records.js';
import type { LocalFirstTransaction } from './storeContract.js';
import { HOLD_MAX_AGE_MS } from './holdLimits.js';
import { importPayload } from './journalRules.js';
import { hasLivePendingOfRow } from './pulledChatTicketLink.js';
import { isRecordPayloadMarker } from './recordPayloadMarker.js';

/** What a row goes up to `destination` with, given its own payload (which may be returned as it is). */
export interface OutgoingScreen {
  (payload: unknown, destination: EntityDestination): unknown;
  /** Whether the answer would only stand in for a better one that is still being learned: the row is held. */
  undecided?(payload: unknown, destination: EntityDestination): boolean;
  /** Rows of `destination` began to be held (`held`, once per hold), or are sent undecided because it lasted too long (`gave_up`). */
  onHold?(event: 'held' | 'gave_up', destination: EntityDestination): void;
}

/**
 * The screen of each entity type a host screens. Its answer is taken once per event, before its first push; an event
 * already materialized went up, or tried to, with the bytes it carries.
 */
export type OutgoingPayloads = Partial<Record<JournalEvent['entityType'], OutgoingScreen>>;

/** Whether the payload `event` goes up with is still to be screened: it was never fixed for a push. */
export const awaitsScreen = (event: JournalEvent, outgoing: OutgoingPayloads): boolean =>
  outgoing[event.entityType] !== undefined && event.materializedAt === undefined && event.operation !== 'delete';

/** An import is the row as the server should adopt it (`importPayload`); any other write is the row. */
export async function recordPayloadOf(tx: LocalFirstTransaction, event: JournalEvent, record: LocalRecord): Promise<unknown> {
  if (event.operation !== 'import') return record.payload;
  return importPayload(record, await tx.mapping(record.entityType, record.id, record.destination));
}

/**
 * The payload `event` goes up with if it were sent now, before any screen: its own, or — for a record-payload
 * marker — the one read from its record (undefined when the row is gone). Read-only.
 */
export async function sendablePayload(tx: LocalFirstTransaction, event: JournalEvent): Promise<unknown> {
  if (!isRecordPayloadMarker(event)) return event.payload;
  const record = await tx.get(event.entityType, event.clientEntityId);
  return record && !record.deletedAt ? recordPayloadOf(tx, event, record) : undefined;
}

/** The read mark that says since when rows of a destination are held. */
export const screenHoldMark = (destination: EntityDestination): string => `outgoingHold:${destinationKey(destination)}`;

/** The rows of ONE destination their screen cannot decide yet, as one transaction sees them. */
export class ScreenHolds {
  /** The types held so far, and the ones sent undecided because the hold lasted too long. */
  readonly held = new Set<JournalEvent['entityType']>();
  readonly gaveUp = new Set<JournalEvent['entityType']>();

  private constructor(
    private readonly tx: LocalFirstTransaction,
    private readonly destination: EntityDestination,
    private readonly outgoing: OutgoingPayloads,
    private readonly at: number,
    /** When holding began (ISO); undefined while nothing is held. */
    readonly since: string | undefined,
  ) {}

  static async load(tx: LocalFirstTransaction, destination: EntityDestination, outgoing: OutgoingPayloads, at: number): Promise<ScreenHolds> {
    const holds = Object.values(outgoing).some((screen) => screen?.undecided);
    return new ScreenHolds(tx, destination, outgoing, at, holds ? await tx.readMark(screenHoldMark(destination)) : undefined);
  }

  /** Whether `event` waits for its screen, read by the pick. A row that is gone does not: the round settles it. */
  async holds(event: JournalEvent): Promise<boolean> {
    if (!this.outgoing[event.entityType]?.undecided || !awaitsScreen(event, this.outgoing)) return false;
    const payload = await sendablePayload(this.tx, event);
    return payload !== undefined && this.holdsPayload(event, payload);
  }

  /** The same, for a payload already read: SYNCHRONOUS, so nothing changes between this and the screen's answer. */
  holdsPayload(event: JournalEvent, payload: unknown): boolean {
    if (!this.outgoing[event.entityType]?.undecided?.(payload, this.destination)) return false;
    if (this.tooLong(event)) {
      this.gaveUp.add(event.entityType);
      return false;
    }
    this.held.add(event.entityType);
    return true;
  }

  /** What the read mark becomes after a pick: set when holding begins, cleared once the `whole` queue holds nothing. Undefined: as it is. */
  nextMark(whole: boolean): { readonly since: string | undefined } | undefined {
    if (this.held.size > 0) return this.since === undefined ? { since: new Date(this.at).toISOString() } : undefined;
    // Rows sent undecided are not all in this batch: the rest must not start a hold of their own.
    return this.since !== undefined && whole && this.gaveUp.size === 0 ? { since: undefined } : undefined;
  }

  private tooLong(event: JournalEvent): boolean {
    if (this.since === undefined) return false;
    const written = Date.parse(event.occurredAt);
    return this.at - Math.max(Date.parse(this.since), Number.isFinite(written) ? written : 0) >= HOLD_MAX_AGE_MS;
  }
}

/** Tell each of `types`' screens what became of its rows. */
export function reportHolds(outgoing: OutgoingPayloads, types: Iterable<JournalEvent['entityType']>, event: 'held' | 'gave_up', destination: EntityDestination): void {
  for (const type of types) outgoing[type]?.onHold?.(event, destination);
}

/**
 * A pulled record as this device merges it: one it pushed itself, of a type it screens, comes back with the
 * screened payload, so the row's own is kept and the rest (version, server keys) is the server's. A row another
 * device wrote names that device, and is taken as it is. So is one this device has unsent writes on, because the
 * merge makes that a conflict and stores nothing.
 */
export async function withOwnPayload<R extends LocalRecord>(
  tx: LocalFirstTransaction,
  remote: R,
  destination: EntityDestination,
  device: { readonly deviceId: string; readonly outgoing?: OutgoingPayloads },
): Promise<R> {
  if (!device.outgoing?.[remote.entityType] || remote.provenance?.deviceId !== device.deviceId) return remote;
  const local = await tx.get(remote.entityType, remote.id);
  if (!local || local.deletedAt || await hasLivePendingOfRow(tx, remote.id, destination)) return remote;
  return { ...remote, payload: local.payload };
}
