import { defineTool, type ToolDefinition } from './tool.js';
import { guardSchema, pathFilter } from './portable-analysis.js';
import { verifyWrittenFiles } from './run-guards/sourcePolicy.js';
import { detectPlaceholderMarkers } from './run-guards/placeholders.js';
import { createEvidenceLedger, type FileEvidence } from './run-guards/evidence/ledger.js';
import { DEFAULT_EVIDENCE_POLICY, outgoingGate, reviewGate, type OutgoingFile } from './run-guards/evidence/gates.js';
import type { ReviewVerdict } from './run-guards/evidence/reviewVerdict.js';
import { SCAN_PROFILES, scanText, type ScanProfileId } from './code-shield/index.js';

type Args = Record<string, unknown>;
const str = { type: 'string', minLength: 1 };
const strings = { type: 'array', items: str };
const bool = { type: 'boolean' };
const object = (properties: Args, required = Object.keys(properties)) => ({ type: 'object' as const, properties, required });
const rows = (properties: Args) => ({ type: 'array', maxItems: 500, items: object(properties) });
const text = { type: 'string', maxLength: 1_000_000 };
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(v => typeof v === 'string');
const invalid = (error: string) => ({ ok: false, error });

function shield({ profile = 'visualizer', path, content, rules }: Args) {
  if (typeof profile !== 'string' || !Object.hasOwn(SCAN_PROFILES, profile)) return invalid('Unknown profile');
  const selected = SCAN_PROFILES[profile as ScanProfileId];
  const ids = [...new Set(selected.ruleSets.flat().map(rule => rule.id))];
  if (selected.manifest) ids.push('manifest');
  if (rules !== undefined && (!isStrings(rules) || !rules.length || rules.some(id => !ids.includes(id))))
    return invalid('Select one or more detector IDs from this profile');
  if (content === undefined && path === undefined) return { ok: true, profile, rules: ids };
  if (typeof path !== 'string' || !path || typeof content !== 'string' || content.length > text.maxLength)
    return invalid('Provide path and content up to one million characters');
  const findings = scanText({ path, content }, profile as ScanProfileId, undefined, rules ? new Set(rules as string[]) : undefined);
  return { ok: true, profile, total: findings.length, findings: findings.slice(0, 100), truncated: findings.length > 100 };
}

// Replay is advisory. These ledgers never leave the call or certify a live run.
function evidence({ files, evidence = [] }: Args) {
  if (!Array.isArray(files) || !files.length || files.length > 500 ||
      files.some(f => !f || !f.absPath || typeof f.absPath !== 'string' || !f.hash || typeof f.hash !== 'string' ||
        typeof f.isNew !== 'boolean' || typeof f.deleted !== 'boolean') ||
      !Array.isArray(evidence) || evidence.length > 500 ||
      evidence.some(e => !e || typeof e.path !== 'string' || typeof e.contentHash !== 'string' ||
        !Array.isArray(e.checks) || e.checks.some((c: Args) => !c || !isStrings(c.findings) ||
          !['pass', 'fail', 'unavailable'].includes(String(c.outcome))))) return invalid('Invalid outgoing files or evidence');
  return { ok: true, simulation: true, verdict: outgoingGate(files as OutgoingFile[],
    createEvidenceLedger(evidence as FileEvidence[]), DEFAULT_EVIDENCE_POLICY) };
}

function review({ review, authors, diffHash }: Args) {
  const r = review as ReviewVerdict | undefined;
  if (!isStrings(authors) || typeof diffHash !== 'string' || !diffHash ||
      (r !== undefined && (!r || !isStrings(r.findings) || typeof r.reviewerModel !== 'string' ||
        typeof r.diffHash !== 'string' || !['approved', 'changes_requested'].includes(r.verdict))))
    return invalid('Invalid authors, diff hash or review');
  return { ok: true, simulation: true, verdict: reviewGate(r, authors, diffHash) };
}

