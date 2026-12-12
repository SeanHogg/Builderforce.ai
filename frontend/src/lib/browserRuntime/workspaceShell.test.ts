import { describe, expect, it, vi } from 'vitest';
import type { PreviewRuntime, SnapshotStore } from '@seanhogg/builderforce-webcontainers';
import { runShellConformance, shellConformanceCommands } from '@builderforce/agent-tools/shell-conformance';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import { createWorkspaceShell, isInstallCommand, MAX_COMMAND_OUTPUT_CHARS, type WorkspaceShellResult } from './workspaceShell';
import { installSnapshotKey } from './installSnapshots';
import { enComposerTranslate } from '@/lib/brain/composerCommands/enComposerTranslate.test-util';
import { webScanText } from '@/lib/brain/composerCommands/webWorkspaceCommandText';
import { SCAN_FORMATTER_PATH } from '@/lib/workspace/workspaceEslint';
import { workspaceScanExecutor, writeScanFormatter } from '@/lib/workspace/workspaceScan';

/** A store whose `list()` names files WITHOUT content, the way the durable one does. */
function memoryStore(initial: Record<string, string>) {
  const files = new Map(Object.entries(initial));
  const store: WorkspaceFileStore = {
    id: 7,
    kind: 'server',
    list: async () => [...files.keys()].map((path) => ({ path, content: '', type: 'file' as const })),
    read: async (path) => {
      const content = files.get(path);
      if (content === undefined) throw new Error(`File not found: ${path}`);
      return content;
    },
    write: vi.fn(async (path: string, content: string) => { files.set(path, content); }),
    remove: vi.fn(async (path: string) => { files.delete(path); }),
    search: async () => ({ matches: [], truncated: false }),
  };
  return { store, files };
}

type Behaviour = (fs: Map<string, string | Uint8Array>, emit: (text: string) => void, command: string) => number | 'hang';

/** Just enough of the runtime: a flat fs keyed `/path`, `writeTree`, and a scripted `run`. */
function fakeRuntime(behaviour: Behaviour, initialFs: Record<string, string> = {}, supportsTreeKill = false) {
  const fs = new Map<string, string | Uint8Array>(Object.entries(initialFs));
  const spawned: Array<{ command: string; args: string[] }> = [];
  const kill = vi.fn();
  const killTree = vi.fn();
  const runtime = {
    fs: {
      list: () => [...fs.keys()].sort(),
      readFile: (path: string) => fs.get(path),
      rm: (path: string) => { fs.delete(path); },
    },
    writeTree: (files: Record<string, string>) => {
      for (const [path, content] of Object.entries(files)) fs.set(`/${path}`, content);
    },
    // The snapshot pair: a restore lands a marker package, an export is a fixed byte string.
    exportZip: vi.fn(() => new Uint8Array([7])),
    importZip: vi.fn(() => { fs.set('/node_modules/restored/index.js', 'r'); }),
    run: (command: string, args: string[]) => {
      spawned.push({ command, args });
      let push!: (text: string) => void;
      let close!: () => void;
      const output = new ReadableStream<string>({
        start(controller) {
          push = (text) => controller.enqueue(text);
          close = () => controller.close();
        },
      });
      let finish!: (code: number) => void;
      const exit = new Promise<number>((resolve) => { finish = (code) => { close(); resolve(code); }; });
      const outcome = behaviour(fs, push, args[1] ?? '');
      if (outcome !== 'hang') queueMicrotask(() => finish(outcome));
      return {
        pid: 1000, combinedOutput: output, stdin: new WritableStream<string>(), wait: () => exit,
        kill: () => { kill(); finish(143); },
        killTree: supportsTreeKill ? () => {
          killTree();
          if (outcome === 'hang') finish(143);
        } : undefined,
        resizeTerminal: () => {},
      };
    },
  };
  return { runtime: runtime as unknown as PreviewRuntime, fs, spawned, kill, killTree };
}

const run = (shell: ReturnType<typeof createWorkspaceShell>, command: string) => shell.run(command) as Promise<WorkspaceShellResult>;

