import type { CapabilityProvider } from './capabilities.js';
import { scanWorkspace } from './scan/tool.js';

type Workspace = { caps: CapabilityProvider };
type Args = Record<string, unknown>;

export const pathFilter = { type: 'object', properties: {
  paths: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 256 },
} };

export async function architecture({ caps }: Workspace, args: Args) {
  const { SNAPSHOT_RULES } = await import('./scan/engine.js');
  return (await scanWorkspace({ ...args, rules: SNAPSHOT_RULES, scope: 'repo' }, caps.repoRead)).data;
}

export async function duplicates({ caps }: Workspace, args: Args) {
  const { duplicatesAnalyze } = await import('./run-delta/index.js');
  const { deltaFindings, scanRepository } = await import('./scan/engine.js');
  const diagnostics = new Set<string>();
  const result = await scanWorkspace({ ...args, scope: 'repo' }, caps.repoRead, undefined, async ({ texts }) => {
    const { parse } = await import('@babel/parser');
    const analyze = duplicatesAnalyze({
      list: async side => side === 'after' ? [...texts.keys()] : [],
      read: async (side, path) => side === 'after' ? texts.get(path) ?? null : null,
    }, {
      dirs: [''], syntax: caps.sourceTreeParse,
      parse(path, source) {
        try {
          const ast = parse(source, { sourceType: 'unambiguous', errorRecovery: true,
            plugins: ['estree', 'decorators-legacy', 'typescript', ...(/\.[jt]sx$/.test(path) ? ['jsx' as const] : [])] });
          if (ast.errors?.length) diagnostics.add(path);
          return { program: ast.program, comments: (ast.comments ?? []).map(c => ({ start: c.start!, end: c.end! })), errors: (ast.errors ?? []).map(String).map(message => ({ message })) };
        } catch (error) {
          diagnostics.add(path);
          return { program: null, comments: [], errors: [{ message: String(error) }] };
        }
      },
      onError: () => diagnostics.add('duplicate analysis'),
    });
    const delta = await scanRepository(texts, ['duplicate-implementation'], undefined, analyze);
    const rows = delta.dimensions.flatMap(d => deltaFindings(d.findings, texts));
    return { total: rows.length, findings: rows.slice(0, 100), syntaxErrors: [...diagnostics] };
  });
  return { ...result.data, languages: caps.sourceTreeParse ? 'JS/TS and configured grammars' : 'JS/TS' };
}

export const guardSchema = { type: 'object' as const, required: ['calls'], properties: {
  calls: { type: 'array', minItems: 1, maxItems: 500, items: { type: 'object', required: ['tool', 'args', 'data'],
    properties: { tool: { type: 'string' }, args: { type: 'object' }, data: {}, isError: { type: 'boolean' },
      endTurn: { type: 'boolean', description: 'Defaults to true. Set false to group calls in a turn.' } } } },
} };

export async function runGuards(_workspace: Workspace, { calls }: Args) {
  if (!Array.isArray(calls) || !calls.length || calls.length > 500) throw new Error('Expected 1 to 500 recorded calls');
  const { ProgressDetector } = await import('./run-guards/index.js');
  const detector = new ProgressDetector();
  const signals = [];
  for (const [index, call] of calls.entries()) {
    if (!call || typeof call.tool !== 'string' || !call.tool || !call.args || typeof call.args !== 'object'
      || Array.isArray(call.args) || !Object.hasOwn(call, 'data')) throw new Error('Invalid recorded call at ' + index);
    detector.observe(call.tool, call.args, { data: call.data, isError: call.isError === true });
    if (call.endTurn !== false || index === calls.length - 1) {
      const action = detector.endTurn();
      if (action) signals.push({ index, action });
    }
  }
  return { ok: true, count: calls.length, signals };
}
