import { describe, expect, it } from 'vitest';
import { buildTrainingNotebook, type NotebookConfig } from './buildTrainingNotebook';
import { NOTEBOOK_CELLS_AFTER_CONFIG, INTRO_CELL } from './notebookTemplate';
import { FakeTrainingJobs, JOB_TRACE } from '../trainingFakes.testUtil';
import type { TrainingJobRecord } from '../trainingJobPorts';

const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJ0eXAiOiJvd24tbW9kZWwtdHJhaW4tam9iIn0.c2lnbmF0dXJl';

function notebookJob(overrides: Partial<TrainingJobRecord> = {}): TrainingJobRecord {
  return new FakeTrainingJobs().seed({ executor: 'notebook', baseModel: 'Qwen/Qwen3-0.6B@rev9', ...overrides });
}

function build(overrides: Partial<TrainingJobRecord> = {}, outputs: string[] = ['gguf', 'onnx']) {
  return buildTrainingNotebook({ apiBase: 'https://api.example.test/', job: notebookJob(overrides), jobToken: TOKEN, outputs });
}

type Cell = { cell_type: string; id: string; source: string[]; outputs?: unknown[]; execution_count?: unknown };
const cellsOf = (notebook: Record<string, unknown>) => notebook.cells as Cell[];
const textOf = (cell: Cell) => cell.source.join('');

/** The config cell hands Python ONE JSON document; read it back the way Python does. */
function configOf(notebook: Record<string, unknown>): NotebookConfig {
  const line = cellsOf(notebook).find((c) => c.id === 'bf-config')!.source.find((l) => l.startsWith('CONFIG = json.loads('))!;
  const literal = line.slice('CONFIG = json.loads('.length, line.lastIndexOf(')'));
  return JSON.parse(JSON.parse(literal) as string) as NotebookConfig;
}

