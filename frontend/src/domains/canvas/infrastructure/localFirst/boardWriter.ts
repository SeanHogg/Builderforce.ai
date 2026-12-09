/**
 * WHO WROTE A VERSION — the tab, not just the device.
 *
 * Every tab of one browser shares a `deviceId`, so a record's device cannot tell "another tab edited
 * this" from "this tab did". The writer id of a tab is minted ONCE PER PAGE LOAD (`pageTabId`, which
 * the Studio runtime puts on its write context), so a runtime re-created inside the same tab keeps
 * the identity of the records it already wrote. A context without an explicit id (tests holding
 * several store handles in one page) falls back to one id per store handle. The id is stamped on
 * every record the tab writes (`provenance.tabId`).
 */

import type { LocalRecord } from '@builderforce/local-first';
import type { RecordAuthor } from './boardAuthors';

const writers = new WeakMap<object, string>();
let fallbackCounter = 0;

function mint(): string {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : undefined;
  fallbackCounter += 1;
  return random ?? `tab-${Date.now().toString(36)}-${fallbackCounter}-${Math.random().toString(36).slice(2)}`;
}

const PAGE_TAB_ID = mint();

/** This page load's writer id: one per tab, whatever store handles the tab opens. */
export function pageTabId(): string {
  return PAGE_TAB_ID;
}

/** The writer id of the tab that holds this store handle (stable for the handle's life). */
export function writerIdOf(store: object): string {
  let id = writers.get(store);
  if (!id) {
    id = mint();
    writers.set(store, id);
  }
  return id;
}

/** `ctx` carrying its tab's writer id (an explicit `tabId` wins; a context with no store carries none). */
export function withWriter<C extends { store?: object; tabId?: string }>(ctx: C): C & { tabId?: string } {
  if (ctx.tabId !== undefined || !ctx.store) return ctx;
  return { ...ctx, tabId: writerIdOf(ctx.store) };
}

/**
 * The provenance of a record read in from the server: the person who wrote it there when the snapshot
 * says (`authors`), else just "the server" - so the card can name who a collaborator's edit came from.
 */
export function serverProvenance(author?: Pick<RecordAuthor, 'actorId'>): NonNullable<LocalRecord['provenance']> {
  return { deviceId: 'server', source: 'imported', evidence: 'server-observed', ...(author?.actorId ? { actorId: author.actorId } : {}) };
}

/** The provenance of a LOCAL write by this device and (when known) this tab. */
export function localProvenance(ctx: { deviceId: string; tabId?: string }): NonNullable<LocalRecord['provenance']> {
  return { deviceId: ctx.deviceId, source: 'local', ...(ctx.tabId !== undefined ? { tabId: ctx.tabId } : {}) };
}

/** Whether this very tab wrote the stored record's current version (its own commit or its own echo). */
export function writtenByTab(record: Pick<LocalRecord, 'provenance'>, tabId: string | undefined): boolean {
  return tabId !== undefined && record.provenance?.source === 'local' && record.provenance.tabId === tabId;
}
