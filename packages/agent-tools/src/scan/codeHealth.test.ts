import { duplicateSyntaxPort } from '@builderforce/code/parse/node';
import { describe, expect, it } from 'vitest';
import { measureCodeHealth, measureFileHealth, reduceCodeHealth } from './codeHealth.js';

const parse = duplicateSyntaxPort();
/** One function scoring exactly `score`, opening on line 2. */
const complex = (score: number) => '\nexport function f(x) {\n' + '  if (x) x--;\n'.repeat(score - 1) + '}\n';

async function health(files: Record<string, string>) {
  const texts = new Map(Object.entries(files));
  return reduceCodeHealth(await measureCodeHealth(texts, parse), texts);
}

describe('code health', () => {
  it.each([[25, undefined], [26, 'warn'], [50, 'warn'], [51, 'error']])('complexity %i is reported as %s', async (score, severity) => {
    const { findings, report } = await health({ 'src/a.ts': complex(score) });
    expect(report.topComplexity).toMatchObject([{ file: 'src/a.ts', maxComplexity: score, line: 2 }]);
    expect(findings.map(f => f.severity)).toEqual(severity ? [severity] : []);
    if (severity) {
      expect(findings[0]).toMatchObject({ analyzer: 'code-health', ruleId: 'high-complexity', file: 'src/a.ts', line: 2, snippet: 'export function f(x) {' });
    }
  });

  it('leaves out tests and files that are not code', async () => {
    const { findings, report } = await health({
      'src/a.test.ts': complex(60), 'src/__tests__/b.ts': complex(60), 'README.md': '# if', 'data.json': '{}',
    });
    expect(findings).toEqual([]);
    expect(report.totals.files).toBe(0);
  });

  it('keeps the complexity score and records the reason when the performance analyzer throws', async () => {
    const files = { 'src/big.ts': complex(30) + '// padding\n'.repeat(6000), 'src/broken.ts': complex(30) + 'const = ;' };
    const { findings, report } = await health(files);
    expect(report.unmeasured).toEqual([
      { file: 'src/big.ts', reason: 'Source exceeds 64000 characters' },
      { file: 'src/broken.ts', reason: 'Cannot analyze this JS/TS source within parser limits' },
    ]);
    expect(report.measured).toBe(0);
    expect(findings.map(f => [f.file, f.ruleId])).toEqual([['src/big.ts', 'high-complexity'], ['src/broken.ts', 'high-complexity']]);
  });

  it('records why a language or host cannot be measured', async () => {
    expect(await measureFileHealth('run.sh', 'if true; then ls; fi', parse)).toMatchObject({ maxComplexity: 2, unmeasured: 'No performance analyzer for this language' });
    expect(await measureFileHealth('a.py', 'def f(x):\n    return x\n')).toMatchObject({ functions: 1, unmeasured: expect.stringContaining('no parser') });
  });

  it('locates lifetime and queue sites, and only counts the other memory rules', async () => {
    const { findings, report } = await health({
      'src/a.ts': 'setInterval(tick, 1000);\nwhile (jobs.length) {\n  jobs.shift();\n  seen.push(1);\n}\n',
    });
    expect(findings.map(f => [f.ruleId, f.severity, f.line, f.snippet])).toEqual([
      ['memory-lifetime', 'warn', 1, 'setInterval(tick, 1000);'],
      ['memory-queue', 'warn', 3, 'jobs.shift();'],
    ]);
    expect(findings[0]!.message).toContain('cleanup');
    expect(report.topMemory).toEqual([
      { file: 'src/a.ts', score: 3, memory: { growth: 1, allocation: 0, materialization: 0, lifetime: 1, queue: 1 }, truncated: false },
    ]);
  });

  it('counts a truncated file as measured with lower-bound counts', async () => {
    const { report } = await health({ 'src/a.ts': 'setInterval(tick, 1);\n'.repeat(70) });
    expect(report).toMatchObject({ measured: 1, unmeasured: [], truncated: 1, totals: { memory: { lifetime: 64 } } });
    expect(report.topMemory[0]!.truncated).toBe(true);
  });

  it('ranks by score then path, whatever order the rows arrive in', async () => {
    const linear = 'for (const x of xs) use(x);', nested = 'for (const x of xs) for (const y of ys) use(x, y);';
    const texts = new Map([['c.ts', linear], ['b.ts', nested], ['a.ts', linear], ['d.ts', 'xs.sort();'], ['e.ts', 'use(1);']]);
    const rows = await measureCodeHealth(texts, parse);
    const result = reduceCodeHealth(rows, texts);
    expect(result.report.topGrowth).toEqual([
      { file: 'b.ts', growth: 'O(n^2)' }, { file: 'd.ts', growth: 'O(n log n)' },
      { file: 'a.ts', growth: 'O(n)' }, { file: 'c.ts', growth: 'O(n)' },
    ]);
    expect(result.report.topComplexity.map(row => row.file)).toEqual(['b.ts', 'a.ts', 'c.ts']);
    expect(reduceCodeHealth([...rows].reverse(), texts)).toEqual(result);
  });
});
