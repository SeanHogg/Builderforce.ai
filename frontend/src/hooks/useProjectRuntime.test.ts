/** The workspace's processes and files on the page's one runtime, by the real lease: what happens when another run takes it. */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

interface FakeProcess { kill(): void; exit(code: number): void; wait(): Promise<number>; combinedOutput: ReadableStream<string> }
const box = vi.hoisted(() => ({ processes: [] as unknown[], listening: null as null | ((server: { url: string }) => void), writeFile: vi.fn() }));
const started = () => box.processes.at(-1) as FakeProcess;

function fakeProcess(): FakeProcess {
  let exit!: (code: number) => void;
  const ended = new Promise<number>((resolve) => { exit = resolve; });
  return { kill: () => exit(143), exit, wait: () => ended, combinedOutput: new ReadableStream<string>({ start: (stream) => stream.close() }) };
}

vi.mock('@seanhogg/builderforce-webcontainers', () => ({
  previewOriginTemplate: (template: string) => () => template,
  startPreviewRuntime: async () => ({
    url: 'https://preview.builderforce.ai/__bfwc/abc/',
    fs: { list: () => [], rm: () => undefined, writeFile: box.writeFile },
    writeTree: () => undefined,
    onError: () => () => undefined,
    onPreviewConsole: () => () => undefined,
    onCspViolation: () => () => undefined,
    listProcesses: () => [],
    run: () => { const process = fakeProcess(); box.processes.push(process); return process; },
    onServerListening: (listener: (server: { url: string }) => void) => { box.listening = listener; return () => { box.listening = null; }; },
  }),
}));

const { useProjectRuntime } = await import('./useProjectRuntime');
const { bootSharedPreviewRuntime, releaseSharedPreviewRuntime, sharedPreviewRuntimeOwner } = await import('@/lib/browserRuntime/previewRuntime');
const { RuntimeTaken } = await import('@/lib/browserRuntime/runtimeErrors');

const OTHER = { id: 'other-run' };
const takenByOther = () => act(async () => { await bootSharedPreviewRuntime(OTHER); });

async function mounted() {
  const { result } = renderHook(() => useProjectRuntime('7'));
  await act(() => result.current.mountFiles({ 'package.json': '{}' }));
  return result;
}

beforeEach(() => {
  releaseSharedPreviewRuntime(OTHER.id);
  box.processes.length = 0;
  box.writeFile.mockClear();
});

describe('a runtime another run takes', () => {
  it('regression: a dev server ended before it was ready says the runtime was taken, not that the app failed', async () => {
    const result = await mounted();
    const starting = result.current.startDevServer();
    const refused = expect(starting).rejects.toBeInstanceOf(RuntimeTaken);
    await vi.waitFor(() => expect(box.processes).toHaveLength(1));
    await takenByOther();
    await refused;
  });

  it('regression: an install ended with it is no failed install', async () => {
    const result = await mounted();
    const refused = expect(result.current.runCommandAndWait('npm', ['install'])).rejects.toBeInstanceOf(RuntimeTaken);
    await vi.waitFor(() => expect(box.processes).toHaveLength(1));
    await takenByOther();
    await refused;
  });

  it('regression: neither the next step of a run nor an edit takes the runtime back', async () => {
    const result = await mounted();
    await takenByOther();
    await expect(result.current.startDevServer()).rejects.toBeInstanceOf(RuntimeTaken);
    await act(() => result.current.writeFile('index.html', '<p/>'));
    expect(box.writeFile).not.toHaveBeenCalled();
    expect(sharedPreviewRuntimeOwner()).toBe(OTHER.id);
  });
});

it('a dev server that fails by itself still rejects with its output, and a command answers its exit code', async () => {
  const result = await mounted();
  const starting = expect(result.current.startDevServer()).rejects.toThrow('Dev server exited with code 1');
  await vi.waitFor(() => expect(box.processes).toHaveLength(1));
  started().exit(1);
  await starting;
  const command = result.current.runCommandAndWait('npm', ['install']);
  await vi.waitFor(() => expect(box.processes).toHaveLength(2));
  started().exit(3);
  expect(await command).toBe(3);
});

it('a dev server that listens answers its address, and edits reach it', async () => {
  const result = await mounted();
  const starting = result.current.startDevServer();
  await vi.waitFor(() => expect(box.listening).not.toBeNull());
  act(() => box.listening!({ url: 'https://preview/' }));
  expect(await starting).toBe('https://preview/');
  await act(() => result.current.writeFile('index.html', '<p/>'));
  expect(box.writeFile).toHaveBeenCalledWith('index.html', '<p/>');
});