describe('buildTrainingNotebook', () => {
  it('is a valid nbformat 4.5 document: cells with ids, line sources, empty outputs', () => {
    const built = build();
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const nb = JSON.parse(JSON.stringify(built.notebook)) as Record<string, unknown>;
    expect(nb).toMatchObject({ nbformat: 4, nbformat_minor: 5, metadata: { kernelspec: { name: 'python3' } } });
    const cells = cellsOf(nb);
    expect(cells.map((c) => c.id)).toEqual([INTRO_CELL.id, 'bf-config', ...NOTEBOOK_CELLS_AFTER_CONFIG.map((c) => c.id)]);
    expect(new Set(cells.map((c) => c.id)).size).toBe(cells.length);
    for (const cell of cells) {
      expect(['markdown', 'code']).toContain(cell.cell_type);
      expect(Array.isArray(cell.source)).toBe(true);
      cell.source.slice(0, -1).forEach((line) => expect(line.endsWith('\n')).toBe(true));
      if (cell.cell_type === 'code') {
        expect(cell.outputs).toEqual([]);
        expect(cell.execution_count).toBeNull();
      }
    }
    expect(built.filename).toBe('builderforce-train-job-1.ipynb');
  });

  it('carries the job-scoped URLs, the job trace, the pinned HF base and the requested exports', () => {
    const built = build();
    if (!built.ok) throw new Error(built.code);
    const config = configOf(built.notebook);
    expect(config).toMatchObject({
      apiBase: 'https://api.example.test',
      jobId: 'job-1',
      traceId: JOB_TRACE,
      datasetId: 'ds-1',
      datasetPath: '/api/ide/training/job-1/dataset',
      jobPath: '/api/ide/training/job-1',
      artifactsPath: '/api/models/artifacts',
      evalsPathTemplate: '/api/models/artifacts/{id}/evals',
      spansPath: '/api/telemetry/spans',
      method: 'lora',
      baseRepo: 'Qwen/Qwen3-0.6B',
      baseRevision: 'rev9',
      primaryFormat: 'lora-adapter',
      outputs: ['gguf', 'onnx'],
      maxEvalRows: 50,
    });
    const configText = textOf(cellsOf(built.notebook).find((c) => c.id === 'bf-config')!);
    expect(configText).toContain('https://api.example.test');
    expect(configText).toContain('/api/ide/training/job-1/dataset');
  });

  it('regression: the notebook eval posts the torch-notebook engine (it scores the weights before export)', () => {
    for (const method of ['lora', 'cpt'] as const) {
      const built = build({ method });
      if (!built.ok) throw new Error(built.code);
      expect(configOf(built.notebook).evalEngine).toBe('torch-notebook');
    }
    const code = NOTEBOOK_CELLS_AFTER_CONFIG.flatMap((c) => c.lines).join('\n');
    expect(code).toContain('"engine": CONFIG["evalEngine"]');
  });

  it('regression: a recorded output format is the notebook primary', () => {
    const built = build({ method: 'cpt', outputFormat: 'hf-bundle' });
    if (!built.ok) throw new Error(built.code);
    expect(configOf(built.notebook).primaryFormat).toBe('hf-bundle');
  });

  it('uploads a file over 90 MB through the chunked door (init, parts, complete; abort on failure), a smaller one in one POST', () => {
    const built = build();
    if (!built.ok) throw new Error(built.code);
    expect(configOf(built.notebook)).toMatchObject({ uploadsPath: '/api/models/artifacts/uploads', chunkedUploadBytes: 90_000_000 });
    const code = NOTEBOOK_CELLS_AFTER_CONFIG.flatMap((c) => c.lines).join('\n');
    expect(code).toContain('if any(os.path.getsize(p) > CONFIG["chunkedUploadBytes"] for p in paths):');
    expect(code).toContain('api("POST", CONFIG["uploadsPath"], json={"format": format_id, "files": files})');
    expect(code).toContain('handle.read(session["partSize"])');
    expect(code).toContain('api("PUT", upload_path + "/parts/" + str(number), params={"path": os.path.basename(p)}, data=chunk,');
    expect(code).toContain('api("POST", upload_path + "/complete")');
    expect(code).toContain('api("DELETE", upload_path)');
    // The small path is unchanged: a multipart POST of the files.
    expect(code).toContain('api("POST", CONFIG["artifactsPath"], data={"format": format_id}, files=handles)');
  });

  it('keeps only known export formats, each once', () => {
    const built = build({}, ['onnx', 'zip', 'gguf', 'onnx']);
    if (!built.ok) throw new Error(built.code);
    expect(configOf(built.notebook).outputs).toEqual(['gguf', 'onnx']);
  });

  it('a CPT job writes the merged safetensors primary', () => {
    const built = build({ method: 'cpt' });
    if (!built.ok) throw new Error(built.code);
    expect(configOf(built.notebook)).toMatchObject({ method: 'cpt', primaryFormat: 'safetensors' });
  });

  it('no token leak: the token appears ONCE, in the config cell, and no line prints it', () => {
    const built = build();
    if (!built.ok) throw new Error(built.code);
    const serialised = JSON.stringify(built.notebook);
    expect(serialised.split(TOKEN).length - 1).toBe(1);
    for (const cell of cellsOf(built.notebook)) {
      if (cell.id !== 'bf-config') expect(textOf(cell)).not.toContain(TOKEN);
      for (const line of cell.source) {
        if (/print\(/.test(line)) {
          expect(line).not.toMatch(/jobToken|Authorization|SESSION\.headers|CONFIG\)/);
        }
      }
    }
    // The token is sent as a header, never in a URL a log or an error message would echo.
    const code = cellsOf(built.notebook).map(textOf).join('\n');
    expect(code).toContain('SESSION.headers["Authorization"] = "Bearer " + CONFIG["jobToken"]');
    expect(code).not.toMatch(/token=/);
    // The metadata names the job and trace, not the token.
    expect(JSON.stringify(built.notebook.metadata)).not.toContain(TOKEN);
  });

  it('a hostile value cannot break out of the config document', () => {
    const job = notebookJob();
    const built = buildTrainingNotebook({ apiBase: 'https://x.test/"); import os; os.system("rm -rf /', job, jobToken: 'a"b\nc', outputs: [] });
    if (!built.ok) throw new Error(built.code);
    const configLines = cellsOf(built.notebook).find((c) => c.id === 'bf-config')!.source;
    expect(configLines).toHaveLength(3);
    expect(configOf(built.notebook)).toMatchObject({ jobToken: 'a"b\nc' });
  });

  it('the template uses double-quoted Python only and posts the metric names the API reads', () => {
    const code = NOTEBOOK_CELLS_AFTER_CONFIG.flatMap((c) => c.lines).join('\n');
    expect(code).not.toContain("'");
    for (const key of ['wallMs', 'tokensPerSec', 'peakMemoryBytes', 'finalLoss', 'device', 'steps', 'tokens', 'cancelled']) expect(code).toContain(`"${key}"`);
    for (const key of ['exact', 'rougeL', 'perplexity', 'latencyP50Ms', 'latencyP95Ms']) expect(code).toContain(`"${key}"`);
    expect(code).toContain('torch.cuda.max_memory_allocated()');
    expect(code).toContain('convert_hf_to_gguf.py');
    expect(code).toContain('"optimum-cli", "export", "onnx"');
  });

  it.each([
    [{ executor: 'browser-webgpu' as const }, 'not_notebook_job'],
    [{ status: 'completed' }, 'job_finished'],
    [{ datasetId: null }, 'no_dataset'],
    [{ traceId: null }, 'no_trace'],
    [{ baseModel: 'evermind-tiny' }, 'no_hf_base'],
  ])('refuses %o with %s', (overrides, code) => {
    expect(build(overrides)).toMatchObject({ ok: false, code });
  });
});
