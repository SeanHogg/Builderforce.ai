import { describe, expect, it, vi } from 'vitest';
import type { ShellCapability } from '@builderforce/agent-tools';
import { SCAN_FORMATTER_SOURCE } from '@builderforce/composer-commands';
import { enComposerTranslate } from '@/lib/brain/composerCommands/enComposerTranslate.test-util';
import { webScanText } from '@/lib/brain/composerCommands/webWorkspaceCommandText';
import { fakeWorkspaceStore } from './fakeWorkspaceStore.test-util';
import { SCAN_FORMATTER_PATH } from './workspaceEslint';
import { isGeneratedPath } from './generatedPaths';
import { eslintProjects, nestedProjects, workspaceScanExecutor, writeScanFormatter } from './workspaceScan';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));

const text = webScanText(enComposerTranslate);
const message = (fix: boolean) => ({ ruleId: 'semi', message: 'semicolon', line: 2, fix });
const reportOf = (total: number, files: unknown[], fixable = false) => ({ ok: false, exitCode: 1, stdout: JSON.stringify({ total, fixable, files }) });
const withFix = reportOf(1, [{ filePath: '/a.ts', messages: [message(true)] }], true);
const clean = { ok: true, exitCode: 0, stdout: '{"total":0,"fixable":false,"files":[]}' };
const shellOf = (...answers: unknown[]) => {
  const run = vi.fn();
  for (const a of answers) run.mockResolvedValueOnce(a);
  return { shell: async () => ({ run }) as unknown as ShellCapability, run };
};
const summary = (total: number, covered: number): string => JSON.stringify({ total: { branches: { total, covered } } });
const NAME = 'My app';

describe('eslintProjects / nestedProjects', () => {
  it('finds the folders that hold an ESLint config, never inside dependencies, and the root when none does', () => {
    expect(eslintProjects(['eslint.config.js', 'apps/web/.eslintrc.json', 'node_modules/x/eslint.config.js', 'src/a.ts'])).toEqual(['.', 'apps/web']);
    expect(eslintProjects(['src/a.ts'])).toEqual(['.']);
  });
  it('lists the projects nested inside one, relative to it', () => {
    expect(nestedProjects('.', ['.', 'apps/web', 'apps/api'])).toEqual(['apps/web', 'apps/api']);
    expect(nestedProjects('apps', ['.', 'apps', 'apps/web'])).toEqual(['web']);
    expect(nestedProjects('apps/web', ['.', 'apps/web'])).toEqual([]);
  });
});

describe('writeScanFormatter', () => {
  it('writes the shared formatter into the live runtime at its generated path', () => {
    const writeFile = vi.fn();
    writeScanFormatter({ fs: { writeFile, readFile: () => undefined } } as never);
    expect(writeFile).toHaveBeenCalledWith(`/${SCAN_FORMATTER_PATH}`, SCAN_FORMATTER_SOURCE);
    expect(isGeneratedPath(SCAN_FORMATTER_PATH)).toBe(true);
  });

  it('regression: it skips the write when the runtime already holds the same formatter, and rewrites a stale one', () => {
    const writeFile = vi.fn();
    writeScanFormatter({ fs: { writeFile, readFile: () => SCAN_FORMATTER_SOURCE } } as never);
    expect(writeFile).not.toHaveBeenCalled();
    writeScanFormatter({ fs: { writeFile, readFile: () => 'old' } } as never);
    expect(writeFile).toHaveBeenCalledTimes(1);
  });
});

