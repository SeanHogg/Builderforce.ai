import { describe, expect, it } from 'vitest';
import { toolSideEffect } from './tool-side-effect.js';
import { measureCodeSize } from './measureCodeSize.js';
import { codeSizePortOf, measureCodeSizeTool } from './measureCodeSizeTool.js';

const lines = (n: number): string => Array.from({ length: n }, (_, i) => `const v${i} = ${i};`).join('\n') + '\n';

function ctxOf(tracked: Record<string, string>, opts: { listFails?: boolean; unreadable?: string[] } = {}) {
  const commands: string[] = [];
  const run = async (command: string) => {
    commands.push(command);
    if (command.includes('ls-files')) return opts.listFails ? { ok: false, exitCode: 128, stdout: '' } : { ok: true, exitCode: 0, stdout: Object.keys(tracked).join('\0') + '\0' };
    if (command.includes('rev-parse HEAD')) return { ok: true, exitCode: 0, stdout: 'abc123\n' };
    return { ok: true, exitCode: 0, stdout: '' };
  };
  const readFile = async (path: string) => (opts.unreadable?.includes(path) ? { ok: false } : { ok: true, content: tracked[path] ?? '' });
  return { ctx: { caps: { shell: { run }, repoRead: { readFile } } } as never, commands };
}

describe('measure_code_size', () => {
  it('is classified read-only and needs a shell and repo.read', () => {
    expect(toolSideEffect('measure_code_size')).toBe('read');
    expect(measureCodeSizeTool.requires).toEqual(['shell', 'repo.read']);
  });

  it('measures tracked code files, skips docs and skip-dirs, and reports the commit and scope', async () => {
    const { ctx } = ctxOf({
      'api/a.ts': '// c\nconst a = 1;\n',
      'api/a.test.ts': 'it(1);\n',
      'api/big.ts': lines(401),
      'README.md': '# hi\n',
      'node_modules/x/index.js': 'x\n',
    });
    const r = (await measureCodeSizeTool.execute({ path: 'api' }, ctx)).data as Awaited<ReturnType<typeof measureCodeSize>> & { summary: any };
    expect(r.summary).toMatchObject({ files: 3, codeLines: 1 + 401, testCodeLines: 1, godFiles: 1 });
    expect(r).toMatchObject({ commit: 'abc123', scope: 'api', truncated: false, skipped: [] });
  });

  it('regression: returns a plain object as ToolResult.data (typechecks as Record<string, unknown>)', async () => {
    const { ctx } = ctxOf({ 'a.ts': lines(2) });
    const data: Record<string, unknown> = (await measureCodeSizeTool.execute({}, ctx)).data;
    expect(Object.getPrototypeOf(data)).toBe(Object.prototype);
    expect(data).toHaveProperty('summary');
  });

  it('caps the files read and flags truncated', async () => {
    const { ctx } = ctxOf({ 'a.ts': lines(1), 'b.ts': lines(1), 'c.ts': lines(1) });
    const r = await measureCodeSize(codeSizePortOf(ctx), { maxFiles: 2 });
    expect(r).toMatchObject({ truncated: true, summary: { files: 2 } });
  });

  it('reports unreadable files instead of counting them as empty', async () => {
    const { ctx } = ctxOf({ 'a.ts': lines(1), 'b.ts': lines(1) }, { unreadable: ['b.ts'] });
    const r = await measureCodeSize(codeSizePortOf(ctx), {});
    expect(r).toMatchObject({ summary: { files: 1 }, skipped: [{ path: 'b.ts', reason: 'unreadable' }] });
  });

  it('refuses an unsafe scope and a failed listing', async () => {
    const { ctx, commands } = ctxOf({});
    expect(await measureCodeSize(codeSizePortOf(ctx), { scope: '../x' })).toHaveProperty('error');
    expect(commands).toEqual([]);
    expect(await measureCodeSize(codeSizePortOf(ctxOf({}, { listFails: true }).ctx), {})).toHaveProperty('error');
  });
});
