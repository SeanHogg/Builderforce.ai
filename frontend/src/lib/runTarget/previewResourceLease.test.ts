import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '@/lib/apiClient';
import { recordedFailure } from '@/lib/reportError';
import { reservePreviewBudget } from './previewResourceLease';

vi.mock('@/lib/apiClient', () => ({ apiRequest: vi.fn() }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: vi.fn((_message, fallback) => () => fallback) }));
const request = vi.mocked(apiRequest);
const budget = { cpuMillis: 1000, memoryMiB: 512, wallSeconds: 600, storageMiB: 32 };
const grant = (seconds: number) => ({ validUntil: new Date(Date.now() + seconds * 1000).toISOString() });
const body = (index: number) => JSON.parse(String(request.mock.calls[index]?.[1]?.body));

describe('browser preview lease lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    request.mockReset();
    const receipts = new Map<string, string>();
    vi.stubGlobal('window', { sessionStorage: {
      getItem: (key: string) => receipts.get(key) ?? null,
      setItem: (key: string, value: string) => receipts.set(key, value),
      removeItem: (key: string) => receipts.delete(key),
    } });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('stops at the grant deadline after a refused renewal, and releases exactly once', async () => {
    request.mockResolvedValueOnce(grant(90)).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({});
    const reservation = await reservePreviewBudget('19', budget);
    const stop = vi.fn();
    reservation.bind(stop);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(recordedFailure).toHaveBeenCalledWith(expect.stringContaining('preview'), undefined);
    expect(body(1)).toEqual(body(0));
    expect(reservation.active()).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reservation.active()).toBe(false);
    expect(stop).toHaveBeenCalledTimes(1);
    await Promise.all([reservation.release(), reservation.release()]);
    expect(request.mock.calls.map(([path]) => path.split('/').pop())).toEqual(['reserve','reserve','release']);
  });

  it('transfers the durable reservation on reload and keeps the new receipt when the old owner stops', async () => {
    request.mockResolvedValue(grant(90));
    const first = await reservePreviewBudget('5', budget);
    vi.resetModules();
    const reloaded = await import('./previewResourceLease');
    const second = await reloaded.reservePreviewBudget('5', budget);
    expect(body(1)).toMatchObject({ leaseId: body(0).leaseId, priorOwner: body(0).ownerId });
    expect(body(1).ownerId).not.toBe(body(0).ownerId);
    await first.release();
    vi.resetModules();
    const third = await (await import('./previewResourceLease')).reservePreviewBudget('5', budget);
    expect(body(3)).toMatchObject({ leaseId: body(0).leaseId, priorOwner: body(1).ownerId });
    await Promise.all([second.release(), third.release()]);
  });

  it('shares a grant for the same budget and preserves it when an overlapping start is cancelled', async () => {
    request.mockResolvedValue(grant(90));
    const running = await reservePreviewBudget('31', budget);
    const replacement = await reservePreviewBudget('31', budget);
    expect(request).toHaveBeenCalledTimes(1);
    await replacement.release();
    expect(running.active()).toBe(true);
    expect(request).toHaveBeenCalledTimes(1);
    await running.release();
    expect(request.mock.calls.map(([url]) => url.split('/').pop())).toEqual(['reserve', 'release']);
  });

  it('retries the same durable request after the database commits but the response is lost', async () => {
    request.mockRejectedValueOnce(new Error('network error')).mockResolvedValue(grant(90));
    await expect(reservePreviewBudget('51', budget)).rejects.toThrow('network error');
    vi.resetModules();
    const recovered = await (await import('./previewResourceLease')).reservePreviewBudget('51', budget);
    expect(body(1)).toEqual(body(0));
    await recovered.release();
  });

  it('refuses a denied reservation before binding timers or storing a receipt', async () => {
    request.mockRejectedValueOnce(new Error('resourceBudget.quota')).mockResolvedValueOnce(grant(90));
    await expect(reservePreviewBudget('9', budget)).rejects.toThrow('resourceBudget.quota');
    expect(vi.getTimerCount()).toBe(0);
    const reservation = await reservePreviewBudget('9', budget);
    expect(body(1)).not.toHaveProperty('priorOwner');
    expect(body(1).leaseId).not.toBe(body(0).leaseId);
    request.mockResolvedValueOnce({});
    await reservation.release();
  });

  it('treats a corrupt stored receipt as absent instead of failing every start', async () => {
    window.sessionStorage.setItem('builderforce.preview.resourceLease.12', '{not json');
    window.sessionStorage.setItem('builderforce.preview.resourceLease.12.pending', '{"leaseId":5}');
    request.mockResolvedValue(grant(90));
    const reservation = await reservePreviewBudget('12', budget);
    expect(typeof body(0).leaseId).toBe('string');
    expect(body(0)).not.toHaveProperty('priorOwner');
    expect(JSON.parse(window.sessionStorage.getItem('builderforce.preview.resourceLease.12')!)).toMatchObject({ leaseId: body(0).leaseId });
    await reservation.release();
  });
});
