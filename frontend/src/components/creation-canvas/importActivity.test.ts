import { afterEach, describe, expect, it } from 'vitest';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { clearPhaseWhenGivenUp, IMPORT_LOOKUP_MS, IMPORT_STALE_MS, importPatienceMs, importPhase, importSaveKey, pendingImportsKey, setImportPhase } from './importActivity';

const NOW = Date.parse('2026-12-31T12:00:00.000Z');
const startedAgo = (ms: number) => new Date(NOW - ms).toISOString();
const card = (id: string, importPending?: boolean, title = 'Card'): CanvasObject => ({
  id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'file', title, ...(importPending === undefined ? {} : { importPending }) },
});

afterEach(() => { for (const id of ['a', 'b']) setImportPhase(id, undefined); });

describe('importPatienceMs', () => {
  it('waits out what is left of the stale limit', () => {
    expect(importPatienceMs(startedAgo(60_000), NOW)).toBe(IMPORT_STALE_MS - 60_000);
  });

  it('gives a stale card, or one with no start time, only the time a resume needs', () => {
    expect(importPatienceMs(startedAgo(IMPORT_STALE_MS * 2), NOW)).toBe(IMPORT_LOOKUP_MS);
    expect(importPatienceMs(undefined, NOW)).toBe(IMPORT_LOOKUP_MS);
    expect(importPatienceMs('not a date', NOW)).toBe(IMPORT_LOOKUP_MS);
  });

  it('never waits longer than the limit for a clock that runs ahead', () => {
    expect(importPatienceMs(startedAgo(-86_400_000), NOW)).toBe(IMPORT_STALE_MS);
  });
});

describe('pendingImportsKey', () => {
  it('changes when a pending card is no longer being imported here, not when another tab is found to hold it', () => {
    const nodes = [card('a', true), card('b')];
    const free = pendingImportsKey(nodes);
    setImportPhase('a', 'elsewhere');
    expect(pendingImportsKey(nodes)).toBe(free);
    setImportPhase('a', 'reading');
    expect(pendingImportsKey(nodes)).not.toBe(free);
    const run = new AbortController();
    clearPhaseWhenGivenUp('a', run.signal);
    run.abort();
    expect(pendingImportsKey(nodes)).toBe(free);
    expect(pendingImportsKey([card('a', false)])).toBe('');
  });
});

describe('importSaveKey', () => {
  it('changes when a stub lands and when it is filled in, and for nothing else', () => {
    expect(importSaveKey([card('a', true)])).toBe('');
    setImportPhase('a', 'reading');
    const landed = importSaveKey([card('a', true), card('b')]);
    expect(landed).not.toBe('');
    expect(importSaveKey([card('a', true), card('b', undefined, 'Renamed')])).toBe(landed);
    const filled = importSaveKey([card('a', false), card('b')]);
    expect(filled).not.toBe(landed);
    setImportPhase('a', 'ended');
    expect(importPhase('a')).toBe('ended');
    expect(importSaveKey([card('a', false), card('b')])).toBe(filled);
  });
});
