import { describe, expect, it, vi } from 'vitest';
import type { ShellCapability, ShellResult } from '@builderforce/agent-tools';
import { SCAN_FORMATTER_SOURCE } from '@builderforce/composer-commands';
import { eslintCommand, eslintRunner, SCAN_FORMATTER_PATH } from './workspaceEslint';

const report = { total: 1, fixable: true, files: [{ filePath: '/web/a.ts', messages: [{ ruleId: 'semi', message: 'Missing semicolon.', line: 1, fix: true }] }] };
const shellOf = (...answers: ShellResult[]): { shell: ShellCapability; run: ReturnType<typeof vi.fn> } => {
  const run = vi.fn();
  for (const answer of answers) run.mockResolvedValueOnce(answer);
  return { shell: { run } as unknown as ShellCapability, run };
};
/** What the runtime's shell hands back once a command printed more than its 16,000-character tail. */
const TRUNCATED = '[… earlier output truncated; showing the last 16000 characters]\n';

describe('eslintCommand', () => {
  it('runs the project-local ESLint with the shared formatter mounted at the generated path, ignoring nested projects, and --fix when asked', () => {
    expect(eslintCommand({ up: 0, fix: false, excludes: [] }))
      .toBe(`node node_modules/eslint/bin/eslint.js . --format /${SCAN_FORMATTER_PATH} --ignore-pattern '.builderforce/cache/eslint/**'`);
    expect(eslintCommand({ up: 2, fix: true, excludes: ['apps/[id]'] }))
      .toBe(`node ../../node_modules/eslint/bin/eslint.js . --format /${SCAN_FORMATTER_PATH} --ignore-pattern '.builderforce/cache/eslint/**' --ignore-pattern 'apps/\\[id\\]/**' --fix`);
  });

  it('the formatter it names is the shared one', () => {
    expect(SCAN_FORMATTER_SOURCE).toContain('module.exports');
  });
});

describe('eslintRunner', () => {
  it('reads the report ESLint printed (exit 1 = findings), in the project folder', async () => {
    const { shell, run } = shellOf({ ok: false, exitCode: 1, stdout: `warning\n${JSON.stringify(report)}\n` });
    expect(await eslintRunner({ shell })('web', false, [])).toEqual(report);
    expect(run).toHaveBeenCalledWith(expect.stringContaining('eslint.js . --format'), { cwd: 'web' });
  });

  it('runs at the workspace root with no cwd, and passes a cancel signal through', async () => {
    const { shell, run } = shellOf({ ok: true, exitCode: 0, stdout: '{"total":0,"fixable":false,"files":[]}' });
    const controller = new AbortController();
    expect(await eslintRunner({ shell, signal: controller.signal })('.', true, [])).toEqual({ total: 0, fixable: false, files: [] });
    expect(run).toHaveBeenCalledWith(expect.stringContaining('--fix'), { signal: controller.signal });
  });

  it('regression: a report after more output than the shell keeps (the truncation header, then the tail) is still read', async () => {
    const noise = `${'src/some/file.ts: warning\n'.repeat(600)}`;
    const { shell } = shellOf({ ok: false, exitCode: 1, stdout: `${TRUNCATED}${noise}${JSON.stringify(report)}` });
    expect(await eslintRunner({ shell })('.', false, [])).toEqual(report);
  });

  it('walks up to a parent folder\'s node_modules before giving up', async () => {
    const { shell, run } = shellOf(
      { ok: false, exitCode: 1, stdout: "Error: Cannot find module '/web/node_modules/eslint/bin/eslint.js'" },
      { ok: true, exitCode: 0, stdout: '{"total":0,"fixable":false,"files":[]}' },
    );
    expect(await eslintRunner({ shell })('web', false, [])).toEqual({ total: 0, fixable: false, files: [] });
    expect(run.mock.calls[1]?.[0]).toContain('node ../node_modules/eslint');
  });

  it('regression: no installed ESLint is reported as missing, never as a clean scan', async () => {
    const { shell } = shellOf({ ok: false, exitCode: 127, stdout: 'bfsh: node: command not found' });
    expect(await eslintRunner({ shell })('.', false, [])).toEqual({ error: { kind: 'missing' } });
  });

  it('regression: output that merely contains "not found" is not "missing": a failed run says what it printed, and no parent folder is tried', async () => {
    const { shell, run } = shellOf({ ok: false, exitCode: 2, stdout: "TypeError: 'config.rules' not found in the config; user not found" });
    expect(await eslintRunner({ shell })('web', false, [])).toEqual({
      error: { kind: 'failed', detail: "TypeError: 'config.rules' not found in the config; user not found" },
    });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('regression: a missing ESLint plugin is reported as failed with the plugin named, not as ESLint missing', async () => {
    const detail = "Error: Cannot find module 'eslint-plugin-react'";
    const { shell, run } = shellOf({ ok: false, exitCode: 2, stdout: detail });
    expect(await eslintRunner({ shell })('web', false, [])).toEqual({ error: { kind: 'failed', detail } });
    expect(run).toHaveBeenCalledTimes(1);
    const scoped = shellOf({ ok: false, exitCode: 2, stdout: "Error: Cannot find module '@eslint/js'" });
    expect(await eslintRunner({ shell: scoped.shell })('.', false, [])).toEqual({ error: { kind: 'failed', detail: "Error: Cannot find module '@eslint/js'" } });
  });

  it('regression: a report is never tested for "missing": findings whose text says "Cannot find module" stay findings', async () => {
    const odd = { total: 1, fixable: false, files: [{ filePath: '/a.ts', messages: [{ ruleId: 'import/no-unresolved', message: "Unable to resolve path to module 'eslint' — Cannot find module 'eslint/x'", line: 1, fix: false }] }] };
    const { shell, run } = shellOf({ ok: false, exitCode: 1, stdout: JSON.stringify(odd) });
    expect(await eslintRunner({ shell })('web', false, [])).toEqual(odd);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('regression: a timed-out or unreadable run says so', async () => {
    expect(await eslintRunner({ shell: shellOf({ ok: false, code: 'timeout', error: 'Timed out' }).shell })('.', false, []))
      .toEqual({ error: { kind: 'timeout', seconds: 300 } });
    expect(await eslintRunner({ shell: shellOf({ ok: true, exitCode: 0, stdout: '{"nope":1}' }).shell })('.', false, []))
      .toEqual({ error: { kind: 'json' } });
  });

  it('a failure keeps the START of a long output, up to the shared length', async () => {
    const result = await eslintRunner({ shell: shellOf({ ok: false, exitCode: 2, stdout: `begin ${'x'.repeat(3000)} end` }).shell })('.', false, []);
    expect(result).toMatchObject({ error: { kind: 'failed' } });
    const detail = (result as { error: { detail: string } }).error.detail;
    expect(detail.startsWith('begin')).toBe(true);
    expect(detail.length).toBe(1200);
  });
});
