import { excludedPath, hasGeneratedLine } from './paths.mjs';
import { defineTool, type ToolResult } from '../tool.js';
import type { CapabilityProvider } from '../capabilities.js';

export type ScanSource = Pick<NonNullable<CapabilityProvider['repoRead']>, 'listFiles' | 'readFile' | 'readAnalysisInput'>;

const invalid = (error: string): ToolResult => ({ data: { ok: false, error }, isError: true });
const list = { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 256 };
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.length <= 256
  && v.every(s => typeof s === 'string' && s.trim() && s.length <= 1024);

const safe = (path: string) => !/[\\:\0\r\n]/.test(path) && !path.split('/').some(p => !p || p === '.' || p === '..');

export interface PreparedScan {
  dependencies?: ReadonlyMap<string, string>;
  partial?: boolean;
  paths?: string[];
  texts: ReadonlyMap<string, string>;
  scope: 'repo' | 'product';
  rules?: string[];
}

/** Keep the same result limit on both sides of a host's worker boundary. */
export async function scanPrepared({ texts, scope, rules, dependencies, partial, paths }: PreparedScan, signal?: AbortSignal) {
  const { scanTexts } = await import('./engine.js');
  const syntaxErrors = new Set<string>();
  const rows = await scanTexts(texts, scope, rules, signal, syntaxErrors, dependencies, partial);
  const findings = paths ? rows.filter(row => paths.some(p => row.file === p || row.file.startsWith(p + '/'))) : rows;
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
    let skipped = 0, size = 0, extra = 0;
    const { projectRules, supportingFile, supportLimit } = await import('./projectRules.mjs');
    const selected = projectRules.filter(r => scope === 'repo' && rules?.includes(r.id));
    const onlyProject = !!rules && rules.every(id => selected.some(r => r.id === id));
    const inScope = (path: string) => !paths || paths.some(p => path === p || path.startsWith(p + '/'));
    const listed = [...new Set(listing.paths)].sort().filter(path => safe(path) && !excludedPath(path));
    const candidates = listed.filter(path => inScope(path) && (!onlyProject || selected.some(r => r.accepts(path))));
    if (paths && !candidates.length) return invalid('No matching workspace files');
    // Explicit cross-file checks need their catalogs and migration tracks even
    // when a path filter selects only the component or declaration being checked.
    const required = new Set(listed.filter(file => selected.some(r => r.whole ? r.accepts(file) : r.support?.(file))));
    const dependencies = new Map<string, string>();
    const inputs = new Set([...required, ...candidates]);
    if (selected.some(r => r.whole) && listing.truncated) return invalid('Cross-file checks require a complete project listing');
    let read = 0, ordinary = 0, omitted = 0;
    for (const path of inputs) {
      signal?.throwIfAborted();
      const needed = required.has(path);
      if (needed && (read >= 20_000 || extra >= 64_000_000)) return invalid('Project input limit exceeded');
      const local = !onlyProject || selected.some(r => !r.whole && r.accepts(path) && !r.support?.(path));
      const regular = inScope(path) && local && ordinary < 500 && size < 4_000_000;
      if (!needed && !regular) break;
      if (needed && local && inScope(path) && !regular) omitted++;
      const support = selected.some(r => r.support?.(path));
      const file = support && repo.readAnalysisInput ? await repo.readAnalysisInput(path) : await repo.readFile(path);
      read++;
      if (regular) ordinary++;
      const text = file.content;
      if (!file.ok || file.truncated || text === undefined || text.length > (support ? supportLimit : 1_000_000) || (text.includes('\0') && !(onlyProject && selected.some(r => r.id === 'check:source'))) || (!needed && hasGeneratedLine(text) && !supportingFile(path))) {
        if (needed) return invalid('Missing or incomplete project input ' + path);
        skipped++;
        continue;
      }
      if (needed && selected.some(rule => rule.accepts(path) && (!rule.retain || rule.retain(path, text)))) {
        extra += text.length;
        dependencies.set(path, text);
      }
      if (regular && needed && hasGeneratedLine(text) && !supportingFile(path)) omitted++;
      else if (regular) {
        size += text.length;
        texts.set(path, text);
      }
    }
    const remaining = inputs.size - read + omitted;
    const snapshot = selected.length ? new Map([...texts, ...dependencies]) : texts;
    const partial = !!listing.truncated || !!skipped || remaining > 0;
    if (selected.some(r => r.ready && !r.ready(snapshot))) {
      return invalid('Missing or incomplete project inputs for ' + selected.map(r => r.id).join(', '));
    }
    const prepared: PreparedScan = {
      texts, scope, ...(rules ? { rules } : {}),
      ...(paths && dependencies.size ? { paths } : {}),
      ...(dependencies.size ? { dependencies } : {}),
      ...(partial || paths && !rules ? { partial: true } : {}),
    };
    const { total, findings, syntaxErrors } = await compute(prepared, signal);
    return { data: { ok: true, scope, scanned: read - skipped, skipped, remaining, total,
      ...(syntaxErrors.length ? { syntaxErrors } : {}),
      truncated: syntaxErrors.length > 0 || partial || total > findings.length, findings } };
  } catch {
    signal?.throwIfAborted();
    return invalid('Workspace scan failed');
  }
}

export const scanTool = defineTool({
  name: 'scan', requires: ['repo.read'],
  workspace: { batch: 'auto' },
  description: 'Read-only deterministic workspace scan. Filter by exact rule IDs and relative file or directory paths. Repo includes product checks. Narrow paths when results are truncated. Use analyze_run_delta for before/after comparisons.',
  parameters: { type: 'object', properties: { scope: { type: 'string', enum: ['repo', 'product'] }, rules: list, paths: list } },
  execute: (args, ctx) => scanWorkspace(args, ctx.caps.repoRead, ctx.signal),
});
