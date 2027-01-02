import { renderHook } from '@testing-library/react';
import { useTranslations } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCanvasTurnErrors } from './useCanvasTurnErrors';

const missingPart = Object.assign(new Error('Loading chunk 46633 failed.'), { name: 'ChunkLoadError' });
const describeError = () => renderHook(() => useCanvasTurnErrors({ sessionId: 's1', t: useTranslations('creationCanvas') })).result.current.describeTurnError;
const online = (value: boolean) => { vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value); };

describe('a failed Brain turn in words', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('regression: says Brain needs a connection when offline, never which part of the app is missing', () => {
    online(false);
    expect(describeError()(missingPart, 'noticeBrainFailed')).toBe('creationCanvas.noticeBrainNeedsConnection');
  });

  it('keeps the words of a failure the connection did not cause', () => {
    online(true);
    expect(describeError()(missingPart, 'noticeBrainFailed')).toBe(missingPart.message);
    online(false);
    expect(describeError()(new Error('The model stopped early'), 'noticeBrainFailed')).toBe('The model stopped early');
  });
});
