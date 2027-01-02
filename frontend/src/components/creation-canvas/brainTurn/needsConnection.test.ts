import { afterEach, describe, expect, it, vi } from 'vitest';
import { GuestAiUnavailableError } from '@/lib/canvasAiErrors';
import { ApiTransportError } from '@/lib/errors/transportFailure';
import { needsConnection } from './needsConnection';

const online = (value: boolean) => { vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value); };

const FAILURES: [string, unknown][] = [
  ['a part of the app that did not load', Object.assign(new Error('Loading chunk 46633 failed.'), { name: 'ChunkLoadError' })],
  ['a guest turn with no AI to answer it', new GuestAiUnavailableError()],
  ['an API call with no answer', new ApiTransportError('offline', '/api/x', 'POST')],
  ['a request with no answer', new TypeError('Failed to fetch')],
];

describe('a turn that failed for want of a connection', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it.each(FAILURES)('is %s, offline only', (_what, error) => {
    online(false);
    expect(needsConnection(error)).toBe(true);
    online(true);
    expect(needsConnection(error)).toBe(false);
  });

  it('is not any other failure that happens offline', () => {
    online(false);
    expect(needsConnection(new Error('This model cannot use tools'))).toBe(false);
    expect(needsConnection(undefined)).toBe(false);
  });
});
