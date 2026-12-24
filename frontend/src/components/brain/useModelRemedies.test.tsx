import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('@/lib/brain/downloadBrowserModel', () => ({ downloadBrowserModel: vi.fn() }));
vi.mock('@/lib/localFirst/useWebInferenceMode', () => ({
  useWebInferenceMode: () => ({ value: 'hybrid', onChange: vi.fn(), chosen: true, signedIn: true }),
}));

import { useToast } from '@/components/ToastProvider';
import { downloadBrowserModel } from '@/lib/brain/downloadBrowserModel';
import { useModelRemedies } from './useModelRemedies';

/**
 * The banner's "Download {model}" dismisses the banner on click, so the download's outcome is
 * told elsewhere: a failed download is a localized toast (and is still reported by
 * `downloadBrowserModel`). Copy is the passthrough key under the global next-intl mock.
 */
describe('useModelRemedies — Download {model}', () => {
  beforeEach(() => {
    vi.mocked(useToast().error).mockClear();
  });

  it('regression: a failed download tells the person in a toast naming the model', async () => {
    vi.mocked(downloadBrowserModel).mockResolvedValue(false);
    const onDismiss = vi.fn();
    const { result } = renderHook(() => useModelRemedies(onDismiss, 'composer-1'));
    result.current.onDownloadModel!('hf:acme/base');
    expect(onDismiss).toHaveBeenCalled();
    expect(downloadBrowserModel).toHaveBeenCalledWith('hf:acme/base');
    await waitFor(() => expect(useToast().error).toHaveBeenCalledWith('brain.downloadModelFailed hf:acme/base'));
  });

  it('a download that lands raises no toast', async () => {
    vi.mocked(downloadBrowserModel).mockResolvedValue(true);
    const { result } = renderHook(() => useModelRemedies(vi.fn(), 'composer-1'));
    result.current.onDownloadModel!('hf:acme/base');
    await waitFor(() => expect(downloadBrowserModel).toHaveBeenCalled());
    await Promise.resolve();
    expect(useToast().error).not.toHaveBeenCalled();
  });
});
