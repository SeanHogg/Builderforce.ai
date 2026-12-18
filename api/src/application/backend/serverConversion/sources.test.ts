import { describe, expect, it } from 'vitest';
import { serverCandidates, serverSources } from './sources';

// The limits, spelled as the behaviour they cause (the constants are module-private).
const MAX_FILE_BYTES = 256 * 1024;
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;

const entry = (path: string, size = 100) => ({ path, size, etag: `e-${path}` });

describe('serverCandidates', () => {
  it('regression: skips .tsx/.jsx, tests, build output and frontend folders (M4)', () => {
    const picked = serverCandidates([
      entry('server.ts'),
      entry('src/App.tsx'),
      entry('src/Widget.jsx'),
      entry('src/components/Button.ts'),
      entry('src/pages/index.js'),
      entry('frontend/api.ts'),
      entry('dist/server.js'),
      entry('server.test.ts'),
      entry('src/routes/todos.ts'),
    ]).map((f) => f.path);
    expect(picked).toEqual(['server.ts', 'src/routes/todos.ts']);
  });

  it('regression: the budget is total BYTES, spent on server-looking paths first', () => {
    const slots = MAX_TOTAL_BYTES / MAX_FILE_BYTES;
    const picked = serverCandidates([
      ...Array.from({ length: slots }, (_, i) => entry(`lib/file-${i}.ts`, MAX_FILE_BYTES)),
      entry('server/index.ts', MAX_FILE_BYTES),
      entry('lib/huge.ts', MAX_FILE_BYTES + 1),
      entry('lib/empty.ts', 0),
    ]).map((f) => f.path);
    expect(picked).toContain('server/index.ts');
    expect(picked).toHaveLength(slots);
    expect(picked).not.toContain('lib/huge.ts');
    expect(picked).not.toContain('lib/empty.ts');
  });
});

describe('serverSources', () => {
  it('keeps files naming a framework and everything they import, transitively — nothing else', () => {
    const kept = serverSources([
      { path: 'server.ts', source: "import express from 'express';\nimport todos from './routes/todos';" },
      { path: 'routes/todos.ts', source: "import { store } from '../lib/store';\nexport default 1;" },
      { path: 'lib/store.ts', source: 'export const store = [];' },
      { path: 'lib/format.ts', source: 'export const format = 1;' },
    ]).map((f) => f.path);
    expect(kept).toEqual(['server.ts', 'routes/todos.ts', 'lib/store.ts']);
  });

  it('keeps nothing when no file names a server framework', () => {
    expect(serverSources([{ path: 'a.ts', source: 'export const a = 1;' }])).toEqual([]);
  });
});
