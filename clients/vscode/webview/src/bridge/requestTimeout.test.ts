import { describe, expect, it } from 'vitest';
import { isRequestTimeout, requestTimeoutError } from './requestTimeout';

describe('requestTimeoutError / isRequestTimeout', () => {
  it('names the request type in the message the transport always used', () => {
    expect(requestTimeoutError('local.historyReady').message).toBe('Request "local.historyReady" timed out');
  });

  it('recognises only the transport timeout, not a host refusal, a torn-down webview or a non-error', () => {
    expect(isRequestTimeout(requestTimeoutError('listChats'))).toBe(true);
    expect(isRequestTimeout(new Error('Request "listChats" timed out'))).toBe(false);
    expect(isRequestTimeout(new Error('webview closed'))).toBe(false);
    expect(isRequestTimeout('timed out')).toBe(false);
    expect(isRequestTimeout(undefined)).toBe(false);
  });
});
