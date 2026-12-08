import { describe, expect, it, vi } from 'vitest';
import {
  appModalityFor,
  hasCodeWorkspace,
  resolveCanvasBuild,
  searchWorkspaceFiles,
  summarizeWorkspace,
  workspacePathArg,
  CANVAS_BUILD_TOOL_NAMES,
  CANVAS_BUILD_WORKSPACE_WRITE_TOOLS,
  canvasBuildActions,
  MAX_READ_FILES,
  type BoundCanvasBuild,
} from './canvasBuildTools';
import { ACCOUNT_REQUIRED_CANVAS_TOOLS, GUEST_SAFE_CANVAS_TOOLS } from '@builderforce/creation-canvas-contract';
import { localFileStore, seedLocalWorkspace } from './workspace/localFileStore';
import { serverFileStore } from './workspace/workspaceFileStore';

const build = (objectId: string, title: string): BoundCanvasBuild => ({
  objectId,
  title,
  modality: 'designer',
  store: serverFileStore(900),
});

describe('resolveCanvasBuild', () => {
  it('points at canvas_create_build when the board has none', () => {
    const result = resolveCanvasBuild([], undefined);
    expect('error' in result && result.error).toContain('canvas_create_build');
  });

  it('needs no objectId when the board has exactly one build', () => {
    const only = build('a', 'Recipe Box');
    expect(resolveCanvasBuild([only], undefined)).toEqual({ build: only });
  });

  it('refuses to guess between several, and names them', () => {
    const result = resolveCanvasBuild([build('a', 'One'), build('b', 'Two')], undefined);
    expect('error' in result && result.error).toContain('a (One)');
    expect('error' in result && result.error).toContain('b (Two)');
  });

  it('honours an explicit objectId, and reports an unknown one', () => {
    const builds = [build('a', 'One'), build('b', 'Two')];
    expect(resolveCanvasBuild(builds, 'b')).toEqual({ build: builds[1] });
    expect('error' in resolveCanvasBuild(builds, 'zzz')).toBe(true);
  });
});

describe('canvas_create_build starter kits', () => {
  it.each(['designer', 'mobile', 'webmobile', 'evermind', 'finetune', 'voice'] as const)('provisions the selected %s project on an account board', async modality => {
    const createBuild = vi.fn(async () => ({ ...build('a', 'Project'), modality, store: localFileStore('canvas-modalities') }));
    const action = canvasBuildActions({ builds: () => [], createBuild, durableProjects: true }).find(item => item.name === 'canvas_create_build')!;
    await expect(action.run({ title: 'Project', modality } as never)).resolves.toMatchObject({ ok: true, modality });
    expect(createBuild).toHaveBeenCalledWith({ title: 'Project', modality });
  });

  it('requires an account before provisioning a studio from a local board', async () => {
    const createBuild = vi.fn();
    const action = canvasBuildActions({ builds: () => [], createBuild }).find(item => item.name === 'canvas_create_build')!;
    await expect(action.run({ title: 'Voice', modality: 'voice' } as never)).resolves.toMatchObject({ requiresAccount: true });
    expect(createBuild).not.toHaveBeenCalled();
  });

  it('passes the selected kit to workspace provisioning and refuses mismatched requests before creating anything', async () => {
    const store = localFileStore('canvas-starter-kit');
    const createBuild = vi.fn(async () => ({ ...build('a', 'Store'), store }));
    const action = canvasBuildActions({ builds: () => [], createBuild }).find(item => item.name === 'canvas_create_build')!;
    await expect(action.run({ title: 'Store', modality: 'mobile', kitId: 'react-fastapi' } as never))
      .resolves.toMatchObject({ error: expect.stringContaining('designer') });
    await expect(action.run({ title: 'Store', modality: 'designer', kitId: 'missing' } as never))
      .resolves.toMatchObject({ error: expect.stringContaining('kitId') });
    expect(createBuild).not.toHaveBeenCalled();
    await expect(action.run({ title: 'Store', modality: 'designer', kitId: 'react-fastapi' } as never))
      .resolves.toMatchObject({ ok: true, modality: 'designer' });
    expect(createBuild).toHaveBeenCalledWith({ title: 'Store', modality: 'designer', kitId: 'react-fastapi' });
  });
});

