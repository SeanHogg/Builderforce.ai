import { deltaLayerRule } from './deltaLayerRule.mjs';
import { roadmapRule, pinnedRule } from './roadmapRules.mjs';
import { sourceRule } from '../../packages/agent-tools/src/scan/sourceRule.mjs';
import { excludedPath } from '../../packages/agent-tools/src/scan/paths.mjs';
import { ownModelRefProblems, isGoverned } from './ownModelRef.mjs';
import { applyAllowlist, findViolations, kindsFor, SCOPED, UUID_ONLY } from './entityIdParsing.mjs';
import { ALLOWLIST } from '../entity-id-parsing.allowlist.mjs';

const OWNER = 'packages/agent-tools/src/';
const EXTS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs']);

const isTest = (rel) => /\.test\.[cm]?[jt]sx?$/.test(rel);

/**
 * Narrow, exact-path allowance: the Brain context's `isMutating` METHOD (the context value's public name)
 * delegates to `isBrainActionMutating` / the shared `isMutatingTool`. Tests are excluded by rule, not by list.
 */
const ISMUTATING_ALLOW = new Set(['packages/brain-embedded/src/BrainActionsContext.tsx']);

const FORBIDDEN = [
  { re: /\bfunction\s+evaluatePolicyGate\s*\(|\bconst\s+evaluatePolicyGate\s*=/, what: 'an evaluatePolicyGate definition' },
  { re: /\bTOOL_SIDE_EFFECT\s*=/, what: 'TOOL_SIDE_EFFECT =' },
  { re: /\bfunction\s+isMutatingTool\s*\(|\bconst\s+isMutatingTool\s*=/, what: 'an isMutatingTool definition' },
  // Name lists that decide "does this tool need confirmation / is it a read": the shared classifier owns them
  // (`HOST_READ_ONLY_TOOLS`, `READ_ONLY_ACTIONS`). Concurrency/dedupe allowlists (READ_ONLY_CLOUD_TOOLS, shell programs) are a different question.
  { re: /\bREAD_ONLY_(?:TOOLS|TOOL_NAMES|ACTIONS|TOOLSET)\b\s*(?::[^=]+)?=/, what: 'a READ_ONLY_TOOLS-style classification set' },
  {
    re: /\bfunction\s+isMutating\s*\(|\bconst\s+isMutating\s*=|\bisMutating\s*=\s*\(/,
    what: 'an isMutating classifier',
    skip: (rel) => isTest(rel) || ISMUTATING_ALLOW.has(rel),
  },
  {
    re: /\bmutating:\s*(?:true|false)\b/,
    what: 'a literal `mutating: true|false` tool def (use toolMutating(name, { mutates }))',
    only: (rel) => rel.startsWith('clients/vscode/src/') && !isTest(rel) && rel !== 'clients/vscode/src/toolMutating.ts',
  },
];


const isCandidate = (rel) =>
  EXTS.has(rel.slice(rel.lastIndexOf('.'))) &&
  !rel.endsWith('.map') &&
  !rel.includes('media/webview') &&
  !rel.startsWith('packages/brain-embedded/dist/') &&
  !rel.startsWith('.builderforce/');

const ROOTS = [
  'api/src',
  'api/scripts',
  'frontend/src',
  'packages',
  'clients/vscode/src',
  'clients/vscode/webview/src',
];

const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.css', '.md', '.sql']);

const entity = {
  id: 'check:entity-id-parsing', scope: 'repo', whole: true,
  targets: [...SCOPED, ...UUID_ONLY].map(p => p.slice(0, -1)),
  accepts: file => kindsFor(file).length > 0,
  ready: texts => [...texts.keys()].some(file => kindsFor(file).length),
  run(texts) {
    const rows = [];
    for (const [file, text] of texts) if (kindsFor(file).length) rows.push(...findViolations(file, text));
    const { violations, stale } = applyAllowlist(rows, ALLOWLIST);
    return [
      ...violations.map(({ file, line, kind }) => ({ file, line, message: 'Use entityId.ts for ' + kind + ' identifiers.' })),
      ...stale.map(({ file, kind }) => ({ file, line: 0, message: 'Remove stale ' + kind + ' entity ID exemption.' })),
    ];
  },
};

const code = path => isCandidate(path) && !excludedPath(path);
export const repositoryRules = [
  entity,
  deltaLayerRule,
  roadmapRule,
  pinnedRule,
  sourceRule('check:own-model-ref', ['.'], path => code(path) && isGoverned(path), (file, text, report) => {
    for (const hit of ownModelRefProblems({ files: [file], read: () => text })) report(hit.line, 'Use model-artifact helpers to construct model references.');
  }),
  sourceRule('check:single-tool-classifier', ['.'], path => code(path) && !path.startsWith(OWNER) && path !== 'scripts/lib/repositoryRules.mjs', (file, text, report) => {
    for (const { re, what, skip, only } of FORBIDDEN) {
      if (only && !only(file) || skip?.(file)) continue;
      const match = re.exec(text);
      if (match) report(text.slice(0, match.index).split('\n').length, 'Use the shared tool classifier. This file defines ' + what);
    }
  }),
  sourceRule('check:source', ROOTS, file => ROOTS.some(root => file.startsWith(root + '/')) &&
    !file.includes('/.vercel/') && EXTENSIONS.has(file.slice(file.lastIndexOf('.'))), (_file, text, report) => {
    const offset = text.indexOf('\0');
    if (offset >= 0) report(text.slice(0, offset).split('\n').length, 'Replace raw NUL bytes with escape sequences.');
  }),
];
