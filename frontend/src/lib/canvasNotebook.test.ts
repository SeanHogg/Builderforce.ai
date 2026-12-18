import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NOTEBOOK_WORKER_URL, runNotebookCell } from './canvasNotebook';

const workerSource = readFileSync(resolve(__dirname, `../../public${NOTEBOOK_WORKER_URL}`), 'utf8');

interface WorkerScope {
  fetch?: unknown;
  XMLHttpRequest?: unknown;
  importScripts?: unknown;
  onmessage?: (event: { data: unknown }) => void;
  postMessage: (data: unknown) => void;
}

/** Runs the real worker file against a stand-in global scope. */
function loadWorker(postMessage: (data: unknown) => void): WorkerScope {
  const scope: WorkerScope = { fetch: () => undefined, XMLHttpRequest: class {}, importScripts: () => undefined, postMessage };
  new Function('self', workerSource)(scope);
  return scope;
}

/** A `Worker` that runs the real kernel file in-process, so caller and worker are tested together. */
class InProcessWorker {
  static urls: string[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  private readonly scope: WorkerScope;
  constructor(url: string) {
    InProcessWorker.urls.push(url);
    this.scope = loadWorker((data) => queueMicrotask(() => this.onmessage?.({ data })));
  }
  postMessage(data: unknown) {
    queueMicrotask(() => this.scope.onmessage?.({ data: structuredClone(data) }));
  }
  terminate() {}
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  InProcessWorker.urls = [];
});

const frame = { columns: ['x'], rows: [{ x: 1 }, { x: '2' }, { x: 'n/a' }] } as never;

describe('canvas notebook kernel', () => {
  it('regression: creates its Worker from the same-origin script URL, not a blob (SEC-G019)', async () => {
    vi.stubGlobal('Worker', InProcessWorker);
    const createObjectURL = vi.spyOn(URL, 'createObjectURL');
    const output = await runNotebookCell({ id: 'c1', source: 'df.nums("x").length' }, frame);
    expect(InProcessWorker.urls).toEqual([NOTEBOOK_WORKER_URL]);
    expect(NOTEBOOK_WORKER_URL).toMatch(/^\/[^/]/);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(output).toMatchObject({ cellId: 'c1', kind: 'value', value: 2, preview: '2' });
  });

  it('regression: the worker file keeps the message protocol — table, error and statement cells', async () => {
    vi.stubGlobal('Worker', InProcessWorker);
    const table = await runNotebookCell({ id: 't', source: '({ columns: ["n"], rows: [{ n: stats.mean(df.nums("x")) }] })' }, frame);
    expect(table).toMatchObject({ kind: 'table', table: { columns: ['n'], rows: [{ n: 1.5 }] } });
    const failed = await runNotebookCell({ id: 'e', source: 'throw new Error("boom")' }, frame);
    expect(failed).toMatchObject({ kind: 'error', error: 'boom' });
    const statements = await runNotebookCell({ id: 's', source: 'for (const r of df.rows) {}' }, frame);
    expect(statements).toMatchObject({ kind: 'value', preview: 'undefined' });
  });

  it('regression: the worker deletes its network globals before any cell runs', () => {
    const posted: unknown[] = [];
    const scope = loadWorker((data) => posted.push(data));
    expect(scope.fetch).toBeUndefined();
    expect(scope.XMLHttpRequest).toBeUndefined();
    expect(scope.importScripts).toBeUndefined();
    scope.onmessage?.({ data: { source: '1 + 1', frame: { columns: [], rows: [] } } });
    expect(posted[0]).toMatchObject({ ok: true, result: 2 });
  });

  it('regression: reports no kernel when the environment has no Worker', async () => {
    vi.stubGlobal('Worker', undefined);
    const output = await runNotebookCell({ id: 'c', source: '1' }, frame);
    expect(output).toMatchObject({ kind: 'error', error: 'No kernel available in this environment.' });
  });
});