describe('the runtime holds the /scan formatter whatever the mount state', () => {
  const REPORT = '{"total":0,"fixable":false,"files":[]}';
  const formatterAt = `/${SCAN_FORMATTER_PATH}`;
  /** A runtime whose ESLint fails unless the shared formatter is in its fs, and that can write a file into it. */
  const eslintRuntime = () => {
    const fake = fakeRuntime((fs, emit, command) => {
      if (command.includes('hold-the-mount')) return 'hang';
      if (!command.includes('eslint.js')) return 0;
      if (!fs.has(formatterAt)) { emit('Error: the formatter is missing'); return 2; }
      emit(REPORT);
      return 0;
    });
    (fake.runtime.fs as unknown as { writeFile: (path: string, content: string) => void }).writeFile = (path, content) => { fake.fs.set(path, content); };
    return fake;
  };

  it('prepare runs before every command, on a fresh mount and on one another command holds', async () => {
    const fake = eslintRuntime();
    const prepare = vi.fn();
    const shell = createWorkspaceShell(memoryStore({}).store, { boot: async () => fake.runtime, prepare });
    await run(shell, 'echo one');
    expect(prepare).toHaveBeenCalledTimes(1);
    const held = await shell.start!('hold-the-mount');
    await run(shell, 'echo two');
    expect(prepare).toHaveBeenCalledTimes(3);
    expect(prepare).toHaveBeenLastCalledWith(fake.runtime);
    if (held.ok && held.id !== undefined) await shell.kill!(held.id);
  });

  it('regression: /scan works while another command holds the workspace mount, and the formatter is never saved to the workspace', async () => {
    const fake = eslintRuntime();
    const { store } = memoryStore({ 'eslint.config.js': '' });
    const shell = createWorkspaceShell(store, { boot: async () => fake.runtime, prepare: writeScanFormatter });
    const held = await shell.start!('hold-the-mount');
    const text = webScanText(enComposerTranslate);
    const reply = await workspaceScanExecutor({ store, name: 'My app', text, fix: false, shell: async () => shell })({});
    if (reply.kind !== 'text') throw new Error('expected a text reply');
    expect(reply.lines[0]).toBe(text.eslintFindings(0, 0));
    expect(fake.fs.has(formatterAt)).toBe(true);
    expect(store.write).not.toHaveBeenCalledWith(SCAN_FORMATTER_PATH, expect.anything());
    if (held.ok && held.id !== undefined) await shell.kill!(held.id);
  });
});

runShellConformance('browser workspace', () => {
  const fake = fakeRuntime((_fs, emit, command) => {
    if (command === shellConformanceCommands.long) return 'hang';
    if (command === shellConformanceCommands.failure) return 7;
    if (command === shellConformanceCommands.large) emit('conformance-head\n' + 'x'.repeat(300_000) + '\nconformance-tail');
    if (command === shellConformanceCommands.success) emit('conformance-ok\n');
    return 0;
  });
  return createWorkspaceShell(memoryStore({}).store, { boot: async () => fake.runtime });
});

