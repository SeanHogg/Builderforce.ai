import { promptRule } from './promptRule.mjs';
import { canvasToolRule } from './canvasToolRule.mjs';
import { dataModelRules } from './dataModelRules.mjs';
import { contractRule } from './contractRule.mjs';
import { usageCountRule } from './usageCountRule.mjs';
import { sweptRule } from './sweptRule.mjs';
import { migrationRules } from './migrationRules.mjs';
import { workerRules } from './resolveWorkerModule.mjs';
import { burnrateRule } from './burnratePolicyRule.mjs';
import { triggerRule } from './triggerRule.mjs';
import { domainRules } from './domainRules.mjs';
import { ownershipRules } from './ownershipRules.mjs';
import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';
import { isTestSourceName } from '../../../scripts/lib/moduleNames.mjs';
import { stripComments } from '../../../scripts/lib/stripComments.mjs';
import { scanExecutionStatusWrites } from './executionLandingScan.mjs';

/** The two modules allowed to spell a secret chain out. */
const OWNERS = new Set([
  'src/application/integrations/integrationCredentialSecret.ts',
  'src/application/integrations/credentialCrypto.ts',
]);

/** An inline `<recv>.INTEGRATION_ENCRYPTION_SECRET ?? <recv>.JWT_SECRET` chain. */
const INLINE_CHAIN = /INTEGRATION_ENCRYPTION_SECRET\s*\?\?[\s\S]{0,40}?JWT_SECRET/;
/** A private re-declaration of either resolver. */
const LOCAL_HELPER = /\b(?:function|const)\s+(?:credentialSecret|integrationCredentialSecret|gitSecret)\b/;

/** file (relative to src, POSIX) -> why a direct write is allowed there. */
const ALLOWED = new Map([
  ['application/audit/toolAuditWrite.ts', 'the writer itself'],
]);

const TABLE = 'toolAuditEvents';
/** Raw SQL writes: `INSERT INTO tool_audit_events` / `UPDATE tool_audit_events` in a sql template or a db.execute string. */
const RAW_WRITE = /\b(?:insert\s+into|update)\s+(?:"?[\w]+"?\.)?"?tool_audit_events"?/gi;

/**
 * Every local name the table can be written through: the export itself (`toolAuditEvents`, `schema.toolAuditEvents`),
 * an aliased import (`import { toolAuditEvents as t }`), and a variable bound to it (`const t = toolAuditEvents`).
 */
function tableNames(text) {
  const names = new Set([TABLE]);
  for (const m of text.matchAll(new RegExp(`\\b${TABLE}\\s+as\\s+(\\w+)`, 'g'))) names.add(m[1]);
  // A destructured alias: `const { toolAuditEvents: t } = schema`, `const { a, toolAuditEvents: t } = ...`.
  for (const m of text.matchAll(new RegExp(`\\b${TABLE}\\s*:\\s*(\\w+)`, 'g'))) names.add(m[1]);
  for (const m of text.matchAll(new RegExp(`\\b(?:const|let|var)\\s+(\\w+)\\s*=\\s*(?:\\w+\\.)?${TABLE}\\b(?!\\s*[.(\\[])`, 'g'))) names.add(m[1]);
  return [...names];
}

/** Offsets of every write to the table in `text`: `insert(<name>)`, `update(<name>).set(`, raw INSERT/UPDATE SQL. */
function writeOffsets(text) {
  const offsets = [];
  const names = tableNames(text).map((n) => `(?:\\w+\\.)?${n}`).join('|');
  const insertRe = new RegExp(`\\binsert\\(\\s*(?:${names})\\s*\\)`, 'g');
  for (const m of text.matchAll(insertRe)) offsets.push(m.index);
  // Raw SQL is matched on comment-stripped text: a comment that mentions "update tool_audit_events" is not a write.
  for (const m of stripComments(text).matchAll(RAW_WRITE)) offsets.push(m.index);
  // An UPDATE can store a secret only by writing `args` / `result`; blanking them (`{ args: null, result: null }`, the retention
  // sweep) or touching other columns stores nothing. A spread in the set body (`.set({ ...patch })`) can carry them unseen: flagged.
  for (const m of text.matchAll(new RegExp(`\\bupdate\\(\\s*(?:${names})\\s*\\)\\s*\\.set\\(`, 'g'))) {
    const setBody = text.slice(m.index + m[0].length, m.index + m[0].length + 1000).split(/\)\s*\.(?:where|returning)\b/)[0];
    if (/\.\.\./.test(setBody) || /\b(?:args|result)\s*:(?!\s*null\b)/.test(setBody)) offsets.push(m.index);
  }
  return offsets;
}

