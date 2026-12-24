import { describe, expect, it } from 'vitest';
import { artifactFormat } from '@builderforce/model-artifact';
import { ENGINE_BY_FORMAT } from './catalog';

describe('ENGINE_BY_FORMAT', () => {
  // regression: the map was hand-written here; it now derives from the shared artifact registry and must keep its values.
  it('keeps gguf on bfi and onnx on the ONNX engine', () => {
    expect(ENGINE_BY_FORMAT).toEqual({ gguf: 'bfi', onnx: 'onnx' });
  });

  it('agrees with the artifact registry', () => {
    expect(artifactFormat('gguf').runsOn).toContain('bfi');
    expect(artifactFormat('onnx').runsOn).toContain('onnx-web');
  });
});
