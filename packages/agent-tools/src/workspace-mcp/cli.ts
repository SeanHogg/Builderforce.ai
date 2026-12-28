import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withInProcessMcp } from '@seanhogg/builderforce-mcp/server';
import { createWorkspaceMcpServer } from './index.js';
import { localTools } from './local.js';
import { HARD_MEASURE_MAX_FILES } from '../measureCodeSize.js';
import { SNAPSHOT_RULES, type Finding } from '../scan/engine.js';
import { workspaceSize } from './analysis.js';
import { runWorkspaceBatch } from './batch.js';

/** Shell-only agents get the same discovery, access checks and result policy as MCP clients. */
export async function runOne(root: string, tool: string, args: Record<string, unknown>) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('Expected an argument object');
  const name = tool.startsWith('workspace__') ? tool : 'workspace__' + tool;
  return withInProcessMcp(createWorkspaceMcpServer(localTools(root).tools), async client => {
    if (tool === 'list') return { ok: true, data: (await client.listTools()).tools };
    const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 180_000 });
    const data = result.structuredContent as Record<string, unknown> | undefined;
    return { ok: !result.isError && data?.ok !== false && !data?.error, data: data ?? result.content };
  });
}

interface Snapshot {
  findings: Finding[];
  analyzerStatus: { status: string }[];
  texts: ReadonlyMap<string, string>;
}

/** Reuse the complete CLI scan. Never replace it with the bounded chat scan. */
export async function runAll(root: string, out: string, inputs: Record<string, unknown>, snapshot: Snapshot) {
  const { caps, tools } = localTools(root);
  const ok = snapshot.analyzerStatus.every(row => row.status === 'ok');
  const counts = new Map([
    ['workspace__scan', snapshot.findings.length],
    ['workspace__architecture', snapshot.findings.filter(f => SNAPSHOT_RULES.includes(f.ruleId)).length],
    ['workspace__duplicates', snapshot.findings.filter(f => f.ruleId === 'duplicate-implementation').length],
  ]);
  const bound = tools.filter(tool => tool.batch).map(tool => {
    if (inputs && Object.hasOwn(inputs, tool.name)) return tool;
    const total = counts.get(tool.name);
    if (total !== undefined) return { ...tool, run: async () => ({ ok, total, scanned: snapshot.texts.size }) };
    if (tool.name === 'workspace__measure_code_size') return {
      ...tool, run: () => workspaceSize({ root, caps }, { maxFiles: HARD_MEASURE_MAX_FILES }, snapshot.texts),
    };
    return tool;
  });
  const report = await runWorkspaceBatch(bound, { inputs });
  const path = join(out, 'agent-tools.json');
  writeFileSync(path, JSON.stringify(report, null, 2) + '\n');
  for (const row of report.results) {
    console.log(row.status.padEnd(12), row.tool, row.detail ?? (row.summary ? JSON.stringify(row.summary) : ''));
  }
  console.log(`Agent Tools ran ${report.ran}, failed ${report.failed}, skipped ${report.skipped}. Report: ${path}`);
  return report;
}
