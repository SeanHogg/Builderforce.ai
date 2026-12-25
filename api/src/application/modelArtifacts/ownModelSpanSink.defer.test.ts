import { describe, expect, it, vi } from 'vitest';
import type { OwnModelSpan } from '@builderforce/model-artifact';
import { runInRequestScope } from '../shared/requestScope';
import { FakeArtifactRepository, FakeBlobStore, ggufBytes } from './modelArtifactFakes.testUtil';
import { emitOwnModelSpan } from './ownModelSpanSink';
import { storeArtifact } from './storeArtifact';

const reported = vi.hoisted(() => [] as unknown[]);
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: (_err: unknown, details: { source?: unknown }) => void reported.push(details.source),
}));

const SPAN: OwnModelSpan = { kind: 'own_model.artifact', traceId: 'a'.repeat(32), ts: '2026-12-24T00:00:00Z', durationMs: 1, attributes: {} };

describe('emitOwnModelSpan — the metric never holds the response', () => {
  it('regression: inside a request the write is handed to waitUntil and the caller goes on before it ends', async () => {
    let written = false;
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    const sink = { write: async () => { await held; written = true; } };
    const deferred: Promise<unknown>[] = [];
    // Would never resolve if the write were awaited: nothing releases it until afterwards.
    await runInRequestScope({ env: {}, waitUntil: (task) => void deferred.push(task) }, () => emitOwnModelSpan(sink, 7, SPAN));
    expect(written).toBe(false);
    release();
    await Promise.all(deferred);
    expect(deferred).toHaveLength(1);
    expect(written).toBe(true);
  });

  it('regression: a failed span write is reported, and the stored artifact is answered all the same', async () => {
    const deferred: Promise<unknown>[] = [];
    const spans = { write: async () => { throw new Error('telemetry down'); } };
    const deps = { repo: new FakeArtifactRepository(), blobs: new FakeBlobStore(), spans };
    const stored = await runInRequestScope({ env: {}, waitUntil: (task) => void deferred.push(task) }, () =>
      storeArtifact(deps, { tenantId: 7, format: 'gguf', files: [{ path: 'm.gguf', bytes: ggufBytes('qwen3') }] }));
    // The deferred write never rejects, so waitUntil sees no unhandled failure either.
    await expect(Promise.all(deferred)).resolves.toBeDefined();
    expect(stored.ok).toBe(true);
    expect(reported).toEqual(['modelArtifacts.ownModelSpanSink']);
  });

  it('with no invocation to outlive, the write is awaited, never dropped', async () => {
    let written = false;
    await emitOwnModelSpan({ write: async () => { await Promise.resolve(); written = true; } }, 7, SPAN);
    expect(written).toBe(true);
  });
});
