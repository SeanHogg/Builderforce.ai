import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, apiRequestStream } from '../apiClient';
import { importCanvasDataset, webModelStudioClient } from './webModelStudioClient';

vi.mock('../apiClient', () => ({
  apiRequest: vi.fn(async () => []),
  apiRequestText: vi.fn(async () => ''),
  apiRequestStream: vi.fn(async () => new Response('{}', { status: 200 })),
}));
vi.mock('../download', () => ({ filenameFromResponse: vi.fn(() => 'file.bin') }));

// The web client must call the transport with the same arity lib/api.ts used before the move.
describe('webModelStudioClient', () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockClear();
    vi.mocked(apiRequestStream).mockClear();
  });

  it('regression: listTrainingJobs calls apiRequest with the path only', async () => {
    await webModelStudioClient.listTrainingJobs(7);
    expect(apiRequest).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiRequest).mock.calls[0]).toEqual(['/api/ide/training?projectId=7']);
  });

  it('regression: trainingNotebook streams with a single path argument', async () => {
    await webModelStudioClient.trainingNotebook('job-1', []);
    expect(apiRequestStream).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiRequestStream).mock.calls[0]).toEqual(['/api/ide/training/job-1/notebook']);
  });

  it('regression: importCanvasDataset posts the classified rows as JSON to the import route', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({ id: 'd1' });
    const input = { projectId: 3, name: 'sales.csv', examples: [{ instruction: 'i', output: 'o' }], usePolicy: null };
    await expect(importCanvasDataset(input)).resolves.toEqual({ id: 'd1' });
    const call = vi.mocked(apiRequest).mock.calls[0] as unknown as [string, RequestInit];
    expect(call[0]).toBe('/api/ide/datasets/import');
    expect(call[1].method).toBe('POST');
    expect(JSON.parse(call[1].body as string)).toEqual(input);
  });

  it('regression: uploadJobArtifact posts FormData with no headers', async () => {
    vi.mocked(apiRequest).mockResolvedValueOnce({});
    await webModelStudioClient.uploadJobArtifact('job-1', { model: new ArrayBuffer(2), tokenizer: { vocab: {}, merges: [] } });
    const call = vi.mocked(apiRequest).mock.calls[0] as unknown as [string, RequestInit];
    expect(call[0]).toBe('/api/ide/training/job-1/artifact');
    expect(call[1].method).toBe('POST');
    expect(call[1].body).toBeInstanceOf(FormData);
    expect(call[1].headers).toBeUndefined();
  });
});
