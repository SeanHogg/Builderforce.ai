import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import type { ModelArtifactView } from '../../client';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { MyModelsList } from './MyModelsList';

const GGUF_BYTES_SHA256 = '8cf68e2e6501e736f025f7752b48c55defa945419d2d10a87381e53ecd30f047';
const JOURNEY_TRACE = '0123456789abcdef0123456789abcdef';

function artifact(over: Partial<ModelArtifactView> = {}): ModelArtifactView {
  return {
    id: 'art-1', format: 'gguf', architecture: 'qwen2', baseArtifactId: null, baseHfRepo: 'Qwen/Qwen2.5-0.5B', adapterOf: null,
    license: 'apache-2.0', sourceJobId: 'job-1', sourceDatasetId: 'ds-1', traceId: 'trace-1', createdAt: '2026-12-01T10:00:00Z',
    manifest: {
      id: 'art-1', tenantId: 1, format: 'gguf', architecture: 'qwen2', license: 'apache-2.0', provenance: {},
      // sha256 of the exported body 'gguf-bytes' below: an export is verified against it.
      files: [{ path: 'model/weights.gguf', sha256: GGUF_BYTES_SHA256, bytes: 10, digestAlg: 'sha256' }],
      metrics: { suite: 'held-out', rows: 10, scored: true, engine: 'bfi', artifactDigest: 'd', metrics: { exact: 0.5, rougeL: 0.75 } },
    } as ModelArtifactView['manifest'],
    ...over,
  };
}

function row(id = 'art-1'): HTMLElement {
  return document.querySelector(`[data-artifact="${id}"]`) as HTMLElement;
}

