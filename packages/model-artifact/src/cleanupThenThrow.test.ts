import { describe, expect, it, vi } from 'vitest';
import { cancelBodyThenThrow, cleanUpThenThrow } from './cleanupThenThrow';

const bodyOf = (cancel: (reason?: unknown) => Promise<void>) => ({ body: { cancel: vi.fn(cancel) } });

describe('cleanUpThenThrow', () => {
  it('runs the cleanup, then throws the original failure', async () => {
    const failure = new Error('real');
    const cleanup = vi.fn(async () => undefined);
    await expect(cleanUpThenThrow(failure, cleanup)).rejects.toBe(failure);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('regression: a cleanup that fails is reported, and never replaces the original failure', async () => {
    const failure = new Error('real');
    const cleanupFailure = new Error('cleanup');
    const report = vi.fn();
    await expect(cleanUpThenThrow(failure, async () => { throw cleanupFailure; }, report)).rejects.toBe(failure);
    expect(report).toHaveBeenCalledWith(cleanupFailure);
  });

  it('a cleanup that throws synchronously is reported too', async () => {
    const failure = new Error('real');
    const report = vi.fn();
    await expect(cleanUpThenThrow(failure, () => { throw new Error('sync'); }, report)).rejects.toBe(failure);
    expect(report).toHaveBeenCalledTimes(1);
  });

  it('the default report writes a warning, never throws', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const failure = new Error('real');
      await expect(cleanUpThenThrow(failure, async () => { throw new Error('x'); })).rejects.toBe(failure);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('cancelBodyThenThrow', () => {
  it('cancels the body with the refusal as its reason, then throws the refusal', async () => {
    const refusal = new Error('artifact_digest_missing');
    const res = bodyOf(async () => undefined);
    await expect(cancelBodyThenThrow(res, refusal)).rejects.toBe(refusal);
    expect(res.body.cancel).toHaveBeenCalledWith(refusal);
  });

  it('a cancel that fails is reported, and the refusal is still the error thrown', async () => {
    const refusal = new Error('refused');
    const cancelFailure = new Error('cancel failed');
    const report = vi.fn();
    await expect(cancelBodyThenThrow(bodyOf(async () => { throw cancelFailure; }), refusal, report)).rejects.toBe(refusal);
    expect(report).toHaveBeenCalledWith(cancelFailure);
  });

  it('a response with no body just throws', async () => {
    const refusal = new Error('no body');
    await expect(cancelBodyThenThrow({ body: null }, refusal)).rejects.toBe(refusal);
  });
});
