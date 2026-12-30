import { describe, expect, it } from 'vitest';
import { runDiagnostic } from './dispatch.js';
import { TOOLS } from './toolDefinitions.js';
import { SYSTEM_AUDITS } from './systemAudits.js';
import { TOOL_LOCALES } from './locales.js';

describe('run_diagnostic', () => {
  it('lists distinct ids and describes each entry in every locale', () => {
    const ids = [...TOOLS, ...SYSTEM_AUDITS].map(t => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const locale of TOOL_LOCALES) {
      expect(runDiagnostic({ locale })).toMatchObject({ tools: ids.map(id => ({ id })) });
      for (const id of ids) expect(runDiagnostic({ id, locale })).toMatchObject({ definition: { id } });
    }
  });

  for (const tool of TOOLS) it('scores ' + tool.id, () => {
    const input = tool.kind === 'analyzer'
      ? Object.fromEntries(tool.fields.map(f => [f.id, f.options?.[0]?.value ?? 'Software engineer with 5 years of experience']))
      : tool.kind === 'quiz' ? Object.fromEntries(tool.questions.map(q => [q.id, q.options[0]!.level]))
      : tool.kind === 'questionnaire'
        ? Object.fromEntries(tool.sections.flatMap(s => s.questions.map(q => [q.id, tool.scale[0]!.value])))
        : {};
    expect(runDiagnostic({ id: tool.id, input })).toMatchObject({ ok: true, result: { headline: expect.any(String) } });
  });

  for (const audit of SYSTEM_AUDITS) it('runs ' + audit.id + ' from explicit evidence', () => {
    const input = { projectId: 1, projectName: 'example', reposConfigured: 0, repos: [] };
    expect(runDiagnostic({ id: audit.id, input })).toEqual({ ok: true, result: audit.scan(input) });
  });

  it('rejects invalid ids, evidence, dimensions and values', () => {
    for (const args of [{ id: 'missing' }, { locale: 'missing' }, { id: 'soc2-audit', input: { repos: [null] } },
      { id: 'dora-quickcheck', framework: 'itil' }, { id: 'dora-quickcheck', input: { deploysPerWeek: Infinity } },
      { id: 'agentic-maturity', input: { bad: 2 } }]) expect(runDiagnostic(args).ok).toBe(false);
  });
});
