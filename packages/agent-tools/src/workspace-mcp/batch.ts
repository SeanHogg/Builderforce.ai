import type { WorkspaceMcpTool } from './index.js';

type Args = Record<string, unknown>;
type Status = 'ran' | 'failed' | 'needs-input' | 'unavailable' | 'excluded';
type Row = { tool: string; status: Status; detail?: string; summary?: Args };
const record = (value: unknown): value is Args => !!value && typeof value === 'object' && !Array.isArray(value);

export function batchSchema(tools: readonly WorkspaceMcpTool[]) {
  const properties: Args = {};
  for (const tool of tools) {
    if (!tool.batch || tool.effect !== 'read') continue;
    properties[tool.name] = { type: 'object', description: 'Arguments for ' + tool.name + ' without projectRoot' };
  }
  return { type: 'object', properties: {
    inputs: { type: 'object', description: 'Optional arguments keyed by workspace__ tool name. The outer workspace applies to every call.',
      properties, additionalProperties: false },
  } };
}

// Keep the aggregate bounded. File contents, prompts and user-supplied traces stay out of the report.
function summarize(result: Args): Args {
  const summary: Args = {};
  for (const key of ['ok', 'status', 'scanned', 'total', 'truncated', 'remaining', 'partial', 'scope', 'verdict', 'count']) {
    const value = result[key];
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string' && value.length <= 80) summary[key] = value;
  }
  for (const key of ['findings', 'matches', 'paths', 'commits', 'signals', 'results', 'skipped', 'hotspots', 'checked', 'errors', 'staged', 'unstaged', 'untracked', 'conflicted', 'rules']) {
    if (Array.isArray(result[key])) summary[key] = result[key].length;
  }
  if (record(result.verdict) && typeof result.verdict.ok === 'boolean') summary.gatePassed = result.verdict.ok;
  if (typeof result.diff === 'string') summary.diffChars = result.diff.length;
  if (record(result.summary)) {
    for (const [key, value] of Object.entries(result.summary)) if (typeof value === 'number') summary[key] = value;
  }
  if (typeof result.map === 'string') summary.mapChars = result.map.length;
  return summary;
}

/** Only explicitly batchable reads are eligible. Resolve the workspace once in the host. */
export async function runWorkspaceBatch(tools: readonly WorkspaceMcpTool[], args: Args) {
  const inputs = args.inputs === undefined ? {} : args.inputs;
  if (!record(inputs) || Object.keys(args).some(key => key !== 'inputs')) throw new Error('Expected an inputs object');
  for (const [name, value] of Object.entries(inputs)) {
    const target = tools.find(tool => tool.name === name);
    if (!target?.batch || target.effect !== 'read' || !record(value) || 'projectRoot' in value)
      throw new Error('Invalid or ineligible batch input: ' + name);
  }
  const results: Row[] = [];
  for (const tool of tools) {
    const name = tool.name;
    if (tool.effect !== 'read' || !tool.batch) {
      results.push({ tool: name, status: 'excluded' });
      continue;
    }
    const input = inputs[name] as Args | undefined;
    if (!input && tool.batch === 'input') {
      results.push({ tool: name, status: 'needs-input' });
      continue;
    }
    try {
      if (tool.available && !await tool.available()) {
        results.push({ tool: name, status: 'unavailable' });
        continue;
      }
      const value = await tool.run(input ?? {});
      const result = record(value) ? value : {};
      const unavailable = result.status === 'unavailable';
      const failed = result.ok === false || typeof result.error === 'string';
      results.push({ tool: name, status: unavailable ? 'unavailable' : failed ? 'failed' : 'ran',
        ...(failed && typeof result.error === 'string' ? { detail: result.error.slice(0, 180) } : {}),
        summary: summarize(result) });
    } catch (error) {
      results.push({ tool: name, status: 'failed', detail: String(error).slice(0, 180) });
    }
  }
  const ran = results.filter(row => row.status === 'ran').length;
  const failed = results.filter(row => row.status === 'failed').length;
  return { ok: ran > 0 && !failed, ran, failed, skipped: results.length - ran - failed, results };
}
