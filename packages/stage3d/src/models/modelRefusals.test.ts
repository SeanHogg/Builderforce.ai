import { describe, expect, it } from 'vitest';
import { openModel } from './__fixtures__/atOnce';
import { dataUri, objFile, pngBytes, refusalOf, stepFile, textFile, triangleDocument, triangleGlb } from './__fixtures__/modelFiles';
import { imageHeader } from './imageSize';
import { MODEL_LIMITS } from './modelLimits';

const refused = (data: ArrayBuffer, fileName?: string) => refusalOf(() => openModel({ data, ...(fileName ? { fileName } : {}) }));

describe('limits, judged before any geometry is built', () => {
  it('refuses a file over 50 MB without looking at it', () => {
    expect(MODEL_LIMITS.bytes).toBe(50 * 1024 * 1024);
    expect(refused(new ArrayBuffer(MODEL_LIMITS.bytes + 1), 'big.stl')).toEqual({
      code: 'too-large', detail: { actual: MODEL_LIMITS.bytes + 1, limit: MODEL_LIMITS.bytes },
    });
  });

  it('refuses a binary STL by the facets it declares', () => {
    const facets = MODEL_LIMITS.triangles + 1;
    const data = new ArrayBuffer(84 + facets * 50);
    new DataView(data).setUint32(80, facets, true);
    expect(refused(data, 'part.stl')).toEqual({ code: 'too-many-triangles', detail: { actual: facets, limit: MODEL_LIMITS.triangles } });
  });

  it('refuses an OBJ by what its faces fan into', () => {
    const face = `f${' 1'.repeat(MODEL_LIMITS.triangles + 3)}`;
    expect(refused(textFile(`v 0 0 0\n${face}\n`), 'part.obj')).toMatchObject({ code: 'too-many-triangles', detail: { actual: MODEL_LIMITS.triangles + 1 } });
  });

  it('refuses a glTF by its accessor counts, drawn once or as instances', () => {
    const position = { componentType: 5126, type: 'VEC3', bufferView: 0 };
    expect(refused(triangleGlb({ accessors: [{ ...position, count: MODEL_LIMITS.triangles * 3 + 3 }] })).code).toBe('too-many-triangles');
    const instanced = triangleGlb({
      nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 1 } } } }],
      accessors: [{ ...position, count: 3 }, { ...position, count: MODEL_LIMITS.triangles + 1 }],
    });
    expect(refused(instanced)).toMatchObject({ code: 'too-many-triangles', detail: { actual: MODEL_LIMITS.triangles + 1 } });
  });

  it('refuses more nodes than allowed, and counts each further primitive as one', () => {
    const many = Array.from({ length: MODEL_LIMITS.nodes + 1 }, () => ({}));
    expect(refused(triangleGlb({ nodes: many })).code).toBe('too-many-nodes');
    const primitives = Array.from({ length: MODEL_LIMITS.nodes + 1 }, () => ({ attributes: { POSITION: 0 } }));
    expect(refused(triangleGlb({ meshes: [{ primitives }] }))).toMatchObject({ code: 'too-many-nodes', detail: { actual: MODEL_LIMITS.nodes + 1 } });
  });

  it('refuses a texture over 4096 pixels from its header, and one it cannot size', () => {
    const withImage = (bytes: Uint8Array) => triangleGlb({ images: [{ uri: dataUri(bytes, 'image/png') }] });
    expect(refused(withImage(pngBytes(64, 4_097)))).toEqual({ code: 'texture-too-large', detail: { actual: 4_097, limit: 4_096 } });
    expect(refused(withImage(new Uint8Array([1, 2, 3]))).code).toBe('unreadable-texture');
    expect(openModel({ data: withImage(pngBytes(4_096, 4_096)) }).facts.textures).toBe(1);
  });
});