describe('canvas_create_build extras and agent kits', () => {
  const actionFor = (createBuild: ReturnType<typeof vi.fn>) =>
    canvasBuildActions({ builds: () => [], createBuild: createBuild as never }).find(item => item.name === 'canvas_create_build')!;

  it('passes extras through to workspace provisioning next to the kit', async () => {
    const createBuild = vi.fn(async () => ({ ...build('a', 'Store'), store: localFileStore('canvas-extras') }));
    await expect(actionFor(createBuild).run({ title: 'Store', modality: 'designer', kitId: 'react-node', extras: ['growth-workforce'] } as never))
      .resolves.toMatchObject({ ok: true });
    expect(createBuild).toHaveBeenCalledWith({ title: 'Store', modality: 'designer', kitId: 'react-node', extras: ['growth-workforce'] });
  });

  it('refuses an invalid extra, extras without a kit, and extras off the designer modality, before creating anything', async () => {
    const createBuild = vi.fn();
    const action = actionFor(createBuild);
    await expect(action.run({ title: 'S', modality: 'designer', kitId: 'react-node', extras: ['nope'] } as never)).resolves.toMatchObject({ error: expect.stringContaining('extras') });
    await expect(action.run({ title: 'S', modality: 'designer', kitId: 'react-node', extras: 'growth-workforce' } as never)).resolves.toMatchObject({ error: expect.stringContaining('extras') });
    await expect(action.run({ title: 'S', modality: 'designer', extras: ['growth-workforce'] } as never)).resolves.toMatchObject({ error: expect.stringContaining('kitId') });
    await expect(action.run({ title: 'S', modality: 'mobile', kitId: 'react-node', extras: ['growth-workforce'] } as never)).resolves.toMatchObject({ error: expect.stringContaining('designer') });
    expect(createBuild).not.toHaveBeenCalled();
  });

  it('regression: agent kits are offered in kitId, and extras offer the agent teams', () => {
    const properties = (actionFor(vi.fn()).parameters as { properties: Record<string, { enum?: string[]; items?: { enum: string[] }; description: string }> }).properties;
    expect(properties.kitId.enum).toEqual(expect.arrayContaining(['growth-workforce', 'agents']));
    expect(properties.extras.items!.enum).toEqual(expect.arrayContaining(['growth-workforce', 'agents']));
    expect(actionFor(vi.fn()).description).toContain('growth-workforce');
  });

  it('an agent kit is created on the designer modality with no frontend extras', async () => {
    const createBuild = vi.fn(async () => ({ ...build('a', 'Team'), store: localFileStore('canvas-agent-kit') }));
    await expect(actionFor(createBuild).run({ title: 'Team', modality: 'designer', kitId: 'growth-workforce' } as never)).resolves.toMatchObject({ ok: true });
    expect(createBuild).toHaveBeenCalledWith({ title: 'Team', modality: 'designer', kitId: 'growth-workforce' });
  });

  it('regression: a build with an agent team says to let the app run, then launch with start: true; a plain kit does not', async () => {
    const team = vi.fn(async () => ({ ...build('a', 'Team'), store: localFileStore('canvas-agent-next') }));
    const teamResult = await actionFor(team).run({ title: 'Team', modality: 'designer', kitId: 'agents' } as never) as { next: string };
    expect(teamResult.next).toMatch(/run[\s\S]*runtime\.workforce_launch[\s\S]*start: true/);
    const extra = vi.fn(async () => ({ ...build('b', 'Store'), store: localFileStore('canvas-agent-extra-next') }));
    const extraResult = await actionFor(extra).run({ title: 'Store', modality: 'designer', kitId: 'react-node', extras: ['growth-workforce'] } as never) as { next: string };
    expect(extraResult.next).toContain('runtime.workforce_launch');
    const plain = vi.fn(async () => ({ ...build('c', 'Site'), store: localFileStore('canvas-plain-next') }));
    const plainResult = await actionFor(plain).run({ title: 'Site', modality: 'designer', kitId: 'react-node' } as never) as { next: string };
    expect(plainResult.next).not.toContain('runtime.workforce_launch');
  });
});

