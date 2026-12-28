import { excludedPath, hasGeneratedLine } from './paths.mjs';
import { defineTool, type ToolResult } from '../tool.js';
import type { CapabilityProvider } from '../capabilities.js';

export type ScanSource = Pick<NonNullable<CapabilityProvider['repoRead']>, 'listFiles' | 'readFile'>;

const invalid = (error: string): ToolResult => ({ data: { ok: false, error }, isError: true });
const list = { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 256 };
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= 256
  && v.every(s => typeof s === 'string' && s.trim() && s.length <= 1024);

const safe = (path: string) => !/[\\:\0\r\n]/.test(path) && !path.split('/').some(p => !p || p === '.' || p === '..');

export interface PreparedScan {
  texts: ReadonlyMap<string, string>;
  scope: 'repo' | 'product';
  rules?: string[];
}

/** Keep the same result limit on both sides of a host's worker boundary. */
export async function scanPrepared({ texts, scope, rules }: PreparedScan, signal?: AbortSignal) {
  const { scanTexts } = await import('./engine.js');
  const syntaxErrors = new Set<string>();
  const findings = await scanTexts(texts, scope, rules, signal, syntaxErrors);
  return { total: findings.length, findings: findings.slice(0, 100), syntaxErrors: [...syntaxErrors] };
}

export async function scanWorkspace(args: Record<string, unknown>, repo: ScanSource | undefined, signal?: AbortSignal, compute = scanPrepared): Promise<ToolResult> {
  const { scope = 'repo', rules, paths } = args;
  if (!repo) return invalid('Workspace read capability unavailable');
  if (Object.keys(args).some(k => !['scope', 'rules', 'paths'].includes(k)) ||
      (scope !== 'repo' && scope !== 'product') || (rules !== undefined && !strings(rules)) ||
      (paths !== undefined && (!strings(paths) || !paths.every(safe)))) return invalid('Invalid scan scope, rules or paths');
  try {
    signal?.throwIfAborted();
    const { availableRules } = await import('./engine.js');
    const known = availableRules(scope);
    if (rules?.some(id => !known.has(id))) return invalid('Unknown rule for this scope');
    const listing = await repo.listFiles(undefined, undefined, { unbounded: true });
    if (!listing.ok || !listing.paths) return invalid('Workspace listing failed');
    const texts = new Map<string, string>();
    let skipped = 0, size = 0;
    const candidates = [...new Set(listing.paths)].sort().filter(path => safe(path) && !excludedPath(path)
      && (!paths || paths.some(p => path === p || path.startsWith(p + '/'))));
    if (paths && !candidates.length) return invalid('No matching workspace files');
    for (const path of candidates) {
      signal?.throwIfAborted();
      if (size >= 4_000_000 || texts.size + skipped >= 500) break;
      const file = await repo.readFile(path);
      const text = file.content;
      if (!file.ok || file.truncated || text === undefined || text.length > 1_000_000 || text.includes('\0') || hasGeneratedLine(text)) {
        skipped++;
        continue;
      }
      size += text.length;
      texts.set(path, text);
    }
    const { total, findings, syntaxErrors } = await compute({ texts, scope, ...(rules ? { rules } : {}) }, signal);
    const remaining = candidates.length - texts.size - skipped;
    return { data: { ok: true, scope, scanned: texts.size, skipped, remaining, total,
      ...(syntaxErrors.length ? { syntaxErrors } : {}),
      truncated: syntaxErrors.length > 0 || !!listing.truncated || remaining > 0 || total > findings.length, findings } };
  } catch {
    signal?.throwIfAborted();
    return invalid('Workspace scan failed');
  }
}

export const scanTool = defineTool({
  name: 'scan', requires: ['repo.read'],
  description: 'Read-only deterministic workspace scan. Filter by exact rule IDs and relative file or directory paths. Repo includes product checks. Narrow paths when results are truncated. Use analyze_run_delta for before/after comparisons.',
  parameters: { type: 'object', properties: { scope: { type: 'string', enum: ['repo', 'product'] }, rules: list, paths: list } },
  execute: (args, ctx) => scanWorkspace(args, ctx.caps.repoRead, ctx.signal),
});