describe('MyModelsList', () => {
  it('shows each artifact with its format, base and held-out scores', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact(), artifact({ id: 'art-2', baseHfRepo: null, manifest: { ...artifact().manifest, metrics: undefined } })]);
    renderWithHost(<MyModelsList />, makeTestHost({ client: { listArtifacts } }));
    await vi.waitFor(() => expect(row()).not.toBeNull());
    const first = row().textContent ?? '';
    expect(first).toContain('gguf');
    expect(first).toContain('Qwen/Qwen2.5-0.5B');
    expect(first).toContain('modelStudio.metric.exact 0.5');
    expect(first).toContain('modelStudio.metric.rougeL 0.75');
    const second = row('art-2').textContent ?? '';
    expect(second).toContain('qwen2');
    expect(second).toContain('modelStudio.models.notScored');
  });

  it('reports a list failure instead of showing an empty list', async () => {
    const listArtifacts = vi.fn().mockRejectedValue(new Error('Server down'));
    renderWithHost(<MyModelsList />, makeTestHost({ client: { listArtifacts } }));
    await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Server down'));
    expect(screen.queryByText('modelStudio.models.empty')).toBeNull();
  });

  it('evaluates on the artifact dataset and disables evaluate when there is none', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact(), artifact({ id: 'art-2', sourceDatasetId: null })]);
    const evaluateArtifact = vi.fn().mockResolvedValue({ scored: true });
    renderWithHost(<MyModelsList />, makeTestHost({ client: { listArtifacts, evaluateArtifact } }));
    await vi.waitFor(() => expect(row('art-2')).not.toBeNull());
    expect((within(row('art-2')).getByRole('button', { name: 'modelStudio.models.action.evaluate' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.evaluate' }));
    await vi.waitFor(() => expect(evaluateArtifact).toHaveBeenCalledWith('art-1', 'ds-1'));
  });

  it('registers onto the typed slug and shows the artifact as promoted', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const registerArtifact = vi.fn().mockResolvedValue({ model: { slug: 'support-bot' }, artifactId: 'art-1', promotion: { promote: true } });
    renderWithHost(<MyModelsList />, makeTestHost({ client: { listArtifacts, registerArtifact } }));
    await vi.waitFor(() => expect(row()).not.toBeNull());
    fireEvent.change(within(row()).getByRole('textbox', { name: 'modelStudio.models.slugLabel' }), { target: { value: 'support-bot' } });
    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.register' }));
    await vi.waitFor(() => expect(row().textContent).toContain('modelStudio.models.promoted'));
    expect(registerArtifact).toHaveBeenCalledWith('support-bot', 'art-1', 'ds-1');
  });

  it('does not mark an artifact promoted when the promotion gate refused it', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const registerArtifact = vi.fn().mockResolvedValue({ model: { slug: 'bot' }, artifactId: 'art-1', promotion: { promote: false } });
    renderWithHost(<MyModelsList />, makeTestHost({ client: { listArtifacts, registerArtifact } }));
    await vi.waitFor(() => expect(row()).not.toBeNull());
    fireEvent.change(within(row()).getByRole('textbox', { name: 'modelStudio.models.slugLabel' }), { target: { value: 'bot' } });
    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.register' }));
    await vi.waitFor(() => expect(registerArtifact).toHaveBeenCalled());
    expect(row().textContent).toContain('modelStudio.models.notPromoted');
  });

  it('saves every manifest file and the training notebook through the host files port', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const artifactFile = vi.fn().mockResolvedValue(new Response('gguf-bytes', { status: 200 }));
    const trainingNotebook = vi.fn().mockResolvedValue(new Response('{}', { status: 200, headers: { 'content-disposition': 'attachment; filename="job-1.ipynb"' } }));
    const saveBlob = vi.fn();
    const host = makeTestHost({ client: { listArtifacts, artifactFile, trainingNotebook } });
    host.files = { ...host.files, saveBlob };
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    await vi.waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(1));
    expect(artifactFile).toHaveBeenCalledWith('art-1', 'model/weights.gguf');
    expect(saveBlob.mock.calls[0]![1]).toBe('weights.gguf');

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.notebook' }));
    await vi.waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(2));
    expect(trainingNotebook).toHaveBeenCalledWith('job-1', []);
    expect(saveBlob.mock.calls[1]![1]).toBe('job-1.ipynb');
  });

  it('regression: an exported file is verified against its manifest digest and records a verified download span', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact({ traceId: JOURNEY_TRACE })]);
    const artifactFile = vi.fn().mockResolvedValue(new Response('gguf-bytes', { status: 200 }));
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const saveBlob = vi.fn();
    const host = makeTestHost({ client: { listArtifacts, artifactFile, postOwnModelSpan } });
    host.files = { ...host.files, saveBlob };
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    await vi.waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(1));
    expect(await (saveBlob.mock.calls[0]![0] as Blob).text()).toBe('gguf-bytes');
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    const span = postOwnModelSpan.mock.calls[0]![0];
    expect(span).toMatchObject({ kind: 'own_model.download', traceId: JOURNEY_TRACE });
    expect(span.attributes).toMatchObject({ host: 'web', files: 1, bytes: 10, digestAlg: 'sha256', outcome: 'verified' });
  });

  it('regression: an exported file that does not match its digest is never saved and records a failed span', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const artifactFile = vi.fn().mockResolvedValue(new Response('tampered!!', { status: 200 }));
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const saveBlob = vi.fn();
    const host = makeTestHost({ client: { listArtifacts, artifactFile, postOwnModelSpan } });
    host.files = { ...host.files, saveBlob };
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    const span = postOwnModelSpan.mock.calls[0]![0];
    expect(span.attributes).toMatchObject({ outcome: 'failed', digestAlg: 'sha256' });
    expect(span.error).toContain('artifact_digest_mismatch');
    await vi.waitFor(() => expect(screen.getByRole('alert')).not.toBeNull());
    expect(saveBlob).not.toHaveBeenCalled();
  });

  it('regression: an entry with no digest algorithm is a sha256 entry (M1), verified and saved', async () => {
    const noAlg = artifact({ manifest: { ...artifact().manifest, files: [{ path: 'model/weights.gguf', sha256: GGUF_BYTES_SHA256, bytes: 10 }] } });
    const listArtifacts = vi.fn().mockResolvedValue([noAlg]);
    const artifactFile = vi.fn().mockResolvedValue(new Response('gguf-bytes', { status: 200 }));
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const saveBlob = vi.fn();
    const host = makeTestHost({ client: { listArtifacts, artifactFile, postOwnModelSpan } });
    host.files = { ...host.files, saveBlob };
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    await vi.waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    expect(postOwnModelSpan.mock.calls[0]![0].attributes).toMatchObject({ outcome: 'verified', digestAlg: 'sha256' });
  });

  it('regression: an entry with an unknown digest algorithm is refused, not saved', async () => {
    const md5 = artifact({ manifest: { ...artifact().manifest, files: [{ path: 'model/weights.gguf', sha256: GGUF_BYTES_SHA256, bytes: 10, digestAlg: 'md5' as never }] } });
    const listArtifacts = vi.fn().mockResolvedValue([md5]);
    const artifactFile = vi.fn().mockResolvedValue(new Response('gguf-bytes', { status: 200 }));
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const saveBlob = vi.fn();
    const host = makeTestHost({ client: { listArtifacts, artifactFile, postOwnModelSpan } });
    host.files = { ...host.files, saveBlob };
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    expect(postOwnModelSpan.mock.calls[0]![0].attributes).toMatchObject({ outcome: 'failed', digestAlg: 'unknown' });
    expect(postOwnModelSpan.mock.calls[0]![0].error).toContain('artifact_digest_alg_missing');
    expect(saveBlob).not.toHaveBeenCalled();
  });

  it('regression: an artifact with no journey trace still posts its download span under a minted trace (L6)', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact({ traceId: null })]);
    const artifactFile = vi.fn().mockResolvedValue(new Response('gguf-bytes', { status: 200 }));
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const host = makeTestHost({ client: { listArtifacts, artifactFile, postOwnModelSpan } });
    host.files = { ...host.files, saveBlob: vi.fn() };
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    expect(postOwnModelSpan.mock.calls[0]![0].traceId).toMatch(/^[0-9a-f]{32}$/);
  });

  it('regression: a large file\'s save picker opens from the click, BEFORE the fetch resolves (the fetch here never does)', async () => {
    const large = artifact({ manifest: { ...artifact().manifest, files: [{ path: 'model/weights.gguf', sha256: GGUF_BYTES_SHA256, bytes: 128 * 1024 * 1024, digestAlg: 'sha256' }] } });
    const listArtifacts = vi.fn().mockResolvedValue([large]);
    const order: string[] = [];
    // The fetch never resolves: the picker can only have opened before it.
    const artifactFile = vi.fn(() => { order.push('fetch'); return new Promise<Response>(() => undefined); });
    const openSaveTarget = vi.fn(async (name: string) => {
      order.push(`picker:${name}`);
      return { write: vi.fn(), close: vi.fn(), abort: vi.fn() };
    });
    const host = makeTestHost({ client: { listArtifacts, artifactFile } });
    host.files = { ...host.files, openSaveTarget };
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    // Synchronously within the click: the picker is already open, nothing has been fetched.
    expect(openSaveTarget).toHaveBeenCalledWith('weights.gguf', 128 * 1024 * 1024);
    await vi.waitFor(() => expect(artifactFile).toHaveBeenCalledTimes(1));
    expect(order).toEqual(['picker:weights.gguf', 'fetch']);
  });

  it('regression: three large files open exactly ONE folder picker, in the click, before any fetch — and all three are created in it', async () => {
    // Three real 1 KiB files over an injected 512-byte Blob threshold, so every one is verified for
    // real: the decision and the verification both see the true sizes.
    const BIG = 1024;
    const BIG_ZEROS_SHA256 = '5f70bf18a086007016e948b04aed3b82103a36bea41755b6cddfaf10ace3c6ef';
    const body = new Uint8Array(BIG);
    const shards = ['model-00001-of-00003.gguf', 'model-00002-of-00003.gguf', 'model-00003-of-00003.gguf'];
    const sharded = artifact({ manifest: { ...artifact().manifest, files: shards.map((path) => ({ path, sha256: BIG_ZEROS_SHA256, bytes: BIG, digestAlg: 'sha256' })) } });
    const listArtifacts = vi.fn().mockResolvedValue([sharded]);
    const order: string[] = [];
    const created: Array<{ path: string; bytes: number; closed: boolean }> = [];
    const artifactFile = vi.fn(async () => { order.push('fetch'); return new Response(body, { status: 200 }); });
    const discard = vi.fn(async () => undefined);
    const openSaveFolder = vi.fn(async () => {
      order.push('folder-picker');
      return {
        openFile: vi.fn(async (path: string) => {
          const file = { path, bytes: 0, closed: false };
          created.push(file);
          return {
            write: vi.fn(async (chunk: Uint8Array) => { file.bytes += chunk.byteLength; }),
            close: vi.fn(async () => { file.closed = true; }),
            abort: vi.fn(async () => undefined),
          };
        }),
        discard,
        finish: vi.fn(async () => undefined),
      };
    });
    const openSaveTarget = vi.fn();
    const saveBlob = vi.fn();
    const host = makeTestHost({ client: { listArtifacts, artifactFile } });
    host.files = { ...host.files, openSaveFolder, openSaveTarget, saveBlob };
    renderWithHost(<MyModelsList blobMaxBytes={512} />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    // Synchronously within the click: one folder picker, nothing fetched yet.
    expect(openSaveFolder).toHaveBeenCalledTimes(1);
    expect(artifactFile).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(created.filter((file) => file.closed)).toHaveLength(3));
    expect(order[0]).toBe('folder-picker');
    expect(openSaveFolder).toHaveBeenCalledTimes(1);
    expect(created).toEqual(shards.map((path) => ({ path, bytes: BIG, closed: true })));
    expect(openSaveTarget).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    expect(discard).not.toHaveBeenCalled();
  });

  it('regression: a multi-file export records ONE download span for all its files (files: N)', async () => {
    const two = artifact({ manifest: { ...artifact().manifest, files: [
      { path: 'a.gguf', sha256: GGUF_BYTES_SHA256, bytes: 10, digestAlg: 'sha256' },
      { path: 'b.gguf', sha256: GGUF_BYTES_SHA256, bytes: 10, digestAlg: 'sha256' },
    ] } });
    const listArtifacts = vi.fn().mockResolvedValue([two]);
    const artifactFile = vi.fn(async () => new Response('gguf-bytes', { status: 200 }));
    const postOwnModelSpan = vi.fn().mockResolvedValue(undefined);
    const host = makeTestHost({ client: { listArtifacts, artifactFile, postOwnModelSpan } });
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    await vi.waitFor(() => expect(postOwnModelSpan).toHaveBeenCalledTimes(1));
    expect(artifactFile).toHaveBeenCalledTimes(2);
    expect(postOwnModelSpan.mock.calls[0]![0].attributes).toMatchObject({ files: 2, bytes: 20, digestAlg: 'sha256', outcome: 'verified' });
  });

  it('regression: a per-file export that fails part-way names the files already saved, and aborts only the unclosed targets', async () => {
    const SMALL = 'a.gguf';
    const files = [
      { path: SMALL, sha256: GGUF_BYTES_SHA256, bytes: 10, digestAlg: 'sha256' as const },
      { path: 'big.gguf', sha256: GGUF_BYTES_SHA256, bytes: 10 * 1024, digestAlg: 'sha256' as const },
    ];
    const listArtifacts = vi.fn().mockResolvedValue([artifact({ manifest: { ...artifact().manifest, files } })]);
    const artifactFile = vi.fn(async (_id: string, path: string) => (path === SMALL ? new Response('gguf-bytes', { status: 200 }) : new Response('x', { status: 500 })));
    const abort = vi.fn(async () => undefined);
    const openSaveTarget = vi.fn(async () => ({ write: vi.fn(), close: vi.fn(), abort }));
    const saveBlob = vi.fn();
    const host = makeTestHost({ client: { listArtifacts, artifactFile } });
    host.files = { ...host.files, openSaveTarget, saveBlob };
    renderWithHost(<MyModelsList blobMaxBytes={512} />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    await vi.waitFor(() => expect(screen.getByRole('alert')).not.toBeNull());
    expect(saveBlob).toHaveBeenCalledTimes(1);
    // The big file's picker never got its bytes: aborted exactly once.
    expect(abort).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('alert').textContent).toContain('modelStudio.errors.artifactExportIncomplete');
  });

  it('regression: a large file on a host that cannot stream is refused with a localized error and never fetched', async () => {
    const large = artifact({ manifest: { ...artifact().manifest, files: [{ path: 'model/weights.gguf', sha256: GGUF_BYTES_SHA256, bytes: 128 * 1024 * 1024, digestAlg: 'sha256' }] } });
    const listArtifacts = vi.fn().mockResolvedValue([large]);
    const artifactFile = vi.fn();
    const saveBlob = vi.fn();
    const host = makeTestHost({ client: { listArtifacts, artifactFile } });
    host.files = { ...host.files, saveBlob, openSaveTarget: vi.fn(async () => null) };
    renderWithHost(<MyModelsList />, host);
    await vi.waitFor(() => expect(row()).not.toBeNull());

    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.export' }));
    await vi.waitFor(() => expect(screen.getByRole('alert')).not.toBeNull());
    expect(artifactFile).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
  });

  it('hides the notebook action without a source job and opens the journey', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact({ sourceJobId: null })]);
    const onOpenJourney = vi.fn();
    renderWithHost(<MyModelsList onOpenJourney={onOpenJourney} />, makeTestHost({ client: { listArtifacts } }));
    await vi.waitFor(() => expect(row()).not.toBeNull());
    expect(within(row()).queryByRole('button', { name: 'modelStudio.models.action.notebook' })).toBeNull();
    fireEvent.click(within(row()).getByRole('button', { name: 'modelStudio.models.action.viewPipeline' }));
    expect(onOpenJourney).toHaveBeenCalledWith('trace-1');
  });
});

