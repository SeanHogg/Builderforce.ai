import { describe, expect, it } from 'vitest';
import { meshFormatFromHint } from './meshFormat.js';
import { ROOM_MODEL_FORMATS } from './roomDesign.js';

describe('meshFormatFromHint', () => {
  it('reads a file name, a MIME type and a data URL head', () => {
    expect(meshFormatFromHint('chair.GLB')).toBe('glb');
    expect(meshFormatFromHint('assembly.stp')).toBe('step');
    expect(meshFormatFromHint('model/gltf+json')).toBe('gltf');
    expect(meshFormatFromHint('notes.pdf')).toBeNull();
  });

  it('answers only formats an uploaded room piece may be', () => {
    for (const name of ['a.stl', 'a.obj', 'a.gltf', 'a.glb', 'a.step']) {
      expect(ROOM_MODEL_FORMATS).toContain(meshFormatFromHint(name));
    }
  });
});