describe('createWorkspaceShell', () => {
  it('runs another command in the active workspace without remounting behind a background job', async () => {
    const child = fakeRuntime((_fs, emit, command) => {
      if (command === 'npm run dev') return 'hang';
      emit('built');
      return 0;
    });
    const { store } = memoryStore({ 'app.js': 'app' });
    const shell = createWorkspaceShell(store, { boot: async () => child.runtime });
    const started = await shell.start!('npm run dev');
    await vi.waitFor(() => expect(child.spawned).toHaveLength(1));

    const otherStore = { ...memoryStore({ 'other.js': 'other' }).store, id: 8 };
    const other = createWorkspaceShell(otherStore, { boot: async () => child.runtime });
    try {
      expect(await shell.run('npm run build')).toMatchObject({ ok: true, stdout: 'built' });
      expect(await other.run('npm run build')).toMatchObject({ ok: false, code: 'refused' });
      expect(child.fs.get('/app.js')).toBe('app');
      expect(child.fs.has('/other.js')).toBe(false);
    } finally {
      await shell.kill!(started.id!);
    }
  });

  it('polls a background command without stopping it, then stops it through the process port', async () => {
    const { store } = memoryStore({});
    const child = fakeRuntime((_fs, emit) => { emit('server ready'); return 'hang'; });
    const shell = createWorkspaceShell(store, { boot: async () => child.runtime });
    const started = await shell.start!('npm run dev');
    expect(started.ok).toBe(true);
    await vi.waitFor(async () => expect(await shell.poll!(started.id!)).toMatchObject({ status: 'running', output: 'server ready' }));
    const cancelled = new AbortController();
    cancelled.abort();
    expect(await shell.poll!(started.id!, { waitMs: 10, signal: cancelled.signal })).toMatchObject({ status: 'running' });
    expect(child.kill).not.toHaveBeenCalled();
    expect(await shell.kill!(started.id!)).toMatchObject({ ok: false, status: 'killed', exitCode: 143 });
    expect(child.kill).toHaveBeenCalledOnce();
  });

  it.each(['running', 'exited'] as const)('stops the process tree for a %s job', async (status) => {
    const child = fakeRuntime((_fs, emit) => {
      emit('server ready');
      return status === 'running' ? 'hang' : 0;
    }, {}, true);
    const shell = createWorkspaceShell(memoryStore({}).store, { boot: async () => child.runtime });
    const { id } = await shell.start!('npm run dev');

    await vi.waitFor(async () => expect(await shell.poll!(id!)).toMatchObject({ status, output: 'server ready' }));
    await shell.kill!(id!);

    expect(child.killTree).toHaveBeenCalledOnce();
    expect(child.kill).not.toHaveBeenCalled();
  });

  it('writes the workspace and runs the line through bfsh -c, returning output and exit code', async () => {
    const { store } = memoryStore({ 'package.json': '{"name":"app"}', 'src/App.jsx': 'export default 1;' });
    const fake = fakeRuntime((fs, emit) => {
      emit(`files: ${[...fs.keys()].join(',')}\n`);
      return 0;
    });
    const result = await run(createWorkspaceShell(store, { boot: async () => fake.runtime }), 'npm test && echo done');
    expect(fake.spawned).toEqual([{ command: 'bfsh', args: ['-c', 'npm test && echo done'] }]);
    expect(result).toMatchObject({ ok: true, exitCode: 0 });
    expect(result.stdout).toContain('/package.json');
    expect(result.stdout).toContain('/src/App.jsx');
    expect(result.changedFiles).toBeUndefined();
  });

  it('reports a failing command as not ok, with its exit code and output', async () => {
    const { store } = memoryStore({ 'a.js': 'x' });
    const fake = fakeRuntime((_fs, emit) => { emit('error TS2304: Cannot find name'); return 2; });
    const result = await run(createWorkspaceShell(store, { boot: async () => fake.runtime }), 'npx tsc --noEmit');
    expect(result).toMatchObject({ ok: false, exitCode: 2, error: 'Exited with code 2.' });
    expect(result.stdout).toContain('TS2304');
  });

  it('saves back a changed and a new file, removes a deleted one, and ignores node_modules', async () => {
    const { store, files } = memoryStore({ 'package.json': '{"name":"app"}', 'src/old.js': 'old', 'src/keep.js': 'keep' });
    const fake = fakeRuntime((fs) => {
      fs.set('/package.json', '{"name":"app","dependencies":{"zod":"^3.0.0"}}');
      fs.set('/src/new.js', 'export const n = 1;');
      fs.delete('/src/old.js');
      fs.set('/node_modules/zod/index.js', 'module.exports = {}');
      fs.set('/dist/index.html', '<html></html>');
      return 0;
    });
    const onFilesChanged = vi.fn();
    const result = await run(createWorkspaceShell(store, { boot: async () => fake.runtime, onFilesChanged, snapshots: null }), 'npm install zod');
    expect(result.changedFiles?.sort()).toEqual(['package.json', 'src/new.js']);
    expect(result.removedFiles).toEqual(['src/old.js']);
    expect(files.get('package.json')).toContain('zod');
    expect(files.get('src/new.js')).toBe('export const n = 1;');
    expect(files.has('src/old.js')).toBe(false);
    expect(files.get('src/keep.js')).toBe('keep');
    expect([...files.keys()].some((path) => path.startsWith('node_modules/') || path.startsWith('dist/'))).toBe(false);
    expect(onFilesChanged).toHaveBeenCalledWith(7, expect.arrayContaining(['package.json', 'src/new.js', 'src/old.js']));
  });

  it('keeps installed node_modules across runs but replaces the previous project files', async () => {
    const { store } = memoryStore({ 'a.js': 'a' });
    const fake = fakeRuntime(() => 0);
    await run(createWorkspaceShell(store, { boot: async () => fake.runtime }), 'ls');
    fake.fs.set('/node_modules/react/index.js', 'r');
    fake.fs.set('/stale-from-another-project.js', 's');
    await run(createWorkspaceShell(store, { boot: async () => fake.runtime }), 'ls');
    expect(fake.fs.has('/node_modules/react/index.js')).toBe(true);
    expect(fake.fs.has('/stale-from-another-project.js')).toBe(false);
    expect(fake.fs.get('/a.js')).toBe('a');
    const other = { ...store, id: 888 };
    await run(createWorkspaceShell(other, { boot: async () => fake.runtime }), 'ls');
    expect(fake.fs.has('/node_modules/react/index.js')).toBe(false);
  });

  it('does not save binary or oversized output, and says so', async () => {
    const { store, files } = memoryStore({ 'a.js': 'a' });
    const fake = fakeRuntime((fs) => {
      fs.set('/logo.png', new Uint8Array([137, 80, 78, 71]));
      fs.set('/huge.txt', 'x'.repeat(1_000_001));
      return 0;
    });
    const result = await run(createWorkspaceShell(store, { boot: async () => fake.runtime }), 'node gen.js');
    expect(files.has('logo.png')).toBe(false);
    expect(files.has('huge.txt')).toBe(false);
    expect(result.unsavedFiles?.map((file) => file.path).sort()).toEqual(['huge.txt', 'logo.png']);
  });

  it('keeps only the tail of long output and says it was truncated', async () => {
    const { store } = memoryStore({ 'a.js': 'a' });
    const fake = fakeRuntime((_fs, emit) => {
      emit('HEAD-MARKER\n');
      for (let i = 0; i < 40; i += 1) emit('y'.repeat(1_000));
      emit('\nTAIL-MARKER');
      return 0;
    });
    const result = await run(createWorkspaceShell(store, { boot: async () => fake.runtime }), 'npm install');
    expect(result.stdout).toContain('TAIL-MARKER');
    expect(result.stdout).not.toContain('HEAD-MARKER');
    expect(result.stdout).toContain('truncated');
    expect(result.stdout!.length).toBeLessThan(MAX_COMMAND_OUTPUT_CHARS + 200);
  });

  it('answers a runtime that cannot boot with ok:false, never a throw', async () => {
    const { store } = memoryStore({ 'a.js': 'a' });
    const result = await run(createWorkspaceShell(store, { boot: async () => { throw new Error('service workers are disabled'); } }), 'npm test');
    expect(result).toEqual({ ok: false, error: 'The in-browser runtime is unavailable: service workers are disabled' });
  });

  it('kills a command that outlives the timeout and reports it', async () => {
    const { store } = memoryStore({ 'a.js': 'a' });
    const fake = fakeRuntime((_fs, emit) => { emit('VITE ready'); return 'hang'; });
    const result = await run(createWorkspaceShell(store, { boot: async () => fake.runtime, timeoutMs: 20 }), 'npm run dev');
    expect(fake.kill).toHaveBeenCalled();
    expect(result).toMatchObject({ ok: false, timedOut: true, exitCode: 143 });
    expect(result.error).toContain('Timed out');
    expect(result.stdout).toContain('VITE ready');
  });

  it('runs one command at a time on the page', async () => {
    const { store } = memoryStore({ 'a.js': 'a' });
    let running = 0;
    let overlapped = false;
    const fake = fakeRuntime(() => {
      running += 1;
      if (running > 1) overlapped = true;
      return 'hang';
    });
    // Each command ends at the timeout; a second spawn before the first exit would overlap.
    const shell = createWorkspaceShell(store, {
      boot: async () => {
        running = 0;
        return fake.runtime;
      },
      timeoutMs: 10,
    });
    await Promise.all([run(shell, 'one'), run(shell, 'two')]);
    expect(fake.spawned.map((entry) => entry.args[1])).toEqual(['one', 'two']);
    expect(overlapped).toBe(false);
  });
});