describe('workspaceScanExecutor', () => {
  it('runs filtered scans without starting a shell or applying fixes', async () => {
    const { store } = fakeWorkspaceStore({ 'src/a.ts': "const x = fs.readFileSync('x');", 'src/b.ts': 'const b = 1;' });
    const { shell, run } = shellOf(clean);
    const reply = await workspaceScanExecutor({ store, name: NAME, text, fix: false, shell })({
      paths: ['src/a.ts'], rules: ['sync-io'],
    });
    expect(reply).toMatchObject({ kind: 'text', tone: 'info', lines: expect.arrayContaining([expect.stringContaining('src/a.ts:1 sync-io')]) });
    expect(run).not.toHaveBeenCalled();
    expect(store.write).not.toHaveBeenCalled();
  }, 60_000);

  it('/scan lists ESLint findings and the coverage summaries, offers /scan-fix, and says the Visualizer did not run', async () => {
    const { store } = fakeWorkspaceStore({ 'eslint.config.js': '', 'coverage/coverage-summary.json': summary(10, 4), 'a.ts': 'x' });
    const { shell, run } = shellOf(withFix);
    const reply = await workspaceScanExecutor({ store, name: NAME, text, fix: false, shell })({});
    expect(reply).toMatchObject({ kind: 'text', tone: 'info', actions: [{ command: '/scan-fix', label: text.fixAction }] });
    if (reply.kind !== 'text') throw new Error('expected a text reply');
    expect(reply.lines).toEqual([
      text.eslintFindings(1, 1),
      text.fixAvailable('a.ts:2 · semi · semicolon'),
      text.unavailable(text.visualizerDesktop),
      text.coverageBranches('coverage/coverage-summary.json', 4, 10),
    ]);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('regression: a project with hundreds of findings (a report far past the shell\'s output tail) still reports the TRUE count and offers the fix', async () => {
    const { store } = fakeWorkspaceStore({ 'eslint.config.js': '' });
    // What the shared formatter prints for 1,800 findings: the first few, and the true totals.
    const listed = Array.from({ length: 5 }, (_, i) => ({ filePath: `/src/f${i}.ts`, messages: [message(false)] }));
    const { shell } = shellOf(reportOf(1800, listed, true));
    const reply = await workspaceScanExecutor({ store, name: NAME, text, fix: false, shell })({});
    if (reply.kind !== 'text') throw new Error('expected a text reply');
    expect(reply.lines[0]).toBe(text.eslintFindings(1800, 5));
    expect(reply).toMatchObject({ actions: [{ command: '/scan-fix' }] });
  });

  it('/scan-fix applies the fixes, rechecks read-only and reports what cleared', async () => {
    const { store } = fakeWorkspaceStore({ 'eslint.config.js': '' });
    const { shell, run } = shellOf(withFix, { ok: true, exitCode: 0, stdout: '{"total":0,"fixable":false,"files":[]}' }, clean);
    const reply = await workspaceScanExecutor({ store, name: NAME, text, fix: true, shell })({});
    if (reply.kind !== 'text') throw new Error('expected a text reply');
    expect(reply.lines).toContain(text.eslintCleared(1));
    expect(reply).not.toHaveProperty('actions');
    expect(run.mock.calls.map((call) => String(call[0]).includes('--fix'))).toEqual([false, true, false]);
  });

  it('regression: /scan no longer reports unavailable on the web; with no ESLint installed it says so (naming the app, not ".") and still runs the rest', async () => {
    const { store } = fakeWorkspaceStore({ 'coverage-summary.json': summary(2, 2) });
    const { shell } = shellOf({ ok: false, exitCode: 127, stdout: 'bfsh: node: command not found' });
    const reply = await workspaceScanExecutor({ store, name: NAME, text, fix: false, shell })({});
    if (reply.kind !== 'text') throw new Error('expected a text reply');
    expect(reply.tone).toBe('info');
    expect(reply.lines[0]).toBe(text.eslintMissing(NAME));
    expect(reply.lines).toContain(text.coverageBranches('coverage-summary.json', 2, 2));
    expect(reply.lines).toContain(text.unavailable(text.visualizerDesktop));
  });

  it('says there is no coverage summary when the workspace has none, and an unreadable one is Unavailable', async () => {
    const { store, files } = fakeWorkspaceStore({ 'eslint.config.js': '' });
    const none = await workspaceScanExecutor({ store, name: NAME, text, fix: false, shell: shellOf(clean).shell })({});
    if (none.kind !== 'text') throw new Error('expected a text reply');
    expect(none.lines.at(-1)).toBe(text.coverageNone);
    files.set('coverage/coverage-summary.json', 'not json');
    const bad = await workspaceScanExecutor({ store, name: NAME, text, fix: false, shell: shellOf(clean).shell })({});
    if (bad.kind !== 'text') throw new Error('expected a text reply');
    expect(bad.lines.at(-1)).toBe(text.unavailable('coverage/coverage-summary.json'));
  });

  it('refuses a second scan of the same app while one is running', async () => {
    const { store } = fakeWorkspaceStore({ 'eslint.config.js': '' });
    let started: () => void = () => undefined;
    const running = new Promise<void>((resolve) => { started = resolve; });
    let release: (value: unknown) => void = () => undefined;
    const slow = {
      run: () => {
        started();
        return new Promise((resolve) => { release = resolve; });
      },
    } as unknown as ShellCapability;
    const first = workspaceScanExecutor({ store, name: NAME, text, fix: false, shell: async () => slow })({});
    // Waits for the real condition: the first scan has reached ESLint (so it holds the app).
    await running;
    const second = await workspaceScanExecutor({ store, name: NAME, text, fix: false, shell: shellOf(clean).shell })({});
    expect(second).toEqual({ kind: 'text', tone: 'error', lines: [text.busy] });
    release({ ok: true, exitCode: 0, stdout: '{"total":0,"fixable":false,"files":[]}' });
    await first;
    const again = await workspaceScanExecutor({ store, name: NAME, text, fix: false, shell: shellOf(clean).shell })({});
    expect(again).toMatchObject({ tone: 'info' });
  });
});