describe('canvas_edit_build_file', () => {
  /** Seed one file, run the edit action over it, and return the action result plus the file after. */
  const edit = async (id: string, source: string, args: { find: string; replace: string; replaceAll?: boolean }) => {
    await seedLocalWorkspace(id, { 'a.js': source });
    const store = localFileStore(id);
    const actions = canvasBuildActions({
      builds: () => [{ objectId: 'b1', title: 'Local', modality: 'designer', store }],
      createBuild: async () => { throw new Error('unused'); },
    });
    const action = actions.find((candidate) => candidate.name === 'canvas_edit_build_file')!;
    const result = await action.run({ path: 'a.js', ...args } as never) as Record<string, unknown>;
    return { result, next: await store.read('a.js') };
  };

  it('replaces a single occurrence', async () => {
    const { result, next } = await edit('edit-single', 'const a = 1;\nconst b = 2;', { find: 'const b = 2;', replace: 'const b = 3;' });
    expect(result).toMatchObject({ ok: true, replacements: 1 });
    expect(next).toBe('const a = 1;\nconst b = 3;');
  });

  it('tells the model to re-read when the anchor is absent', async () => {
    const { result } = await edit('edit-absent', 'hello', { find: 'goodbye', replace: 'x' });
    expect(String(result.error)).toContain('canvas_read_build_file');
  });

  // The whole point of a surgical edit is that an ambiguous anchor must NOT
  // silently pick the first match — that is how an agent edits the wrong line.
  it('refuses an ambiguous anchor unless replaceAll is explicit', async () => {
    const source = 'x = 1;\nx = 1;';
    const refused = await edit('edit-ambiguous', source, { find: 'x = 1;', replace: 'x = 2;' });
    expect(String(refused.result.error)).toContain('matched 2 times');
    expect(refused.next).toBe(source);

    const all = await edit('edit-all', source, { find: 'x = 1;', replace: 'x = 2;', replaceAll: true });
    expect(all.result).toMatchObject({ ok: true, replacements: 2 });
    expect(all.next).toBe('x = 2;\nx = 2;');
  });

  it('deletes when replace is empty, and rejects an empty anchor', async () => {
    const deleted = await edit('edit-delete', 'keep\ndrop\n', { find: 'drop\n', replace: '' });
    expect(deleted.result).toMatchObject({ ok: true, replacements: 1 });
    expect(deleted.next).toBe('keep\n');
    const empty = await edit('edit-empty', 'anything', { find: '', replace: 'x' });
    expect(String(empty.result.error)).toContain('canvas_write_build_file');
  });

  // `String.replace` treats `$&`, `$1`, `$'` in the REPLACEMENT as references.
  // A model replacing a price string or a regex literal would otherwise get
  // silently mangled text back.
  it('treats a replacement containing $ patterns literally', async () => {
    const { next } = await edit('edit-dollar', 'const label = "PRICE";', { find: 'PRICE', replace: '$&$1 total' });
    expect(next).toBe('const label = "$&$1 total";');
  });
});

describe('canvas write/edit failures report the real error', () => {
  const failing = (over: Partial<ReturnType<typeof localFileStore>>) => {
    const real = localFileStore('io-case');
    return { ...real, ...over } as typeof real;
  };
  const runOn = async (store: ReturnType<typeof localFileStore>, name: string, args: unknown) => {
    const actions = canvasBuildActions({
      builds: () => [{ objectId: 'b1', title: 'Local', modality: 'designer', store }],
      createBuild: async () => { throw new Error('unused'); },
    });
    return actions.find((candidate) => candidate.name === name)!.run(args as never) as Promise<Record<string, unknown>>;
  };

  it('edit: a missing file is the "No file" message', async () => {
    const result = await runOn(localFileStore('io-missing'), 'canvas_edit_build_file', { path: 'nope.js', find: 'a', replace: 'b' });
    expect(String(result.error)).toContain('No file "nope.js"');
  });

  it('edit: a read that fails for another reason keeps its own message, not "No file"', async () => {
    const store = failing({ read: async () => { throw new Error('disk exploded'); } });
    const result = await runOn(store, 'canvas_edit_build_file', { path: 'a.js', find: 'a', replace: 'b' });
    expect(String(result.error)).toContain('disk exploded');
    expect(String(result.error)).not.toContain('No file');
  });

  it('edit and write: a failing store write is reported with its message', async () => {
    await seedLocalWorkspace('io-write', { 'a.js': 'a' });
    const store = { ...localFileStore('io-write'), write: async () => { throw new Error('quota exceeded'); } } as ReturnType<typeof localFileStore>;
    expect(String((await runOn(store, 'canvas_edit_build_file', { path: 'a.js', find: 'a', replace: 'b' })).error)).toContain('quota exceeded');
    expect(String((await runOn(store, 'canvas_write_build_file', { path: 'a.js', content: 'b' })).error)).toContain('quota exceeded');
  });
});

