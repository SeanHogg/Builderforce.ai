import { adoption, createdTables, tableExports } from './adoption.mjs';
import { migrationFiles } from './migrationRules.mjs';
import { source, retain, schemaFacts } from './drizzleTables.mjs';
import decisions from '../adjudications/table-adoption.mjs';

const migration = path => /^api\/migrations\/[^/]+\.sql$/.test(path);
const schema = 'api/src/infrastructure/database/schema';
const tableRule = {
  id: 'check:table-adoption', scope: 'repo', whole: true, targets: ['api/src', 'api/migrations'],
  accepts: file => source(file) || migration(file),
  ready: texts => [...texts.keys()].some(migration) && [...texts.keys()].some(file => file.startsWith(schema + '/')),
  ratchet: {
    name: 'check-table-adoption', baseline: 'api/scripts/.table-adoption-baseline.txt', decisions,
    unit: 'consolidated table(s) reachable only through the generic entity layer',
    header:
      'Tables created by PRD 20 migrations 0418+ that only the generic entity layer touches\n' +
      '# (PRD 20 §5 steps 6-7). Registration is not adoption: this shrinks as each domain\n' +
      '# feature is migrated onto the target schema, and must never grow silently.',
    fixHint:
      'A new table landed with nothing but the entity registry touching it. Migrate the\n' +
      '    feature onto it in the same pass, or record the wait deliberately.',
  },
  run(texts) {
    const created = createdTables(migrationFiles(texts, 'migrations'), file => texts.get('api/migrations/' + file));
    if (!created.size) throw new Error('No consolidation tables found in migrations');
    const files = [...texts.keys()].filter(source);
    const bindings = tableExports(files.filter(file => file.startsWith(schema + '/')), file => texts.get(file));
    const features = files.filter(file => !file.startsWith(schema)).map(file => file.slice(4));
    const { registryOnly, missingExport, cold } = adoption(created, bindings, features, file => texts.get('api/' + file));
    const hit = (key, message) => ({ key, file: 'api/migrations/' + created.get(key), line: 1, message: key + ' ' + message });
    return [
      ...registryOnly.map(key => hit(key, 'is only reached by the generic entity layer.')),
      ...missingExport.map(key => ({ ...hit(key, 'has no Drizzle export.'), permanent: true })),
      ...cold.map(key => ({ ...hit(key, 'is unreachable.'), permanent: true })),
    ];
  },
};

const mapPath = 'docs/specs/data-model/source-to-target.tsv';
/** The roster totals PRD 20 §3 enumerates. If the map stops agreeing with these,
 *  one of the two is wrong and the build should say so rather than pick a winner.
 *  362, not 363, since `team_memory` was folded into `agent_memory` (0442) and
 *  dropped (1131) — its map row reads `merged`, and PRD 20 §3 says so. 360 since
 *  1160 folded `kanban_columns` into `swimlanes` and `release_plans` into
 *  `product_releases` (the spec PM spine unified onto the platform's owners).
 *  359 since 1239 dropped `answer_cache` (live Q&A is `project_facts`). 358 since
 *  1267 dropped `kanban_template_lane_requirements` (1263 folded it into
 *  `catalog_items` body.lanes[].requirements). */
const EXPECTED = { rows: 1130, keeps: 358, kernel: 25, total: 383 };
const MOVES = new Set(['keep', 'merged', 'primitive', 'flatten', 'session']);

function modelCoverage(texts, _, cache) {
  const lines = texts.get(mapPath).split(/\r?\n/).filter((l) => l.trim());
  const header = lines.shift();
  if (header !== 'product\tsource_table\tdomain\tmove\ttarget') {
    return [{ file: mapPath, line: 1, message: 'Unexpected coverage map header.' }];
  }

  const problems = [];
  const sources = new Set();
  const keeps = new Set();
  const byMove = new Map();

  lines.forEach((line, i) => {
    const row = i + 2; // 1-based, header consumed
    const f = line.split('\t');
    if (f.length !== 5) return problems.push(`row ${row}: expected 5 columns, found ${f.length}`);
    const [product, source, domain, move, target] = f.map((s) => s.trim());
    if (!product || !source || !domain) return problems.push(`row ${row} (${source || '?'}): missing product, source or domain`);
    if (!MOVES.has(move)) problems.push(`row ${row} (${source}): unknown move '${move}'`);
    if (!target) problems.push(`row ${row} (${source}): no target — this is the unaccounted case the map exists to prevent`);
    if (sources.has(source)) problems.push(`row ${row}: '${source}' listed twice`);
    sources.add(source);
    if (move === 'keep') keeps.add(target);
    byMove.set(move, (byMove.get(move) ?? 0) + 1);
  });

  if (lines.length !== EXPECTED.rows) {
    problems.push(`row count is ${lines.length}, PRD 20 states ${EXPECTED.rows}`);
  }
  if (keeps.size !== EXPECTED.keeps) {
    problems.push(`distinct \`keep\` targets total ${keeps.size}, the domain roster enumerates ${EXPECTED.keeps}`);
  }
  const tables = schemaFacts(texts, cache).tables;
  const present = [...keeps].filter(name => tables.has(name)).length;
  cache.set('check:model-coverage', present + '/' + keeps.size + ' keep targets declared');
  return problems.map(message => ({ file: mapPath, line: Number(/^row (\d+)/.exec(message)?.[1] ?? 1), message }));
}

export const dataModelRules = [tableRule, {
  id: 'check:model-coverage', scope: 'repo', targets: ['api/src', mapPath], whole: true,
  accepts: file => source(file) || file === mapPath, support: file => file === mapPath,
  retain, ready: texts => texts.has(mapPath), run: modelCoverage,
}];
