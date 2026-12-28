import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sharedSymbolIndex } from '../node-symbols.js';
import { nodeWorkspaceFs } from '../node-workspace.js';
import { createRepoCapabilities } from '../workspace.js';
import { HARD_MEASURE_MAX_FILES } from '../measureCodeSize.js';
import { SNAPSHOT_RULES, type Finding } from '../scan/engine.js';
import { createWorkspaceMcpTools } from './index.js';
import { workspaceSize } from './analysis.js';
import { runWorkspaceBatch } from './batch.js';

interface Snapshot {
  findings: Finding[];
  analyzerStatus: { status: string }[];
  texts: ReadonlyMap<string, string>;
}

/** Reuse the complete CLI scan. Never replace it with the bounded chat scan. */
export async function runAll(root: string, out: string, inputs: Record<string, unknown>, snapshot: Snapshot) {
  const { repoRead } = createRepoCapabilities(nodeWorkspaceFs(root));
  const caps = {
    repoRead, symbols: sharedSymbolIndex(root),
    capabilities: new Set(['repo.read', 'repo.search', 'repo.symbols', 'source.compare'] as const),
  };
  const tools = createWorkspaceMcpTools(() => ({ root, caps }), { capabilities: caps.capabilities })
    .filter(tool => tool.name !== 'workspace__run_all');
  const ok = snapshot.analyzerStatus.every(row => row.status === 'ok');
  const counts = new Map([
    ['workspace__scan', snapshot.findings.length],
    ['workspace__architecture', snapshot.findings.filter(f => SNAPSHOT_RULES.includes(f.ruleId)).length],
    ['workspace__duplicates', snapshot.findings.filter(f => f.ruleId === 'duplicate-implementation').length],
  ]);
  const bound = tools.map(tool => {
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