describe('MyModelsList Evaluate role gate', () => {
  const evaluateButton = (): HTMLButtonElement =>
    within(row()).getByRole('button', { name: 'modelStudio.models.action.evaluate' }) as HTMLButtonElement;

  it('regression: a viewer sees Evaluate disabled (not hidden) with the Developer role sentence, and it never calls the server', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const evaluateArtifact = vi.fn().mockResolvedValue({ scored: true });
    renderWithHost(<MyModelsList />, makeTestHost({ role: 'viewer', client: { listArtifacts, evaluateArtifact } }));
    await vi.waitFor(() => expect(row()).not.toBeNull());
    expect(evaluateButton().disabled).toBe(true);
    expect(evaluateButton().title).toBe('common.requiresDeveloperRole');
    fireEvent.click(evaluateButton());
    expect(evaluateArtifact).not.toHaveBeenCalled();
  });

  it('regression: a developer sees Evaluate enabled, with no role sentence', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const evaluateArtifact = vi.fn().mockResolvedValue({ scored: true });
    renderWithHost(<MyModelsList />, makeTestHost({ role: 'developer', client: { listArtifacts, evaluateArtifact } }));
    await vi.waitFor(() => expect(row()).not.toBeNull());
    expect(evaluateButton().disabled).toBe(false);
    expect(evaluateButton().title).toBe('');
    fireEvent.click(evaluateButton());
    await vi.waitFor(() => expect(evaluateArtifact).toHaveBeenCalledWith('art-1', 'ds-1'));
  });

  it('regression: an unknown role leaves Evaluate enabled (the server refusal still tells)', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    renderWithHost(<MyModelsList />, makeTestHost({ client: { listArtifacts } }));
    await vi.waitFor(() => expect(row()).not.toBeNull());
    expect(evaluateButton().disabled).toBe(false);
  });
});
