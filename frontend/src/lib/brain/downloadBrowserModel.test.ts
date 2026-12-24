import { afterEach, describe, expect, it, vi } from 'vitest';

// The module under test defaults to the page's deferred store; the tests inject their own.
vi.mock('./localModelStore', () => ({ browserLocalModelStore: { download: vi.fn() } }));

vi.mock('@/lib/reportError', () => ({ recordedFailure: vi.fn() }));

import { recordedFailure } from '@/lib/reportError';
import { downloadBrowserModel } from './downloadBrowserModel';

afterEach(() => vi.restoreAllMocks());

describe('downloadBrowserModel', () => {
  it('regression: downloads exactly the named ref through the browser model store', async () => {
    const download = vi.fn(async () => undefined);
    await downloadBrowserModel('hf:acme/base', { download });
    expect(download).toHaveBeenCalledWith('hf:acme/base');
  });
  it('regression: a ref the store rejects is reported with the ref, never swallowed', async () => {
    const report = vi.fn();
    vi.mocked(recordedFailure).mockReturnValue(report);
    await downloadBrowserModel('nope', { download: async () => { throw new Error('unknown_model: nope'); } });
    expect(recordedFailure).toHaveBeenCalledWith(expect.stringContaining('nope'), undefined);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ message: 'unknown_model: nope' }));
  });
  it('regression: answers whether the model landed, so the caller can tell the person a failure', async () => {
    vi.mocked(recordedFailure).mockReturnValue(vi.fn());
    expect(await downloadBrowserModel('hf:acme/base', { download: async () => undefined })).toBe(true);
    expect(await downloadBrowserModel('nope', { download: async () => { throw new Error('unknown_model: nope'); } })).toBe(false);
  });
});
