import { describe, expect, it } from 'vitest';
import { ARTIFACT_HEADER_BYTES } from '@builderforce/model-artifact';
import { headerOf, validateArtifactHeaders, validateArtifactHeadersLazily } from './validateArtifactFiles';
import { ggufBytes } from './modelArtifactFakes.testUtil';

describe('headerOf', () => {
  it('keeps a short file whole', () => {
    const bytes = new Uint8Array(10);
    expect(headerOf(bytes)).toBe(bytes);
  });

  it('cuts a long file to the one header budget', () => {
    expect(headerOf(new Uint8Array(ARTIFACT_HEADER_BYTES + 5)).byteLength).toBe(ARTIFACT_HEADER_BYTES);
  });
});

describe('validateArtifactHeaders', () => {
  it('regression: both doors are judged on the same header budget — bytes past it never reach the validator', () => {
    // A GGUF whose header is valid; whatever follows the budget is irrelevant to the verdict.
    const head = ggufBytes('llama');
    const whole = new Uint8Array(ARTIFACT_HEADER_BYTES + 16);
    whole.set(head);
    const small = validateArtifactHeaders('gguf', [{ path: 'model.gguf', header: whole, size: whole.byteLength }], whole.byteLength);
    const chunked = validateArtifactHeaders('gguf', [{ path: 'model.gguf', header: whole.slice(0, ARTIFACT_HEADER_BYTES), size: whole.byteLength }], whole.byteLength);
    expect(small).toMatchObject({ ok: true, architecture: 'llama' });
    expect(chunked).toMatchObject({ ok: true, architecture: 'llama' });
  });
});

describe('validateArtifactHeadersLazily', () => {
  it('regression: reads each header on request — same verdict as the headers in hand', async () => {
    const whole = new Uint8Array(ARTIFACT_HEADER_BYTES + 16);
    whole.set(ggufBytes('llama'));
    const reads: string[] = [];
    const verdict = await validateArtifactHeadersLazily('gguf', [{ path: 'model.gguf', size: whole.byteLength }], whole.byteLength, async (f) => {
      reads.push(f.path);
      return whole;
    });
    expect(verdict).toMatchObject({ ok: true, architecture: 'llama' });
    const eager = validateArtifactHeaders('gguf', [{ path: 'model.gguf', header: whole, size: whole.byteLength }], whole.byteLength);
    // The lazy result carries metadata only. Compare the verdict without the eager input buffer.
    expect(verdict).toEqual(eager.ok ? { ...eager, files: eager.files.map(({ path, size }) => ({ path, size })) } : eager);
    expect(reads).toEqual(['model.gguf']);
  });

  it('a file with no kept header is refused naming it; the path policy refuses before any read', async () => {
    let reads = 0;
    const read = async () => { reads += 1; return null; };
    expect(await validateArtifactHeadersLazily('gguf', [{ path: 'model.gguf', size: 10 }], 100, read)).toMatchObject({ ok: false, path: 'model.gguf' });
    expect(reads).toBe(1);
    expect(await validateArtifactHeadersLazily('gguf', [{ path: '../x.gguf', size: 10 }], 100, read)).toMatchObject({ ok: false });
    expect(reads).toBe(1);
  });
});
