import { expect, it, vi } from 'vitest';
import { storeArtifact } from './storeArtifact';
import { ggufBytes } from './modelArtifactFakes.testUtil';
import { chunkedHarness } from './chunkedUpload/chunkedUploadFakes.testUtil';

const input = { tenantId: 7, format: 'gguf' as const, files: [{ path: 'model.gguf', bytes: ggufBytes('qwen3') }] };

it('regression: a small upload consumes its session atomically with registration', async () => {
  const { deps, sessions, blobs } = chunkedHarness();
  const register = vi.spyOn(sessions, 'registerArtifact');
  const result = await storeArtifact({ ...deps.store, uploads: { sessions, multipart: deps.multipart } }, input);
  expect(result.ok).toBe(true);
  expect(register).toHaveBeenCalledOnce();
  expect(sessions.rows.size).toBe(0);
  expect(blobs.objects.size).toBe(1);
});

it('regression: an unanswered insert is retired before cleanup and cannot commit later', async () => {
  const { deps, sessions, blobs, repo } = chunkedHarness();
  const register = sessions.registerArtifact.bind(sessions);
  const delayed = vi.spyOn(sessions, 'registerArtifact').mockRejectedValue(new Error('timeout'));
  const result = await storeArtifact({ ...deps.store, uploads: { sessions, multipart: deps.multipart } }, input);
  expect(result.ok).toBe(false);
  expect(blobs.objects.size).toBe(0);
  expect(await register(...delayed.mock.calls[0]!)).toBeNull();
  expect(repo.rows.size).toBe(0);
});

it('regression: a lost registration reply and failed lookup leave committed files intact', async () => {
  const { deps, sessions, blobs, repo } = chunkedHarness();
  const register = sessions.registerArtifact.bind(sessions);
  vi.spyOn(sessions, 'registerArtifact').mockImplementation(async (...args) => {
    await register(...args);
    throw new Error('timeout');
  });
  vi.spyOn(repo, 'findByPrefix').mockRejectedValue(new Error('offline'));
  const result = await storeArtifact({ ...deps.store, uploads: { sessions, multipart: deps.multipart } }, input);
  expect(result.ok).toBe(false);
  expect(repo.rows.size).toBe(1);
  expect(blobs.objects.size).toBe(1);
});

it('regression: deleting a training job cannot cascade into the temporary cleanup record', async () => {
  const { deps, sessions } = chunkedHarness();
  const create = vi.spyOn(sessions, 'insert');
  const result = await storeArtifact({ ...deps.store, uploads: { sessions, multipart: deps.multipart } }, {
    ...input, provenance: { jobId: 'training-job' },
  });
  expect(create.mock.calls[0]?.[0].jobId).toBeNull();
  expect(result.ok && result.artifact.sourceJobId).toBe('training-job');
});
