import { describe, expect, it } from 'vitest';
import { isChunkLoadError, isChunkLoadErrorMessage } from './chunkLoadError';

/** Every stale-build shape the web app's crash recovery and the Brain triage must agree on. */
const CHUNK_LOAD_FIXTURES: readonly string[] = [
  'ChunkLoadError: Loading chunk 53615 failed.\n(error: https://builderforce.ai/_next/static/chunks/53615.90a1a127762d241f.js)',
  'Loading chunk app-pages-internals failed.',
  'loading chunk 9 FAILED',
  'Failed to load chunk /_next/static/chunks/src_abc.js from module [project]/src/x.ts',
  'Loading CSS chunk 12 failed',
  'Loading chunk 466 failed. (missing: https://builderforce.ai/_next/static/chunks/466.undefined.js)',
  "Failed to execute 'importScripts' on 'WorkerGlobalScope'",
  'TypeError: Failed to fetch dynamically imported module: https://builderforce.ai/_next/a.js',
  'Module [project]/src/x.ts was instantiated because it was required from y, but the module factory is not available.',
  'It might have been deleted in an HMR update.',
];

const NOT_CHUNK: readonly string[] = [
  'StreamInterruptedError: stream ended',
  'Cannot read properties of undefined',
  'HTTP 429 rate_limit',
];

describe('isChunkLoadError', () => {
  it('regression: recognises every stale-build message shape (the frontend recovery\'s full set), case-insensitively', () => {
    for (const message of CHUNK_LOAD_FIXTURES) {
      expect(isChunkLoadErrorMessage(message), message).toBe(true);
      expect(isChunkLoadError(new Error(message)), message).toBe(true);
      expect(isChunkLoadError(message), message).toBe(true);
    }
  });

  it('treats an error named ChunkLoadError as one whatever its message', () => {
    expect(isChunkLoadError({ name: 'ChunkLoadError', message: 'x' })).toBe(true);
  });

  it('rejects other failures and empty input', () => {
    for (const message of NOT_CHUNK) expect(isChunkLoadError(new Error(message)), message).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
    expect(isChunkLoadError('')).toBe(false);
  });
});
