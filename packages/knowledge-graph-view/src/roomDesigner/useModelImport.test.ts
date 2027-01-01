// @vitest-environment jsdom
/** Choosing another 3D file while one is being read, or leaving the page: the engine is stopped, and only the last file counts. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImportedModel } from '@builderforce/stage3d/models';
import { stlFile } from './railFixture';
import { useModelImport } from './useModelImport';

/** One read by the engine, for the test to finish as it likes. */
interface Read { fileName: string; signal: AbortSignal; finish(model: ImportedModel): void; fail(error: unknown): void }
const reads = vi.hoisted(() => [] as Read[]);

vi.mock('@builderforce/stage3d/models', async (importOriginal) => ({
    ...await importOriginal<typeof import('@builderforce/stage3d/models')>(),
    importModel: ({ fileName }: { fileName: string }, { signal }: { signal: AbortSignal }) => new Promise<ImportedModel>((finish, fail) => {
        reads.push({ fileName, signal, finish, fail });
    }),
}));

beforeEach(() => { reads.length = 0; });

const model = () => ({ dispose: vi.fn() }) as unknown as ImportedModel;

/** The page with its first file being read by the engine. */
async function reading() {
    const page = renderHook(() => useModelImport());
    act(() => page.result.current.open(stlFile('first.stl')));
    await waitFor(() => expect(reads).toHaveLength(1));
    return page;
}

describe('a second file chosen while the first is still read', () => {
    it.each<[string, (first: Read, late: ImportedModel) => void]>([
        ['stops', ({ fail, signal }) => fail(signal.reason)],
        ['fails', ({ fail }) => fail(new Error('broken file'))],
        ['finishes all the same', ({ finish }, late) => finish(late)],
    ])('regression: stops the first, which changes nothing when it %s', async (_how, end) => {
        const { result } = await reading();
        const first = reads[0]!;
        expect(first.signal.aborted).toBe(false);
        act(() => result.current.open(stlFile('second.stl')));
        expect(first.signal.aborted).toBe(true);

        const late = model();
        await act(async () => { end(first, late); });
        expect(result.current.state).toEqual({ step: 'reading', name: 'second.stl' });

        await waitFor(() => expect(reads).toHaveLength(2));
        const second = reads[1]!;
        expect([second.fileName, second.signal.aborted]).toEqual(['second.stl', false]);
        const shown = model();
        await act(async () => { second.finish(shown); });
        expect(result.current.state).toMatchObject({ step: 'read', file: { name: 'second.stl' } });
        expect(shown.dispose).not.toHaveBeenCalled();
    });

    it('frees a model that was finished too late to be shown', async () => {
        const { result } = await reading();
        act(() => result.current.open(stlFile('second.stl')));
        const late = model();
        await act(async () => { reads[0]!.finish(late); });
        expect(late.dispose).toHaveBeenCalledTimes(1);
    });

    it('never reaches the engine with a first file that was still being loaded from disk', async () => {
        const { result } = renderHook(() => useModelImport());
        let loaded!: (data: ArrayBuffer) => void;
        const slow = stlFile('first.stl');
        const load = vi.spyOn(slow, 'arrayBuffer').mockReturnValue(new Promise((resolve) => { loaded = resolve; }));
        act(() => result.current.open(slow));
        await waitFor(() => expect(load).toHaveBeenCalled());
        act(() => result.current.open(stlFile('second.stl')));
        await act(async () => { loaded(new ArrayBuffer(8)); });
        await waitFor(() => expect(reads.map(({ fileName }) => fileName)).toEqual(['second.stl']));
        expect(result.current.state).toEqual({ step: 'reading', name: 'second.stl' });
    });
});

it('regression: closing the page stops the file being read', async () => {
    const { unmount } = await reading();
    unmount();
    expect(reads[0]!.signal.aborted).toBe(true);
});

it('a file that cannot be read, with no other chosen, is still refused', async () => {
    const { result } = await reading();
    const error = new Error('broken file');
    await act(async () => { reads[0]!.fail(error); });
    expect(result.current.state).toEqual({ step: 'refused', name: 'first.stl', error });
});
