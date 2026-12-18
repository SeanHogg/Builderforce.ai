import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NotebookKernelReply, NotebookKernelRequest } from '@builderforce/creation-canvas-contract';
import { registerCanvasHost, type CanvasHost } from './canvasHost';
import { browserWorkerKernel, NOTEBOOK_WORKER_URL, runNotebookCell, type NotebookKernel } from './canvasNotebook';

/** UX-G019: the kernel is a PORT — the web's Worker by default, a host's kernel when one is registered. */

const frame = { columns: ['x'], rows: [{ x: 1 }, { x: 2 }] } as never;

function hostWith(kernel: NotebookKernel): CanvasHost {
  return { surface: 'vscode', actions: [], openFile: () => undefined, navigate: () => undefined, webOrigin: 'https://builderforce.ai', notebookKernel: kernel };
}

/** A kernel that answers each cell with `reply` and records what it was asked. */
function scriptedKernel(reply: NotebookKernelReply | Error) {
  const calls: Array<{ request: NotebookKernelRequest; timeoutMs: number }> = [];
  const kernel: NotebookKernel = {
    run: async (request, timeoutMs) => {
      calls.push({ request, timeoutMs });
      if (reply instanceof Error) throw reply;
      return reply;
    },
  };
  return { kernel, calls };
}

/** A Worker that must never be constructed while a host kernel is registered. */
class ForbiddenWorker {
  constructor() { throw new Error('the page Worker was started'); }
}

/** A Worker that records its URL and answers with `reply`. */
class RecordingWorker {
  static urls: string[] = [];
  static terminated = 0;
  static reply: unknown = { ok: true, result: 7, runtimeMs: 1 };
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  constructor(url: string) { RecordingWorker.urls.push(url); }
  postMessage() { queueMicrotask(() => this.onmessage?.({ data: RecordingWorker.reply })); }
  terminate() { RecordingWorker.terminated += 1; }
}

/** A Worker that never answers. */
class SilentWorker {
  static terminated = 0;
  onmessage: unknown = null;
  onerror: unknown = null;
  postMessage() {}
  terminate() { SilentWorker.terminated += 1; }
}

afterEach(() => {
  registerCanvasHost(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  RecordingWorker.urls = [];
  RecordingWorker.terminated = 0;
  SilentWorker.terminated = 0;
});

describe('notebook kernel port', () => {
  it('regression: a registered host kernel runs the cell instead of a page Worker, with the same request', async () => {
    vi.stubGlobal('Worker', ForbiddenWorker);
    const { kernel, calls } = scriptedKernel({ ok: true, result: 2, runtimeMs: 3 });
    registerCanvasHost(hostWith(kernel));
    const output = await runNotebookCell({ id: 'c1', source: 'df.rows.length' }, frame, 'js', 1_234);
    expect(output).toMatchObject({ cellId: 'c1', kind: 'value', value: 2, preview: '2', runtimeMs: 3 });
    expect(calls).toEqual([{ request: { source: 'df.rows.length', frame: { columns: ['x'], rows: [{ x: 1 }, { x: 2 }] } }, timeoutMs: 1_234 }]);
  });

  it('regression: a host kernel works where the page has no Worker at all (the VS Code webview)', async () => {
    vi.stubGlobal('Worker', undefined);
    registerCanvasHost(hostWith(scriptedKernel({ ok: true, result: 1, runtimeMs: 0 }).kernel));
    await expect(runNotebookCell({ id: 'c', source: '1' }, frame)).resolves.toMatchObject({ kind: 'value', value: 1 });
  });

  it('regression: a host kernel\'s table, error and timeout replies render as the web kernel\'s do', async () => {
    registerCanvasHost(hostWith(scriptedKernel({ ok: true, result: { columns: ['n'], rows: [{ n: 1 }] }, runtimeMs: 1 }).kernel));
    await expect(runNotebookCell({ id: 't', source: 't' }, frame)).resolves.toMatchObject({ kind: 'table', table: { columns: ['n'], rows: [{ n: 1 }] } });
    registerCanvasHost(hostWith(scriptedKernel({ ok: false, error: 'boom', runtimeMs: 2 }).kernel));
    await expect(runNotebookCell({ id: 'e', source: 'e' }, frame)).resolves.toMatchObject({ kind: 'error', error: 'boom', preview: 'boom', runtimeMs: 2 });
    registerCanvasHost(hostWith(scriptedKernel({ ok: false, timedOut: true, runtimeMs: 50 }).kernel));
    await expect(runNotebookCell({ id: 'l', source: 'while (true) {}' }, frame, 'js', 50))
      .resolves.toMatchObject({ kind: 'error', preview: 'Cell stopped after 50 ms.', runtimeMs: 50 });
  });

  it('regression: a host kernel that rejects becomes an error cell, never a rejected run', async () => {
    registerCanvasHost(hostWith(scriptedKernel(new Error('webview closed')).kernel));
    await expect(runNotebookCell({ id: 'x', source: '1' }, frame)).resolves.toMatchObject({ kind: 'error', error: 'webview closed' });
  });

  it('regression: the web default is unchanged — no host means the same-origin Worker URL', async () => {
    vi.stubGlobal('Worker', RecordingWorker);
    const output = await runNotebookCell({ id: 'w', source: '7' }, frame);
    expect(RecordingWorker.urls).toEqual([NOTEBOOK_WORKER_URL]);
    expect(RecordingWorker.terminated).toBe(1);
    expect(output).toMatchObject({ kind: 'value', value: 7 });
  });

  it('regression: the browser kernel terminates its Worker at the budget and reports timedOut', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', SilentWorker);
    const pending = browserWorkerKernel()!.run({ source: 'while (true) {}', frame: { columns: [], rows: [] } }, 100);
    await vi.advanceTimersByTimeAsync(100);
    await expect(pending).resolves.toEqual({ ok: false, timedOut: true, runtimeMs: 100 });
    expect(SilentWorker.terminated).toBe(1);
  });

  it('browserWorkerKernel is null where there is no Worker', () => {
    vi.stubGlobal('Worker', undefined);
    expect(browserWorkerKernel()).toBeNull();
  });
});
