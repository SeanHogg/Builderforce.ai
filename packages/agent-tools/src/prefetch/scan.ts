import { scanWorkspace, type ScanSource } from '../scan/tool.js';
import type { PrefetchOutput, PrefetchRow, PrefetchRunner } from './contract.js';
import { capOutput } from './exec.js';

export const SCAN_ROW: PrefetchRow = {
  id: 'scan', slash: '/scan', kind: 'answer', sideEffect: 'read', surfaces: ['vscode', 'onprem', 'cloud', 'web'],
  examples: ['scan the workspace for code quality issues'], budgetMs: 120_000, labelKey: 'prefetch.action.scan',
};

export async function runScanAction(args: Record<string, unknown>, repo: ScanSource | undefined, signal?: AbortSignal, compute?: Parameters<typeof scanWorkspace>[3]): Promise<PrefetchOutput> {
  const { data } = await scanWorkspace(args, repo, signal, compute);
  const rows = data.findings as import('../scan/engine.js').Finding[] | undefined;
  const text = rows ? [JSON.stringify({ scanned: data.scanned, skipped: data.skipped, total: data.total, truncated: data.truncated }),
    ...rows.map(f => f.file + ':' + f.line + ' ' + f.ruleId + ' ' + f.message)].join('\n') : String(data.error);
  return { actionId: SCAN_ROW.id, data, text: capOutput(text) };
}

export function scanRunner(read: () => ScanSource | undefined): PrefetchRunner {
  return {
    async run(request, signal) {
      const raw = request.trim().replace(/^\/scan(?:\s+|$)/, '');
      const args: Record<string, unknown> = {};
      if (raw && raw !== request.trim()) {
        for (const token of raw.replace(/--(scope|rules|paths)\s+/g, '--$1=').split(/\s+/)) {
          const field = /^(?:--)?(scope|paths|rules)=(.+)$/.exec(token);
          if (!field) return { actionId: 'scan', text: '/scan --scope repo --rules sync-io --paths src' };
          args[field[1]!] = field[1] === 'scope' ? field[2] : field[2]!.split(',');
        }
      }
      return runScanAction(args, read(), signal);
    },
  };
}