describe('searchWorkspaceFiles', () => {
  it('returns 1-indexed line numbers and trims long lines', async () => {
    const content = 'first\nconst Header = () => null;\nthird';
    expect((await searchWorkspaceFiles([{ path: 'src/App.jsx', content }], 'Header', false)).matches).toEqual([
      { path: 'src/App.jsx', line: 2, text: 'const Header = () => null;' },
    ]);
  });

  it('is case-insensitive by default and case-sensitive on request', async () => {
    const files = [{ path: 'a.js', content: 'const Foo = 1;' }];
    expect((await searchWorkspaceFiles(files, 'foo', false)).matches).toHaveLength(1);
    expect((await searchWorkspaceFiles(files, 'foo', true)).matches).toHaveLength(0);
  });
});

// `exportedSymbols` itself is the shared extractor's (packages/agent-tools symbols.test.ts);
// this only checks that the canvas map is built from it.
describe('summarizeWorkspace', () => {
  it('lists every path and annotates source files with their exports', () => {
    const map = summarizeWorkspace([
      { path: 'package.json', content: '{}' },
      { path: 'src/App.jsx', content: 'export default function App() {}' },
    ]);
    expect(map).toBe('package.json\nsrc/App.jsx — exports: App, default');
  });
});

describe('the guest boundary', () => {
  // The contract guard checks that every DECLARED tool is classified; this checks
  // the other half — that the module's own manifest agrees with the contract, so a
  // tool cannot be added here and quietly left out of either set.
  const HISTORY = ['canvas_list_build_file_history', 'canvas_restore_build_file'];

  it('gives a guest every build tool except file history', () => {
    for (const name of CANVAS_BUILD_TOOL_NAMES) {
      if (HISTORY.includes(name)) expect(ACCOUNT_REQUIRED_CANVAS_TOOLS).toContain(name);
      else expect(GUEST_SAFE_CANVAS_TOOLS).toContain(name);
    }
  });
});

describe('a workspace held in this browser', () => {
  const run = async (actions: ReturnType<typeof canvasBuildActions>, name: string, args: unknown) => {
    const action = actions.find((candidate) => candidate.name === name);
    if (!action) throw new Error(`missing ${name}`);
    return action.run(args as never) as Promise<Record<string, unknown>>;
  };

  it('writes, reads, edits and searches through the local store', async () => {
    await seedLocalWorkspace('tools-local', { 'index.html': '<h1>Hi</h1>' });
    const store = localFileStore('tools-local');
    const changed: Array<[unknown, string[]]> = [];
    const written: string[] = [];
    const actions = canvasBuildActions({
      builds: () => [{ objectId: 'b1', title: 'Local', modality: 'designer', store }],
      createBuild: async () => { throw new Error('unused'); },
      onFilesChanged: (id, paths) => changed.push([id, paths]),
      onBuildWritten: (objectId) => written.push(objectId),
    });

    expect(await run(actions, 'canvas_write_build_file', { path: '/src/App.jsx', content: 'export const a = 1;' })).toMatchObject({ ok: true, path: 'src/App.jsx' });
    expect(await run(actions, 'canvas_read_build_file', { path: 'src/App.jsx' })).toMatchObject({ content: 'export const a = 1;' });
    expect(await run(actions, 'canvas_edit_build_file', { path: 'src/App.jsx', find: '1', replace: '2' })).toMatchObject({ ok: true });
    expect(await store.read('src/App.jsx')).toBe('export const a = 2;');
    expect(await run(actions, 'canvas_search_build_files', { query: 'const a' })).toMatchObject({ matchCount: 1 });
    expect(changed).toEqual([['local:tools-local', ['src/App.jsx']], ['local:tools-local', ['src/App.jsx']]]);
    // Each committed change names the build it went into, so the surface can show it.
    expect(written).toEqual(['b1', 'b1']);
  });

  it('reads several files in ONE call, naming any path that does not exist', async () => {
    // Session local-148925cf: a three-import fix spent 11 of 16 steps on one-file reads.
    await seedLocalWorkspace('tools-batch', { 'src/pages/Login.jsx': "import './Auth.css';", 'src/index.css': ':root{}' });
    const actions = canvasBuildActions({
      builds: () => [{ objectId: 'b1', title: 'Local', modality: 'designer', store: localFileStore('tools-batch') }],
      createBuild: async () => { throw new Error('unused'); },
    });
    const result = await run(actions, 'canvas_read_build_file', { paths: ['/src/pages/Login.jsx', 'src/index.css', 'src/pages/Auth.css', 'src/index.css'] });
    expect(result).toMatchObject({
      ok: true,
      files: [
        { path: 'src/pages/Login.jsx', content: "import './Auth.css';", truncated: false },
        { path: 'src/index.css', content: ':root{}', truncated: false },
        { path: 'src/pages/Auth.css', error: expect.stringContaining('No file') },
      ],
    });
    expect(String(result.next)).toContain('canvas_write_build_file');
    expect(await run(actions, 'canvas_read_build_file', { paths: Array.from({ length: MAX_READ_FILES + 1 }, (_, i) => `f${i}.js`) }))
      .toMatchObject({ error: expect.stringContaining(String(MAX_READ_FILES)) });
  });

  it('tells the model when a write imports a package package.json does not declare', async () => {
    await seedLocalWorkspace('tools-deps', { 'package.json': JSON.stringify({ dependencies: { react: '^18.2.0' } }) });
    const actions = canvasBuildActions({
      builds: () => [{ objectId: 'b1', title: 'Local', modality: 'designer', store: localFileStore('tools-deps') }],
      createBuild: async () => { throw new Error('unused'); },
    });
    const result = await run(actions, 'canvas_write_build_file', { path: 'src/App.jsx', content: "import React from 'react';\nimport { BrowserRouter } from 'react-router-dom';" });
    expect(result).toMatchObject({ ok: true, undeclaredDependencies: ['react-router-dom'] });
    expect(String(result.next)).toContain('package.json');
    const clean = await run(actions, 'canvas_write_build_file', { path: 'src/Ok.jsx', content: "import React from 'react';" });
    expect(clean).not.toHaveProperty('undeclaredDependencies');
  });

  it('answers the history tools with a reason instead of failing', async () => {
    const actions = canvasBuildActions({
      builds: () => [{ objectId: 'b1', title: 'Local', modality: 'designer', store: localFileStore('tools-history') }],
      createBuild: async () => { throw new Error('unused'); },
    });
    expect(await run(actions, 'canvas_list_build_file_history', {})).toHaveProperty('error');
    expect(await run(actions, 'canvas_restore_build_file', { path: 'a.js', at: 1 })).toHaveProperty('error');
  });
});

