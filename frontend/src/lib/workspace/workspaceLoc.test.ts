import { describe, expect, it, vi } from 'vitest';
import { enComposerTranslate } from '@/lib/brain/composerCommands/enComposerTranslate.test-util';
import { webLocText } from '@/lib/brain/composerCommands/webWorkspaceCommandText';
import { fakeWorkspaceStore } from './fakeWorkspaceStore.test-util';
import { storeCodeSizePort, workspaceLocExecutor } from './workspaceLoc';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));

const text = webLocText(enComposerTranslate);
const lines = (n: number): string => Array.from({ length: n }, (_, i) => `const a${i} = ${i};`).join('\n');
const files = {
  'src/app.ts': lines(30),
  'src/app.test.ts': lines(10),
  'lib/util.ts': lines(5),
  'README.md': '# hi',
};

describe('storeCodeSizePort', () => {
  it('lists every file for the whole workspace and only those under a scope otherwise', async () => {
    const { store } = fakeWorkspaceStore(files);
    const port = storeCodeSizePort(store);
    expect((await port.listTracked('.'))?.sort()).toEqual(['README.md', 'lib/util.ts', 'src/app.test.ts', 'src/app.ts']);
    expect((await port.listTracked('src'))?.sort()).toEqual(['src/app.test.ts', 'src/app.ts']);
    expect(await port.head()).toBeNull();
    expect(await port.read('lib/util.ts')).toBe(files['lib/util.ts']);
  });
});

describe('workspaceLocExecutor', () => {
  it('measures the workspace through the shared core and shows the totals and the table by folder', async () => {
    const { store } = fakeWorkspaceStore(files);
    const reply = await workspaceLocExecutor({ store, name: 'My app', text, report: vi.fn() })({});
    expect(reply).toMatchObject({ kind: 'text', tone: 'info' });
    if (reply.kind !== 'text') throw new Error('expected a text reply');
    expect(reply.lines[0]).toBe(text.locTotals('35', '10', '0', '3'));
    expect(reply.lines).toContain(text.locLargest);
    expect(reply.lines).toContain(text.locByFolder);
    expect(reply.lines.some((line) => line.endsWith('src/app.ts'))).toBe(true);
  });

  it('measures one folder when given a path', async () => {
    const { store } = fakeWorkspaceStore(files);
    const reply = await workspaceLocExecutor({ store, name: 'My app', text, report: vi.fn() })({ path: 'lib' });
    if (reply.kind !== 'text') throw new Error('expected a text reply');
    expect(reply.lines[0]).toBe(text.locTotals('5', '0', '0', '1'));
  });

  it('regression: /loc no longer reports unavailable on the web: it measures, and reads a stored baseline', async () => {
    const report = vi.fn();
    const { store } = fakeWorkspaceStore({ ...files, 'scripts/code-size.baseline.json': '{ not a baseline' });
    const reply = await workspaceLocExecutor({ store, name: 'My app', text, report })({});
    expect(reply).toMatchObject({ tone: 'info' });
    // The baseline is unreadable: that is reported, and the measurement still answers.
    expect(report).toHaveBeenCalledWith(expect.stringContaining('is not a code-size baseline'));
  });

  it('answers an unmeasurable scope with the reason, not silence', async () => {
    const { store } = fakeWorkspaceStore(files);
    const reply = await workspaceLocExecutor({ store, name: 'My app', text, report: vi.fn() })({ path: '../outside' });
    expect(reply).toMatchObject({ tone: 'error' });
  });
});
