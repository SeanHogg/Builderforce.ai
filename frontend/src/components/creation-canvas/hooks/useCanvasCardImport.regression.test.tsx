import { type ReactNode, useLayoutEffect, useState } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { judgeModelFile } from '@builderforce/knowledge-graph-view';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';

/*
 * regression: a workbook card deleted while its file was read was not filled in, but the workbook's other sheets were still
 * added to the board, with no card they belong to.
 */

const read = vi.hoisted(() => vi.fn());
vi.mock('@/domains/canvas/application/ImportCanvasFile', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/domains/canvas/application/ImportCanvasFile')>()), importCanvasFile: read,
}));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { importPhase, setImportPhase } from '../importActivity';
import { useCanvasCardImport } from './useCanvasCardImport';

const sheet = (title: string) => ({ kind: 'dataset', data: { title } });
const stub: CanvasObject = { id: 'book', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'file', title: 'book.xlsx', importPending: true } };
const label = (key: string) => key;

let shown: CanvasObject[] = [];
function Board({ initial, children }: { initial: CanvasObject[]; children: ReactNode }) {
  const [nodes, setNodes] = useState(initial);
  useLayoutEffect(() => { shown = nodes; }, [nodes]);
  return <CanvasTestValues board={{ nodes, setNodes } as never} boardState={{ importLabel: label, t: label } as never}>{children}</CanvasTestValues>;
}

const importInto = async (initial: CanvasObject[], run = new AbortController(), whileReading = () => undefined as void) => {
  read.mockImplementation(async () => { whileReading(); return { objects: [sheet('One'), sheet('Two')], notice: 'read', suggestedPrompt: '' }; });
  const { result } = renderHook(() => useCanvasCardImport({ attachmentBytesStrategy: vi.fn(), mediaSink: vi.fn(), onImported: async () => undefined }), {
    wrapper: ({ children }) => <Board initial={initial}>{children}</Board>,
  });
  await act(async () => { await result.current(new File(['x'], 'book.xlsx'), stub, run.signal); });
};

afterEach(() => { cleanup(); setImportPhase('book', undefined); });

describe('importing a workbook into its card', () => {
  it('fills the card and adds the other sheets', async () => {
    await importInto([stub]);
    expect(shown.map((node) => node.data.title)).toEqual(['One', 'Two']);
    expect(shown[0]!.id).toBe('book');
    expect(importPhase('book')).toBe('ended');
  });

  it('regression: adds no sheets when the card is no longer on the board', async () => {
    const others = [{ ...stub, id: 'other', data: { kind: 'sticky' as const, title: 'Note' } }];
    await importInto(others);
    expect(shown).toBe(others);
  });

  it('adds no sheets to a card another run has already filled', async () => {
    const filled = [{ ...stub, data: { kind: 'dataset' as const, title: 'One', importPending: false } }];
    await importInto(filled);
    expect(shown).toBe(filled);
  });

  it('regression: has a 3D file judged as the World does, until the run is given up', async () => {
    const run = new AbortController();
    await importInto([stub], run);
    expect(read.mock.lastCall![3]).toMatchObject({ signal: run.signal, models: { judge: judgeModelFile, problem: expect.any(Function) } });
  });

  it('leaves the board and the phase alone once the run was given up', async () => {
    const board = [stub];
    const run = new AbortController();
    await importInto(board, run, () => { run.abort(); setImportPhase('book', undefined); });
    expect(shown).toBe(board);
    expect(importPhase('book')).toBeUndefined();
  });
});
