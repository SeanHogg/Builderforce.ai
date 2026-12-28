import { tenantOwnedTables, violationsIn } from './tenantScopeRules.mjs';
import { source } from './drizzleTables.mjs';

function counted(slug, separator, hint, inspect) {
  return {
    id: 'check:' + slug, scope: 'repo', targets: ['api/src'], accepts: source,
    ratchet: {
      name: 'check-' + slug, baseline: 'api/scripts/.' + slug + '-baseline.txt', strict: true, decisions: {},
      unit: 'files', header: hint, fixHint: hint,
    },
    run(texts) {
      const findings = [];
      const files = [...texts.keys()].filter(source);
      const check = inspect(files, texts);
      for (const file of files) {
        const path = file.slice('api/src/'.length);
        const hits = check(path, texts.get(file));
        const key = path + separator + hits.length;
        for (const hit of hits) findings.push({ file, key, ...hit });
      }
      return findings;
    },
  };
}

const project = counted('project-ownership', ' ', 'Use projectInTenant or loadProjectInTenant.', () => (path, text) => {
  if (path === 'application/project/projectOwnership.ts') return [];
  const hits = [];
  for (const stmt of text.matchAll(/[^;]+/g)) {
    if (!/\.select\(/.test(stmt[0])) continue;
    if (!/\.from\(projects\)/.test(stmt[0])) continue;
    if (!/eq\(projects\.id,/.test(stmt[0])) continue;
    if (!/eq\(projects\.tenantId,/.test(stmt[0])) continue;
    hits.push({ line: text.slice(0, stmt.index).split('\n').length, message: 'Inline project ownership query.' });
  }
  return hits;
});

function owned(files, texts) {
  return tenantOwnedTables(files.filter(f => texts.get(f).includes('pgTable')).map(f => texts.get(f)).join('\n'));
}

const tenant = counted('tenant-scope', ':', 'Scope tenant queries or document a specific exemption.', (files, texts) => {
  const tables = owned(files, texts);
  return (path, text) => {
    if (path === 'infrastructure/database/schema.ts' || path.startsWith('infrastructure/database/schema/')) return [];
    return violationsIn(text, tables).map(({ line, tables, badPragma }) => ({
      line, message: badPragma ? 'Tenant scope pragma needs a kind and reason.' : 'Unscoped tenant query on ' + tables.join(', '),
    }));
  };
});

export const ownershipRules = [project, {
  ...tenant, whole: true,
  ready: texts => owned([...texts.keys()].filter(source), texts).size > 0,
}];