const roots = ['api/src', 'frontend/src'];
const extensions = new Set(['.ts', '.tsx', '.js', '.mjs']);
const forbidden = [
  { label: 'legacy host BI configuration', pattern: /\bhostBi\b/ },
  { label: 'retired host BI endpoint', pattern: /\/api\/bi\/config\b/ },
  { label: 'BurnRateOS network URL', pattern: /https?:\/\/[^\s'"`]*burnrateos\.com\/(?:api|v1)\b/i },
];

const src = ['api/src'];
const production = path => path.startsWith('api/src/') && path.endsWith('.ts') && !isTestSourceName(path);
const at = (text, offset) => text.slice(0, offset).split('\n').length;

const BANNED = '@neondatabase/serverless';
/** The package named as a QUOTED module specifier — i.e. actually imported/mocked. */
const SPECIFIER = new RegExp(`['"\`]${BANNED.replace('/', '\\/')}['"\`]`);

const TRANSACTION_CALL = /\.transaction\(\s*async\b/;
const INFRA_IMPORT = /^\s*import\s+(?!type\b)[^;]*?\bfrom\s+['"](?:(?:\.\.\/)+|@\/)infrastructure\//m;
const PRESENTATION_IMPORT =
  /^\s*import\s+(?!type\b)[^;]*?\bfrom\s+['"](?:(?:\.\.\/)+|@\/)presentation\/|\bimport\(\s*['"](?:(?:\.\.\/)+|@\/)presentation\//m;

function layering(name, folders, pattern, hint) {
  const rule = sourceRule('check:' + name, src, file => production(file) && folders.includes(file.split('/')[2]), (file, text, report) => {
    const match = pattern.exec(text);
    if (match) report(at(text, match.index), hint, file.slice('api/src/'.length));
  });
  return { ...rule, ratchet: {
    name: 'check-' + name, baseline: 'api/scripts/.' + name + '-baseline.txt', decisions: {},
    unit: 'layer violations', header: hint, fixHint: hint, strict: true,
  } };
}

export const apiSourceRules = [
  ...ownershipRules,
  ...domainRules,
  ...dataModelRules,
  usageCountRule,
  contractRule,
  sweptRule,
  ...workerRules,
  promptRule,
  canvasToolRule,
  ...migrationRules,
  burnrateRule,
  triggerRule,
  layering('layering', ['presentation'], INFRA_IMPORT, 'Move the database access into an application service.'),
  layering('application-layering', ['application', 'domain', 'infrastructure'], PRESENTATION_IMPORT, 'Move shared logic out of presentation.'),
  sourceRule('check:db-access', src, path => path.startsWith('api/src/') && path.endsWith('.ts'), (file, text, report) => {
    if (file === 'api/src/infrastructure/database/connection.ts') return;
    text.split('\n').forEach((line, i) => {
      if (SPECIFIER.test(line)) report(i + 1, 'Use buildDatabase(env) instead of importing the raw database driver.');
      if (!file.endsWith('.test.ts') && TRANSACTION_CALL.test(line)) report(i + 1, 'Use inTransaction on HTTP handles.');
    });
  }),
  sourceRule('check:credential-secret', src, file => production(file) && !file.endsWith('.spec.ts'), (file, text, report) => {
    if (OWNERS.has(file.slice('api/'.length))) return;
    const code = stripComments(text);
    const inline = INLINE_CHAIN.exec(code);
    if (inline) report(at(code, inline.index), 'Call integrationCredentialSecret(env) for integration credentials.');
    const helper = LOCAL_HELPER.exec(code);
    if (helper) report(at(code, helper.index), 'Import the shared credential resolver.');
  }),
  sourceRule('check:tool-audit-writes', src, production, (file, text, report) => {
    if (ALLOWED.has(file.slice('api/src/'.length))) return;
    for (const offset of writeOffsets(text)) report(at(text, offset), 'Use insertToolAudit to redact arguments and results.');
  }),
  sourceRule('check:execution-landing', src, production, (file, text, report) => {
    if (file === 'api/src/infrastructure/repositories/ExecutionRepository.ts') return;
    for (const hit of scanExecutionStatusWrites(text)) {
      const offset = text.indexOf(hit.snippet);
      report(offset < 0 ? 0 : at(text, offset), 'Write execution status through ExecutionRepository (' + hit.kind + ').');
    }
  }),
  sourceRule('check:no-burnrate-runtime', roots, path => roots.some(root => path.startsWith(root + '/'))
    && extensions.has(path.slice(path.lastIndexOf('.'))) && !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path), (_file, text, report) => {
    text.split(/\r?\n/).forEach((line, i) => {
      for (const rule of forbidden) if (rule.pattern.test(line)) report(i + 1, rule.label);
    });
  }),
];
