import { describe, expect, it, vi } from 'vitest';
import { createModelStudioClient, KNOWN_DATASET_SOURCES, rowsBuildRequest } from './index';
import type { StudioRequestInit, StudioTransport } from './transport';

function makeTransport(answers: { json?: unknown; text?: string; stream?: Response } = {}) {
  const transport = {
    json: vi.fn(async (_path: string, _init?: StudioRequestInit) => answers.json),
    text: vi.fn(async (_path: string, _init?: StudioRequestInit) => answers.text ?? ''),
    stream: vi.fn(async (_path: string, _init?: StudioRequestInit) => answers.stream ?? new Response('')),
    reportError: vi.fn((_what: string, _error: unknown) => undefined),
  };
  const client = createModelStudioClient({ transport: transport as unknown as StudioTransport, filenameFromResponse: (_res, fallback) => fallback });
  return { transport, client };
}

describe('model studio client paths', () => {
  it('lists datasets and training jobs under the IDE routes', async () => {
    const { transport, client } = makeTransport({ json: [] });
    await client.listDatasets(7);
    await client.listTrainingJobs('p 1');
    expect(transport.json.mock.calls[0]![0]).toBe('/api/ide/datasets?projectId=7');
    expect(transport.json.mock.calls[1]![0]).toBe('/api/ide/training?projectId=p%201');
  });

  it('builds a dataset with a JSON POST of the request', async () => {
    const { transport, client } = makeTransport({ json: { id: 'd1', traceId: 't1' } });
    const request = { projectId: 3, source: 'generate', method: 'lora' as const, evalRatio: 0.1, options: { capabilityPrompt: 'sql' } };
    await client.buildDataset(request);
    const [path, init] = transport.json.mock.calls[0]!;
    expect(path).toBe('/api/ide/datasets/build');
    expect(init!.method).toBe('POST');
    expect(init!.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init!.body as string)).toEqual(request);
  });

  it('regression: imports a classified canvas dataset with ONE JSON POST of the rows, classification and use policy', async () => {
    const { transport, client } = makeTransport({ json: { id: 'd1' } });
    const request = { projectId: 3, name: 'sales.csv', examples: [{ instruction: 'i', output: 'o' }], usePolicy: null, sourceObjectId: 'obj-1' };
    await expect(client.importDataset(request)).resolves.toEqual({ id: 'd1' });
    expect(transport.json).toHaveBeenCalledTimes(1);
    const [path, init] = transport.json.mock.calls[0]!;
    expect(path).toBe('/api/ide/datasets/import');
    expect(init!.method).toBe('POST');
    expect(init!.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init!.body as string)).toEqual(request);
  });

  it('reads the dataset sources route', async () => {
    const { transport, client } = makeTransport({ json: { sources: [{ id: 'knowledge-pack' }] } });
    expect(await client.listDatasetSources()).toEqual([{ id: 'knowledge-pack' }]);
    expect(transport.json.mock.calls[0]![0]).toBe('/api/ide/datasets/sources');
  });

  it('falls back to the known sources when the read answers none', async () => {
    const { client } = makeTransport({ json: { sources: [] } });
    expect(await client.listDatasetSources()).toEqual([...KNOWN_DATASET_SOURCES]);
  });

  it('regression: a failed sources read falls back to the known set AND reports the error once', async () => {
    const { transport, client } = makeTransport();
    const failure = new Error('404');
    transport.json.mockRejectedValueOnce(failure);
    expect(await client.listDatasetSources()).toEqual([...KNOWN_DATASET_SOURCES]);
    expect(transport.reportError).toHaveBeenCalledTimes(1);
    expect(transport.reportError.mock.calls[0]![1]).toBe(failure);
  });

  it('uploads a job artifact as multipart with no headers', async () => {
    const { transport, client } = makeTransport({ json: { artifactId: 'a1' } });
    await client.uploadJobArtifact('job-1', { model: new ArrayBuffer(4), tokenizer: { vocab: { a: 0 }, merges: [] } });
    const [path, init] = transport.json.mock.calls[0]!;
    expect(path).toBe('/api/ide/training/job-1/artifact');
    expect(init!.method).toBe('POST');
    expect(init!.headers).toBeUndefined();
    expect(init!.body).toBeInstanceOf(FormData);
    const names = (init!.body as FormData).getAll('files').map((f) => (f as File).name);
    expect(names).toEqual(['model.evermind', 'tokenizer.json']);
  });

  it('asks for the notebook with the outputs and throws with the status on a refusal', async () => {
    const ok = makeTransport({ stream: new Response('{}', { status: 200 }) });
    await ok.client.trainingNotebook('job-2', ['gguf', 'onnx']);
    expect(ok.transport.stream.mock.calls[0]![0]).toBe('/api/ide/training/job-2/notebook?outputs=gguf%2Connx');

    const refused = makeTransport({ stream: new Response('no', { status: 422 }) });
    await expect(refused.client.trainingNotebook('job-3', [])).rejects.toMatchObject({ code: 'trainingNotebookFailed', detail: 422 });
    expect(refused.transport.stream.mock.calls[0]![0]).toBe('/api/ide/training/job-3/notebook');
  });

  it('lists, evaluates and registers artifacts on their routes', async () => {
    const { transport, client } = makeTransport({ json: { artifacts: [{ id: 'a1' }] } });
    expect(await client.listArtifacts()).toEqual([{ id: 'a1' }]);
    expect(transport.json.mock.calls[0]![0]).toBe('/api/models/artifacts');

    await client.evaluateArtifact('a/1', 'ds-1');
    const [evalPath, evalInit] = transport.json.mock.calls[1]!;
    expect(evalPath).toBe('/api/models/artifacts/a%2F1/evaluate');
    expect(JSON.parse(evalInit!.body as string)).toEqual({ datasetId: 'ds-1' });

    await client.registerArtifact('my model', 'a1', 'ds-1');
    const [regPath, regInit] = transport.json.mock.calls[2]!;
    expect(regPath).toBe('/api/tenant-models/my%20model/artifact');
    expect(regInit!.method).toBe('POST');
    expect(JSON.parse(regInit!.body as string)).toEqual({ artifactId: 'a1', datasetId: 'ds-1' });

    await client.registerArtifact('m', 'a2');
    expect(JSON.parse(transport.json.mock.calls[3]![1]!.body as string)).toEqual({ artifactId: 'a2' });
  });

  it('downloads an artifact file with each path segment encoded', async () => {
    const { transport, client } = makeTransport();
    await client.artifactFile('a1', 'adapter dir/model.safetensors');
    expect(transport.stream.mock.calls[0]![0]).toBe('/api/models/artifacts/a1/files/adapter%20dir/model.safetensors');
  });

  it('reads the journey spans of one trace', async () => {
    const { transport, client } = makeTransport({ json: { spans: [{ traceId: 't', kind: 'own_model.train' }] } });
    expect(await client.journeySpans('t 1')).toHaveLength(1);
    expect(transport.json.mock.calls[0]![0]).toBe('/api/telemetry/spans?traceId=t%201&limit=500');
  });
});

describe('rowsBuildRequest', () => {
  it('makes a canvas-import build carrying the rows as examples', () => {
    const request = rowsBuildRequest(5, 'teach', [
      { instruction: 'Do it', output: 'Done', group: 'g1' },
      { instruction: 'Again', input: 'ctx', output: 'Ok' },
    ] as never, 'a capability');
    expect(request).toEqual({
      projectId: 5,
      source: 'canvas-import',
      name: 'teach',
      options: {
        examples: [
          { instruction: 'Do it', input: '', output: 'Done', group: 'g1' },
          { instruction: 'Again', input: 'ctx', output: 'Ok' },
        ],
        capabilityPrompt: 'a capability',
      },
    });
  });
});
