import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IMPORT_LOOKUP_MS, IMPORT_STALE_MS, setImportPhase } from '../importActivity';
import type { CreationNodeData } from '../types';
import { FileBody } from './FileBody';

/* regression: a card whose import was interrupted, and that this device cannot finish, said "Reading the file…" for ever. */

const READING = 'creationCanvas.node.importReading';
const STALLED = 'creationCanvas.node.importStalled';
const show = (importStartedAt?: string) => render(
  <FileBody id="card" data={{ kind: 'file', title: 'report.docx', fileName: 'report.docx', importPending: true, ...(importStartedAt ? { importStartedAt } : {}) } as CreationNodeData} />,
);
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  cleanup();
  setImportPhase('card', undefined);
  vi.useRealTimers();
});

describe('a file card nobody finishes reading', () => {
  it('regression: says so once the import is clearly stale, and names the file', () => {
    show(new Date().toISOString());
    wait(IMPORT_STALE_MS - 1_000);
    expect(screen.getByText(READING)).toBeTruthy();
    wait(1_000);
    expect(screen.queryByText(READING)).toBeNull();
    expect(screen.getByRole('status').textContent).toBe(`${STALLED}report.docx`);
  });

  it('regression: a card saved before start times were kept is stale once nothing has resumed it', () => {
    show();
    expect(screen.getByText(READING)).toBeTruthy();
    wait(IMPORT_LOOKUP_MS);
    expect(screen.getByText(STALLED)).toBeTruthy();
  });

  it('regression: an old card being read again, here or in another tab, still says it is being read', () => {
    show();
    for (const phase of ['reading', 'elsewhere'] as const) {
      act(() => { setImportPhase('card', phase); });
      wait(IMPORT_STALE_MS * 2);
      expect(screen.getByText(READING)).toBeTruthy();
    }
  });

  it('a stub an undo brought back is not being read: it says so at once', () => {
    setImportPhase('card', 'ended');
    show(new Date().toISOString());
    expect(screen.getByText(STALLED)).toBeTruthy();
  });
});
