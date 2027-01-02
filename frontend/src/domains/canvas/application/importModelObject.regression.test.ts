/** A 3D file dropped, pasted or attached on the canvas: the engine, the limits and the words of the World's import. */
import { describe, expect, it, vi } from 'vitest';
import { judgeModelFile, refusalText, type RoomDesignerLabels } from '@builderforce/knowledge-graph-view';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { importCanvasFile, type ImportTranslator } from './ImportCanvasFile';
import type { ModelFileJudge } from './importModelObject';

const MEGABYTE = 1024 * 1024;
const CATALOGS = { en, zh, es, fr, de };
type Language = keyof typeof CATALOGS;

const refusalsIn = (language: Language) => CATALOGS[language].creationCanvas.surface.room.design.refusal as RoomDesignerLabels['refusal'];
/** What the canvas hands the import, in this language. */
const judgeIn = (language: Language): ModelFileJudge => ({
  judge: judgeModelFile, problem: (error) => refusalText(error, { refusal: refusalsIn(language) }),
});
/** The import's own words, filled as the catalog writes them. */
const wordsIn = (language: Language): ImportTranslator => (key, values) =>
  Object.entries(values ?? {}).reduce((text, [name, value]) => text.replace(`{${name}}`, String(value)), (CATALOGS[language].creationCanvas.import as Record<string, string>)[key] ?? key);

const STL = 'solid part\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 2 0\nvertex 0 0 4\nendloop\nendfacet\nendsolid part\n';
const stl = () => new File([STL], 'part.stl', { type: 'model/stl' });
const sized = (name: string, bytes: number): File => {
  const file = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: bytes });
  return file;
};
const sink = () => vi.fn(async () => ({ url: 'blob:page/1', reference: 'media:1' }));

describe('a 3D file the canvas is given', () => {
  it('regression: becomes a 3D model that holds its own file, and a picture for its card', async () => {
    const mediaSink = sink();
    const { objects, notice } = await importCanvasFile(stl(), wordsIn('en'), undefined, { mediaSink, models: judgeIn('en') });
    expect(objects).toHaveLength(1);
    expect(objects[0]).toMatchObject({
      kind: 'model3d', data: { title: 'part', facetCount: 1, outputUrl: 'blob:page/1', outputFileName: 'part.stl', outputFormat: 'STL', outputMimeType: 'model/stl' },
    });
    expect(objects[0]!.data.thumbnailUrl).toMatch(/^data:image\/svg\+xml/);
    expect(notice).toContain('part.stl');
  });

  it.each(Object.keys(CATALOGS) as Language[])('regression: one that is too large says so, with both sizes, in the notice and on its card: %s', async (language) => {
    const file = sized('tower.glb', 60 * MEGABYTE);
    const loaded = vi.spyOn(file, 'arrayBuffer');
    const mediaSink = sink();
    const { objects, notice } = await importCanvasFile(file, wordsIn(language), undefined, { mediaSink, models: judgeIn(language) });
    const reason = refusalsIn(language)['too-large'].replace('{actual}', '60').replace('{limit}', '50');
    expect(objects[0]).toMatchObject({ kind: 'file', data: { summary: reason } });
    expect(notice).toBe(CATALOGS[language].creationCanvas.import.noticeModelRefused.replace('{name}', 'tower.glb').replace('{reason}', reason));
    // Neither read into memory nor kept as a model.
    expect(loaded).not.toHaveBeenCalled();
    expect(mediaSink).not.toHaveBeenCalled();
  });

  it('regression: has the model limit, not the lower one of documents', async () => {
    const judge = vi.fn(async () => ({ triangles: 12 }));
    const { objects } = await importCanvasFile(sized('tower.glb', 49 * MEGABYTE), wordsIn('en'), undefined, { mediaSink: sink(), models: { judge, problem: () => null } });
    expect(judge).toHaveBeenCalledTimes(1);
    // The type of a file the browser does not know is its own, never another format's.
    expect(objects[0]).toMatchObject({ kind: 'model3d', data: { facetCount: 12, outputFormat: 'GLB', outputMimeType: 'model/gltf-binary' } });
  });

  it('regression: one that is not what its name says, says that', async () => {
    const { objects, notice } = await importCanvasFile(new File(['not a model'], 'broken.glb'), wordsIn('en'), undefined, { mediaSink: sink(), models: judgeIn('en') });
    expect(objects[0]!.kind).toBe('file');
    expect(Object.values(refusalsIn('en'))).toContain(objects[0]!.data.summary);
    expect(notice).toContain(String(objects[0]!.data.summary));
  });

  it('says that it could not be read when there is no better reason', async () => {
    const models: ModelFileJudge = { judge: async () => { throw new Error('the disk is gone'); }, problem: () => null };
    const { objects } = await importCanvasFile(stl(), wordsIn('en'), undefined, { mediaSink: sink(), models });
    expect(objects[0]).toMatchObject({ kind: 'file', data: { summary: en.creationCanvas.import.statusMeshUnreadable } });
  });

  it('regression: an import that is given up ends as that, and blames no file', async () => {
    const stopping = new AbortController();
    const gone = new Error('the board was closed');
    const models: ModelFileJudge = { judge: async () => { stopping.abort(gone); throw gone; }, problem: () => 'refused' };
    const mediaSink = sink();
    await expect(importCanvasFile(stl(), wordsIn('en'), undefined, { mediaSink, models, signal: stopping.signal })).rejects.toBe(gone);
    expect(mediaSink).not.toHaveBeenCalled();
  });
});
