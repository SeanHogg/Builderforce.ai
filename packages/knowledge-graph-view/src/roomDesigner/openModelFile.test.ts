// @vitest-environment jsdom
/** A 3D file that is judged without being shown: what is asked of it, and that nothing of it stays. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { ImportedModel } from '@builderforce/stage3d/models';
import { stlFile } from './railFixture';
import { judgeModelFile } from './openModelFile';

const engine = vi.hoisted(() => ({ importModel: vi.fn() }));
vi.mock('@builderforce/stage3d/models', async (importOriginal) => ({
    ...await importOriginal<typeof import('@builderforce/stage3d/models')>(), importModel: engine.importModel,
}));

const model = (report: object) => ({ report: { partsAsOne: 1, overAsPiece: null, triangles: 3, ...report }, dispose: vi.fn() }) as unknown as ImportedModel;

beforeEach(() => { engine.importModel.mockReset(); });

it('answers with the report and frees the model', async () => {
    const opened = model({});
    engine.importModel.mockResolvedValue(opened);
    const { signal } = new AbortController();
    expect(await judgeModelFile(stlFile(), signal)).toBe(opened.report);
    expect(engine.importModel).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'part.stl' }), { signal });
    expect(opened.dispose).toHaveBeenCalledTimes(1);
});

it('regression: refuses a file with more parts than one model may have, and frees it too', async () => {
    const opened = model({ partsAsOne: 5_001 });
    engine.importModel.mockResolvedValue(opened);
    await expect(judgeModelFile(stlFile())).rejects.toMatchObject({ code: 'too-many-nodes', detail: { actual: 5_001, limit: 5_000 } });
    expect(opened.dispose).toHaveBeenCalledTimes(1);
});

it('never reads a file over the size limit into memory', async () => {
    const file = stlFile();
    Object.defineProperty(file, 'size', { value: 51 * 1024 * 1024 });
    const loaded = vi.spyOn(file, 'arrayBuffer');
    await expect(judgeModelFile(file)).rejects.toMatchObject({ code: 'too-large' });
    expect(loaded).not.toHaveBeenCalled();
    expect(engine.importModel).not.toHaveBeenCalled();
});