const check = (name: string, description: string, parameters: ReturnType<typeof object>, run: (args: Args) => Args) =>
  defineTool({ name, description, parameters, workspace: { batch: 'input' },
    async execute(args) { return { data: run(args) }; } });

const checkRecord = { kind: str, name: str, outcome: str, exitCode: { type: ['number', 'null'] }, findings: strings, at: { type: 'number' } };

export const portableTools: ToolDefinition[] = [
  defineTool({ name: 'check_sources', description: 'Validate explicit workspace paths using JSON syntax, structural YAML and JS/TS source checks. Does not run CI.',
    requires: ['repo.read'], workspace: { name: 'run_checks', batch: 'input' },
    parameters: object({ paths: { ...strings, minItems: 1, maxItems: 100 } }),
    async execute({ paths }, ctx) {
      if (!isStrings(paths) || !paths.length || paths.length > 100 || paths.some(path => !path || /(^|[\\/])\.\.([\\/]|$)|^[\\/]|:/.test(path)))
        return { data: invalid('Provide 1 to 100 workspace-relative paths') };
      const unreadable: string[] = [];
      const result = await verifyWrittenFiles(async path => {
        const file = await ctx.caps.repoRead!.readFile(path);
        if (file.ok && !file.truncated && typeof file.content === 'string') return file.content;
        unreadable.push(path);
        return null;
      }, paths);
      return { data: { ...result, ...(unreadable.length ? { ok: false, error: 'Unable to read requested source files', unreadable } : {}), ...(result.skipped.length ? { partial: true } : {}) } };
    } }),
  defineTool({ name: 'graph', description: 'Query incoming and outgoing reference edges for a workspace file.',
    requires: ['repo.read'], workspace: { batch: 'input' }, parameters: object({ path: str }),
    async execute(args, ctx) {
      const { workspaceGraph } = await import('./workspace-mcp/repoMap.js');
      return { data: await workspaceGraph(ctx, args) };
    } }),
  ...(['architecture', 'duplicates'] as const).map(name => defineTool({ name,
    description: name === 'architecture' ? 'Find circular imports, partition violations and god modules.' :
      'Detect duplicate implementations in a bounded source snapshot.',
    parameters: { type: 'object', properties: pathFilter.properties }, requires: ['repo.read'], workspace: { batch: 'auto' },
    async execute(args, ctx) {
      const analysis = await import('./portable-analysis.js');
      return { data: await analysis[name](ctx, args) };
    } })),
  defineTool({ name: 'run_guards', description: 'Replay recorded calls through progress guards without executing them.',
    parameters: guardSchema, workspace: { batch: 'input' },
    async execute(args, ctx) { return { data: await (await import('./portable-analysis.js')).runGuards(ctx, args) }; } }),
  check('code_shield', 'List detector IDs with no input. Supply path and content to scan with selected rules.',
    object({ profile: { type: 'string', enum: Object.keys(SCAN_PROFILES) }, path: str, content: text, rules: strings }, []), shield),
  check('evidence_gate', 'Simulate outgoing evidence checks using supplied file hashes and check records.',
    object({ files: rows({ absPath: str, hash: str, isNew: bool, deleted: bool }),
      evidence: rows({ path: str, contentHash: str, checks: rows(checkRecord) }) }, ['files']), evidence),
  check('review_gate', 'Simulate independent review for a diff hash and author model IDs.',
    object({ authors: strings, diffHash: str, review: object({ reviewerModel: str, diffHash: str, verdict: str, findings: strings }) },
      ['authors', 'diffHash']), review),
  check('completion_guard', 'Find unfinished placeholder markers in supplied source text.', object({ text }), args => {
    if (typeof args.text !== 'string' || args.text.length > text.maxLength) return invalid('Expected bounded source text');
    const findings = detectPlaceholderMarkers(args.text);
    return { ok: true, findings, total: findings.length };
  }),
];
