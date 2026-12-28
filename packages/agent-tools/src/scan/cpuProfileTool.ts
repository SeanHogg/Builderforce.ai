import { toolOutputCap } from '@builderforce/tool-output-policy';
import { defineTool } from '../tool.js';

const name = 'analyze_cpu_profile';
const pathSchema = { type: 'string', description: 'Workspace-relative Node or Chrome V8 .cpuprofile file.' };

function validPath(path: unknown): path is string {
  return typeof path === 'string' && path.length <= 1024 && path.endsWith('.cpuprofile')
    && !/[\\:\x00-\x1f]/.test(path) && path.split('/').every(part => part && part !== '.' && part !== '..');
}

export const analyzeCpuProfileTool = defineTool({
  name,
  workspace: { batch: 'input' },
  requires: ['repo.read'],
  description: 'Rank sampled CPU hotspots and optimization candidates in a saved V8 profile. Optionally compare to an earlier profile of the same workload. Reads files only. No code execution.',
  parameters: {
    type: 'object', required: ['profile'],
    properties: { profile: pathSchema, before: pathSchema, limit: { type: 'integer', minimum: 1, maximum: 25 } },
  },
  async execute(args, ctx) {
    const { profile, before, limit = 10 } = args;
    const fail = (error: string) => ({ data: { ok: false, error }, isError: true as const });
    if (!validPath(profile) || (before !== undefined && !validPath(before))
      || typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 25
      || Object.keys(args).some(key => !['profile', 'before', 'limit'].includes(key))) return fail('Invalid profile path or limit');
    const repo = ctx.caps.repoRead;
    if (!repo) return fail('Workspace read capability unavailable');
    const { supportLimit } = await import('./projectRules.mjs');
    const read = async (path: string) => {
      ctx.signal?.throwIfAborted();
      const file = repo.readAnalysisInput ? await repo.readAnalysisInput(path) : await repo.readFile(path);
      ctx.signal?.throwIfAborted();
      if (!file.ok || file.truncated || !file.content || file.content.length > supportLimit) throw new Error('Incomplete profile');
      return JSON.parse(file.content);
    };
    try {
      const { profileReport } = await import('./cpuProfileReport.js');
      const data = profileReport(await read(profile), before ? await read(before) : undefined, limit);
      const cap = toolOutputCap(name);
      if (JSON.stringify(data).length <= cap) return { data };
      // Keep the highest-ranked entries in each section and return valid JSON.
      const bounded = { ...data, truncated: true };
      while (JSON.stringify(bounded).length > cap) {
        const sections = [bounded.hotspots, bounded.findings];
        const changes = 'changes' in bounded ? bounded.changes : [];
        if (changes.length >= Math.max(...sections.map(rows => rows.length))) changes.pop();
        else if (bounded.findings.length >= bounded.hotspots.length) bounded.findings.pop();
        else bounded.hotspots.pop();
      }
      return { data: bounded };
    } catch {
      ctx.signal?.throwIfAborted();
      return fail('Expected a readable, complete V8 CPU profile within the host read limit (up to 4 MiB)');
    }
  },
});
