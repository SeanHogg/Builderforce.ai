import { gitReader } from './git.js';
import { parseRunOutcomeTrace } from '@builderforce/learned-routing';
import type { CapabilityProvider, RunEfficiencyPort } from '../index.js';
import { measureCodeSize } from '../measureCodeSize.js';
import { analyzeRunEfficiency, efficiencyBudgetsOf, workflowOperationScopes } from '../run-delta/index.js';

type Workspace = { root: string; caps: CapabilityProvider };
type Args = Record<string, unknown>;

export async function workspaceSize({ root, caps }: Workspace, args: Args, texts?: ReadonlyMap<string, string>) {
  if (args.path !== undefined && typeof args.path !== 'string') throw new Error('Expected a relative directory');
  const run = gitReader(root);
  return measureCodeSize({
    listTracked: async scope => (await run('ls-files', '-z', '--', scope)).split('\0'),
    head: async () => (await run('rev-parse', 'HEAD')).trim() || null,
    read: async path => {
      const cached = texts?.get(path);
      if (cached !== undefined) return cached;
      const file = await caps.repoRead!.readFile(path);
      return file.ok && !file.truncated ? file.content : undefined;
    },
  }, { scope: args.path as string | undefined, maxFiles: typeof args.maxFiles === 'number' && Number.isFinite(args.maxFiles)
    ? Math.floor(args.maxFiles) : undefined });
}

export const tracePort: RunEfficiencyPort = {
  analyze(raw, budgets) {
    const trace = parseRunOutcomeTrace(raw);
    if (!trace) throw new Error('Provide a workflow trace with a spans array');
    return { ...analyzeRunEfficiency({ trace, scopes: workflowOperationScopes(), budgets: efficiencyBudgetsOf(budgets) }) };
  },
};
