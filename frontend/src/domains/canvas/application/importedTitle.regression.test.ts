/** What an object made from a file is called: the person's own file name without its extension. */
import { expect, it, vi } from 'vitest';
import { importCanvasFile, type ImportTranslator } from './ImportCanvasFile';

const t: ImportTranslator = (key) => key;
const DXF = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LWPOLYLINE', '8', '0', '90', '4', '70', '1', '10', '0', '20', '0', '10', '100', '20', '0', '10', '100', '20', '60', '10', '0', '20', '60', '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
const RESUME = JSON.stringify({ basics: { label: 'Engineer', summary: 'Builds towers.' }, work: [{ name: 'Alliance', position: 'Engineer' }], education: [] });

const titleOf = async (name: string, body: string) => {
  const { objects } = await importCanvasFile(new File([body], name), t, undefined, {
    mediaSink: vi.fn(async () => ({ url: 'blob:page/1', reference: 'media:1' })),
    models: { judge: async () => ({ triangles: 12 }), problem: () => null },
  });
  return [objects[0]!.kind, objects[0]!.data.title];
};

it.each([
  ['a 3D model', 'model3d', 'glb', 'x'],
  ['a CAD drawing', 'cad', 'dxf', DXF],
  ['a résumé that names nobody', 'resume', 'json', RESUME],
])('regression: %s is called what the person called the file', async (_what, kind, extension, body) => {
  expect(await titleOf(`Big Tower.${extension}`, body)).toEqual([kind, 'Big Tower']);
  expect(await titleOf(`a.b.${extension}`, body)).toEqual([kind, 'a.b']);
});
