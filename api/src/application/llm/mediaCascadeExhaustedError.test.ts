import { describe, expect, it } from 'vitest';
import { MediaCascadeExhaustedError } from './mediaVendorRegistry';
import { ImageCascadeExhaustedError, type ImageDispatchAttempt } from './imageVendors/registry';
import { EmbeddingCascadeExhaustedError } from './embeddingVendors/registry';

// Both cascade errors now share `MediaCascadeExhaustedError`. These pin the message, name,
// type and fields each carried as its own class before.

const imageAttempts = [
  { vendor: 'alpha', model: 'm1', status: 429, error: 'rate limited' },
  { vendor: 'beta', model: 'm2', status: 500, error: 'boom' },
] as unknown as ImageDispatchAttempt[];
const embeddingAttempts = [
  { vendor: 'voyage', model: 'voyage-3-lite', status: 503, error: 'down' },
] as unknown as ConstructorParameters<typeof EmbeddingCascadeExhaustedError>[0];

describe('ImageCascadeExhaustedError', () => {
  it('regression: message prefix, attempt summary and the skipped-no-key suffix', () => {
    const e = new ImageCascadeExhaustedError(imageAttempts, ['gamma', 'delta']);
    expect(e.message).toBe('AI image vendor cascade exhausted (2 attempts: alpha/m1=429, beta/m2=500) (skipped no-key: gamma, delta)');
  });

  it('regression: no skipped-no-key suffix when none were skipped', () => {
    expect(new ImageCascadeExhaustedError(imageAttempts, []).message).toBe('AI image vendor cascade exhausted (2 attempts: alpha/m1=429, beta/m2=500)');
    expect(new ImageCascadeExhaustedError([], []).message).toBe('AI image vendor cascade exhausted (0 attempts: )');
  });

  it('regression: name, type and the structured fields', () => {
    const e = new ImageCascadeExhaustedError(imageAttempts, ['gamma']);
    expect(e.name).toBe('ImageCascadeExhaustedError');
    expect(e).toBeInstanceOf(Error);
    expect(e).toBeInstanceOf(MediaCascadeExhaustedError);
    expect(e).toBeInstanceOf(ImageCascadeExhaustedError);
    expect(e).not.toBeInstanceOf(EmbeddingCascadeExhaustedError);
    expect(e.attempts).toBe(imageAttempts);
    expect(e.skippedNoKey).toEqual(['gamma']);
  });
});

describe('EmbeddingCascadeExhaustedError', () => {
  it('regression: message prefix, attempt summary and the skipped-no-key suffix', () => {
    const e = new EmbeddingCascadeExhaustedError(embeddingAttempts, ['openrouter']);
    expect(e.message).toBe('Embeddings vendor cascade exhausted (1 attempts: voyage/voyage-3-lite=503) (skipped no-key: openrouter)');
    expect(new EmbeddingCascadeExhaustedError(embeddingAttempts, []).message).toBe('Embeddings vendor cascade exhausted (1 attempts: voyage/voyage-3-lite=503)');
  });

  it('regression: name, type and the structured fields', () => {
    const e = new EmbeddingCascadeExhaustedError(embeddingAttempts, []);
    expect(e.name).toBe('EmbeddingCascadeExhaustedError');
    expect(e).toBeInstanceOf(Error);
    expect(e).toBeInstanceOf(MediaCascadeExhaustedError);
    expect(e).toBeInstanceOf(EmbeddingCascadeExhaustedError);
    expect(e).not.toBeInstanceOf(ImageCascadeExhaustedError);
    expect(e.attempts).toBe(embeddingAttempts);
    expect(e.skippedNoKey).toEqual([]);
  });
});