/** An in-memory snapshot store with the package's contract. */
function snapshotStore(initial: Record<string, Uint8Array> = {}) {
  const rows = new Map(Object.entries(initial));
  const store: SnapshotStore = {
    load: vi.fn(async (key: string) => rows.get(key)),
    save: vi.fn(async (key: string, zip: Uint8Array) => { rows.set(key, zip); return true; }),
    remove: async (key: string) => { rows.delete(key); },
    keys: async () => [...rows.keys()],
  };
  return { store, rows };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('install snapshots in the shell', () => {
  it('recognises install commands, and only those', () => {
    for (const line of ['npm install', 'npm i zod', 'npm ci', '  pnpm add react', 'yarn install --frozen-lockfile', 'npm install && npm test']) {
      expect(isInstallCommand(line)).toBe(true);
    }
    for (const line of ['npm test', 'npm run build', 'npx tsc --noEmit', 'npm installer', 'echo npm install']) {
      expect(isInstallCommand(line)).toBe(false);
    }
  });

  it('restores the packages this browser kept before an install, and saves the result under the manifest it left', async () => {
    const manifest = '{"name":"app"}';
    const { store } = memoryStore({ 'package.json': manifest });
    const before = installSnapshotKey(7, { 'package.json': manifest })!;
    const snapshots = snapshotStore({ [before]: new Uint8Array([1]) });
    const fake = fakeRuntime((fs) => {
      // Ran over the restored tree; `npm install zod` rewrites the manifest.
      expect(fs.has('/node_modules/restored/index.js')).toBe(true);
      fs.set('/package.json', '{"name":"app","dependencies":{"zod":"^3.0.0"}}');
      return 0;
    });

    const result = await run(createWorkspaceShell(store, { boot: async () => fake.runtime, snapshots: snapshots.store }), 'npm install zod');
    expect(result.ok).toBe(true);
    expect(snapshots.store.load).toHaveBeenCalledWith(before);
    await settle();
    const after = installSnapshotKey(7, { 'package.json': '{"name":"app","dependencies":{"zod":"^3.0.0"}}' })!;
    expect(snapshots.rows.get(after)).toEqual(new Uint8Array([7]));
  });

  it('does not restore over packages already installed, and saves nothing after a failed install', async () => {
    const { store } = memoryStore({ 'package.json': '{"name":"app"}' });
    const snapshots = snapshotStore();
    const fake = fakeRuntime(() => 1);
    await run(createWorkspaceShell(store, { boot: async () => fake.runtime, snapshots: null }), 'ls');
    fake.fs.set('/node_modules/react/index.js', 'r');
    const result = await run(createWorkspaceShell(store, { boot: async () => fake.runtime, snapshots: snapshots.store }), 'npm install');
    expect(result.ok).toBe(false);
    await settle();
    expect(snapshots.store.load).not.toHaveBeenCalled();
    expect(snapshots.store.save).not.toHaveBeenCalled();
  });

  it('runs a non-install command over the packages this browser kept, and saves nothing for it', async () => {
    const manifest = '{"name":"app"}';
    const { store } = memoryStore({ 'package.json': manifest });
    const key = installSnapshotKey(7, { 'package.json': manifest })!;
    const snapshots = snapshotStore({ [key]: new Uint8Array([1]) });
    const fake = fakeRuntime((fs) => (fs.has('/node_modules/restored/index.js') ? 0 : 127));
    const result = await run(createWorkspaceShell(store, { boot: async () => fake.runtime, snapshots: snapshots.store }), 'npm run build');
    expect(result.ok).toBe(true);
    expect(snapshots.store.load).toHaveBeenCalledWith(key);
    await settle();
    expect(snapshots.store.save).not.toHaveBeenCalled();
  });

  it('tells the model to install first when a command is not found and nothing is installed', async () => {
    const { store } = memoryStore({ 'package.json': '{"name":"app"}' });
    const fake = fakeRuntime(() => 127);
    const result = await run(createWorkspaceShell(store, { boot: async () => fake.runtime, snapshots: snapshotStore().store }), 'npm run build');
    expect(result.ok).toBe(false);
    expect(result.error).toBe('Exited with code 127. No dependencies are installed — run npm install first, then retry.');
  });
});