describe('what a file may not ask for', () => {
  it.each([
    ['a buffer', { buffers: [{ uri: 'tower.bin', byteLength: 36 }] }],
    ['a picture', { images: [{ uri: 'https://example.com/brick.png' }] }],
    ['an address inside an extension', { extensions: { VENDOR_thing: { deep: [{ uri: '//example.com/x' }] } } }],
  ])('refuses %s that lives outside the file', (_what, extra) => {
    expect(refused(triangleGlb(extra)).code).toBe('external-reference');
  });

  it('accepts a link in the author\'s own notes, which nothing follows', () => {
    expect(openModel({ data: triangleGlb({ extras: { source: { uri: 'https://example.com' } } }) }).facts.triangles).toBe(1);
  });

  it('refuses compression it has no decoder for, and an extension the file requires that it does not know', () => {
    const draco = 'KHR_draco_mesh_compression';
    expect(refused(triangleGlb({ extensionsUsed: [draco] }))).toEqual({ code: 'unsupported-extension', detail: { subject: draco } });
    expect(refused(triangleGlb({ extensionsRequired: ['VENDOR_shapes'] })).detail.subject).toBe('VENDOR_shapes');
    expect(openModel({ data: triangleGlb({ extensionsUsed: ['VENDOR_shapes'] }) }).facts.triangles).toBe(1);
  });

  it.each([
    ['a cycle', { nodes: [{ mesh: 0, children: [1] }, { children: [0] }] }],
    ['a node with two parents', { nodes: [{ children: [1, 2] }, { children: [2] }, { mesh: 0 }] }],
    ['a child that does not exist', { nodes: [{ mesh: 0, children: [9] }] }],
  ])('refuses %s as malformed rather than walking it', (_what, extra) => {
    expect(refused(triangleGlb(extra)).code).toBe('malformed');
  });

  it('refuses a broken container, an empty model and a file it does not know', () => {
    expect(refused(textFile('{ not json'), 'a.gltf').code).toBe('malformed');
    expect(refused(triangleGlb({ meshes: [{ primitives: [{ attributes: { POSITION: 0 }, mode: 0 }] }] })).code).toBe('no-geometry');
    expect(refused(stepFile('', []), 'part.step').code).toBe('no-geometry');
    expect(refused(textFile('hello')).code).toBe('unsupported-format');
  });

  it('believes the bytes of a GLB over its name', () => {
    expect(openModel({ data: triangleGlb(), fileName: 'tower.stl' }).format).toBe('glb');
  });
});

it('warns of what is left out of a model it opens', () => {
  const data = textFile(JSON.stringify(triangleDocument({
    buffers: [{ byteLength: 36, uri: dataUri(new Uint8Array(36), 'application/octet-stream') }],
    animations: [{ channels: [] }], extensionsUsed: ['KHR_lights_punctual'],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }, { attributes: { POSITION: 0 }, mode: 1 }] }],
  })));
  expect(openModel({ data, fileName: 'a.gltf' }).facts.warnings).toEqual(['animation-ignored', 'lights-ignored', 'primitive-skipped']);
  expect(openModel({ data: objFile() }).facts.warnings).toEqual(['axis-assumed', 'no-units']);
});

describe('imageHeader', () => {
  it('reads the size of a PNG, a JPEG and a WebP', () => {
    expect(imageHeader(pngBytes(300, 200))).toEqual({ width: 300, height: 200, mimeType: 'image/png' });
    // An APP0 segment comes before the frame that carries the size.
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0, 200, 1, 44, 3, 0, 0]);
    expect(imageHeader(jpeg)).toEqual({ width: 300, height: 200, mimeType: 'image/jpeg' });
    const webp = new Uint8Array(30);
    webp.set(new TextEncoder().encode('RIFF'));
    webp.set(new TextEncoder().encode('WEBPVP8X'), 8);
    webp.set([43, 1, 0, 199, 0, 0], 24);
    expect(imageHeader(webp)).toEqual({ width: 300, height: 200, mimeType: 'image/webp' });
  });

  it('answers nothing for a broken header or another type', () => {
    expect(imageHeader(pngBytes(0, 10))).toBeNull();
    expect(imageHeader(new TextEncoder().encode('GIF89a and more bytes than a header needs'))).toBeNull();
  });
});
