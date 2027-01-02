import { describe, expect, it } from 'vitest';
import type { CanvasObjectData } from '@/domains/canvas/domain/canvasObject';
import { boardModelFile } from './boardModelFile';

const model = (data: object) => ({ kind: 'model3d', title: 'Part', outputFormat: 'STL', ...data }) as CanvasObjectData;

describe('the file a 3D model on the board is', () => {
  it.each(['media:1', 'blob:page/1', '/api/brain/uploads/t1/part.stl'])('is the one kept here or among the account\'s uploads: %s', (outputUrl) => {
    expect(boardModelFile(model({ outputUrl }))).toEqual({ url: outputUrl, format: 'stl' });
  });

  it.each<[string, object]>([
    ['a model built from parts', { outputUrl: 'media:1', modelState: { entities: [] } }],
    ['another kind of object', { outputUrl: 'media:1', kind: 'file' }],
    ['a model without a file', {}],
    ['a file of no 3D format', { outputUrl: 'media:1', outputFormat: 'PNG' }],
    ['an address that is not the account\'s own', { outputUrl: 'https://files.example/part.stl' }],
  ])('is nothing for %s', (_case, data) => {
    expect(boardModelFile(model(data))).toBeUndefined();
  });

  it.each<[string, object, string]>([
    ['its label', { outputFormat: 'GLB', outputFileName: 'part.obj', outputMimeType: 'model/stl' }, 'glb'],
    ['then its file name', { outputFormat: '', outputFileName: 'part.obj', outputMimeType: 'model/stl' }, 'obj'],
    ['then its type', { outputFormat: '', outputMimeType: 'model/stl' }, 'stl'],
  ])('is read in the format of %s', (_case, data, format) => {
    expect(boardModelFile(model({ outputUrl: 'media:1', ...data }))?.format).toBe(format);
  });
});
