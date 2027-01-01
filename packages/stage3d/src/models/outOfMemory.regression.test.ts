/** A sound model that needs more memory than there is must not be called damaged: it is too large. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { triangleGlb } from './__fixtures__/modelFiles';
import { importModel } from './importModel';

afterEach(() => { vi.restoreAllMocks(); });

const full = new RangeError('Array buffer allocation failed');

describe('a model there is no memory for', () => {
  it('regression: is refused as too large, with the error kept', async () => {
    await expect(importModel({ data: triangleGlb() }, { admit: () => { throw full; } })).rejects.toMatchObject({ code: 'out-of-memory', cause: full });
  });

  it('regression: also when it is the loader that runs out', async () => {
    vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockRejectedValue(full);
    await expect(importModel({ data: triangleGlb() })).rejects.toMatchObject({ code: 'out-of-memory', cause: full });
  });

  it('is not what any other error is taken for', async () => {
    const other = new RangeError('Invalid count value');
    await expect(importModel({ data: triangleGlb() }, { admit: () => { throw other; } })).rejects.toBe(other);
  });
});