describe('workspacePathArg', () => {
  it('keeps a workspace-relative path as it came', () => {
    expect(workspacePathArg('src/App.jsx')).toBe('src/App.jsx');
  });

  it('accepts the leading-slash form a model retries with', () => {
    // The exact second attempt after a failed write: same file, not a new one.
    expect(workspacePathArg('/src/App.jsx')).toBe('src/App.jsx');
    expect(workspacePathArg('./src/App.jsx')).toBe('src/App.jsx');
    expect(workspacePathArg('  src/App.jsx  ')).toBe('src/App.jsx');
  });

  it('normalises a Windows-style path and a doubled separator', () => {
    expect(workspacePathArg('src\\components\\Header.jsx')).toBe('src/components/Header.jsx');
    expect(workspacePathArg('src//App.jsx')).toBe('src/App.jsx');
  });

  it('leaves traversal for the server validator to refuse', () => {
    expect(workspacePathArg('../secret.env')).toBe('../secret.env');
  });

  it('treats a missing or non-string path as absent', () => {
    expect(workspacePathArg(undefined)).toBe('');
    expect(workspacePathArg(42)).toBe('');
    expect(workspacePathArg('   ')).toBe('');
  });
});

describe('the workspace write set', () => {
  // The turn runner widens its output ceiling and step budget the moment one of THESE
  // commits, and counts them as canvas work. A build tool that writes but is missing
  // here would leave a turn reporting "nothing happened" over a working app again.
  it('names only build tools, and only the ones that commit to the workspace', () => {
    for (const name of CANVAS_BUILD_WORKSPACE_WRITE_TOOLS) {
      expect(CANVAS_BUILD_TOOL_NAMES).toContain(name);
    }
    expect([...CANVAS_BUILD_WORKSPACE_WRITE_TOOLS].sort()).toEqual([
      'canvas_add_agent_team', 'canvas_create_build', 'canvas_edit_build_file', 'canvas_restore_build_file', 'canvas_write_build_file',
    ]);
  });
});

describe('which app types a board can hold', () => {
  it('knows the types that have a code workspace', () => {
    expect(hasCodeWorkspace('designer')).toBe(true);
    expect(hasCodeWorkspace('webmobile')).toBe(true);
    expect(hasCodeWorkspace('evermind')).toBe(false);
    expect(hasCodeWorkspace(undefined)).toBe(false);
  });

  it('gives a browser-held app a website when its type cannot run there, and a project any known type', () => {
    expect(appModalityFor('mobile', false)).toBe('mobile');
    expect(appModalityFor('evermind', false)).toBe('designer');
    expect(appModalityFor('evermind', true)).toBe('evermind');
    expect(appModalityFor('nonsense', true)).toBe('designer');
  });
});
