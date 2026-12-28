import { walk } from '../../../packages/agent-tools/src/scan/estree.mjs';
import { MIGRATION_TRACKS } from './migrationTracks.mjs';

const CATALOG_FILE = 'api/src/application/llm/builtinMcpService.ts';
const client = 'actions/dispatch-agent/dispatch.mjs';
const roots = ['api/src', 'frontend/src'];
const tracks = MIGRATION_TRACKS.map(t => 'api/' + t.dir);
const migration = path => path.endsWith('.sql') && tracks.some(dir => path.startsWith(dir + '/'));
const isSource = file => roots.some(root => file.startsWith(root + '/')) && file.endsWith('.ts') && !file.endsWith('.test.ts');
const advertisedName = (tool) => `builtin_${tool.replace(/[^a-zA-Z0-9]+/g, '_')}`;

/**
 * Every tool id the model is actually advertised — read from the catalog AND from
 * every module the catalog SPREADS INTO ITSELF.
 *
 * The catalog stopped being one file. `builtinMcpService.ts` now does
 * `import { CAREER_TOOLS } from './careerToolCatalog'` and `...CAREER_TOOLS,`, so
 * those ids are advertised to the model exactly like the ones written inline —
 * and reading only the one file left every one of them unguarded. A prompt naming
 * `recruiter.grade_resume` in prose would have been the fourth-and-fifth instance
 * of the defect above, passing green.
 *
 * The spread list is DERIVED rather than hard-coded: a sixth catalog module is
 * picked up by adding the import and the spread, which is what its author does
 * anyway. A module that is imported but never spread is not part of the catalog
 * and is deliberately not read.
 */
function readToolIds(text, into) {
  // A registered API handler binds the shared schema by its literal catalog key.
  for (const match of text.matchAll(/\.\.\.definitions\['([a-z0-9_.]+)'\]/g)) into.add(match[1]);
  for (const m of text.matchAll(/\{\s*tool:\s*'([a-z0-9_]+\.[a-z0-9_]+)'/g)) into.add(m[1]);
}

/** Relative paths of the modules the catalog spreads in. Filled by `loadCatalogIds`. */
function sqlLiterals(text) {
  const out = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== "'") continue;
    const start = i;
    let value = '';
    i++;
    for (; i < text.length; i++) {
      if (text[i] !== "'") { value += text[i]; continue; }
      if (text[i + 1] === "'") { value += "'"; i++; continue; }
      break;
    }
    out.push({ start, end: i, value });
  }
  return out;
}

/** `-- line comments` blanked out (length-preserving, so literal offsets still line up).
 *  Comments discuss dead tool ids on purpose — this file's own header does. */
function stripSqlComments(text) {
  return text.replace(/--[^\n]*/g, (m) => ' '.repeat(m.length));
}

/**
 * Offsets spanned by the NEEDLE argument of every `replace(haystack, needle, repl)` call.
 *
 * A repair migration has to quote the defective text verbatim to match it; flagging that
 * would make the defect unfixable. Only argument 1 is exempt — the REPLACEMENT is new
 * prompt text and is held to the rule.
 */
function replaceNeedleRanges(text) {
  const ranges = [];
  for (const m of text.matchAll(/\breplace\s*\(/gi)) {
    let depth = 1;
    let arg = 0;
    let argStart = m.index + m[0].length;
    for (let i = argStart; i < text.length && depth > 0; i++) {
      const ch = text[i];
      if (ch === "'") { // skip the literal wholesale, quotes inside must not move `depth`
        for (i++; i < text.length; i++) {
          if (text[i] !== "'") continue;
          if (text[i + 1] === "'") { i++; continue; }
          break;
        }
        continue;
      }
      if (ch === '(') { depth++; continue; }
      if (ch === ')') { depth--; if (depth === 0 && arg === 1) ranges.push([argStart, i]); continue; }
      if (ch === ',' && depth === 1) {
        if (arg === 1) ranges.push([argStart, i]);
        arg++;
        argStart = i + 1;
      }
    }
  }
  return ranges;
}

/**
 * A literal used as a SEARCH PATTERN (`bio LIKE '%manager.digest%'`) rather than as data.
 * Same reasoning as the `replace()` needle: a repair migration must be able to FIND the
 * defective rows, and the guard clause that makes it idempotent is exactly that search.
 */
function isSearchPattern(text, start) {
  return /\b(?:i?like|similar\s+to)\s*$/i.test(text.slice(Math.max(0, start - 40), start));
}


function prepare(texts) {
  const CATALOG_MODULES = new Set();

  function loadCatalogIds() {
    const catalogText = texts.get(CATALOG_FILE);
    const ids = new Set();
    readToolIds(catalogText, ids);

    // Domain bindings in createBuiltinRegistry, plus legacy inline fixture catalogs.
    const spread = new Set([...catalogText.matchAll(/\.\.\.([A-Z][A-Z0-9_]*),/g)].map((m) => m[1]));
    const bindings = catalogText.match(/createBuiltinRegistry(?:<[^>]+>)?\(\{([^}]+)\}/)?.[1];
    if (bindings) for (const name of bindings.split(',')) spread.add(name.trim());
    const dir = 'api/src/application/llm';
    for (const m of catalogText.matchAll(/import\s*\{([^}]+)\}\s*from\s*'\.\/((?:builtin\/)?[A-Za-z0-9_]+)'/g)) {
      const names = m[1].split(',').map((n) => n.trim().split(/\s+as\s+/)[0].trim());
      if (!names.some((n) => spread.has(n))) continue;
      const file = dir + '/' + m[2] + '.ts';
      if (!texts.has(file)) continue;
      readToolIds(texts.get(file), ids);
      CATALOG_MODULES.add(file);
      // A module split into a same-named directory (careerToolCatalog/*.ts) keeps its rows there.
      const partsDir = dir + '/' + m[2] + '/';
      for (const [path, source] of texts) {
        if (path.startsWith(partsDir) && isSource(path) && !path.slice(partsDir.length).includes('/')) {
          readToolIds(source, ids);
          CATALOG_MODULES.add(path);
        }
      }
    }
    return ids;
  }

  const CATALOG = loadCatalogIds();
  const findings = [];
  if (!CATALOG.size) findings.push({ file: CATALOG_FILE, line: 1, message: 'No tool IDs parsed from catalog.' });
  const ADVERTISED = new Map([...CATALOG].map(id => [advertisedName(id), id]));
  for (const [file, raw] of texts) {
    if (!migration(file)) continue;
    const text = stripSqlComments(raw);
    const exempt = replaceNeedleRanges(text);
    const lineOf = (offset) => text.slice(0, offset).split('\n').length;

    for (const literal of sqlLiterals(text)) {
      if (!literal.value.includes(' ')) continue; // an identifier or an enum value, not prose
      if (exempt.some(([from, to]) => literal.start >= from && literal.end <= to)) continue;
      if (isSearchPattern(text, literal.start)) continue;

      const id = [...CATALOG].find((t) => literal.value.includes(t));
      const advertised = [...ADVERTISED.keys()].find((name) => literal.value.includes(name));
      if (!id && !advertised) continue;
      findings.push({ file, line: lineOf(literal.start), message: 'Avoid persisting tool names in prompts (' + (id ?? advertised) + ').' });
    }
  }
  if (texts.has(client)) {
    const seen = new Set();
    for (const match of texts.get(client).matchAll(/'(builtin_[a-z0-9_]+)'/g)) {
      if (seen.has(match[1])) continue;
      seen.add(match[1]);
      if (!ADVERTISED.has(match[1])) findings.push({ file: client, line: 1, message: 'Unknown tool ' + match[1] });
    }
    if (!seen.size) findings.push({ file: client, line: 1, message: 'No builtin tool literals found in client.' });
  }
  return {
    candidate: file => isSource(file) && file !== CATALOG_FILE && !CATALOG_MODULES.has(file),
    context: CATALOG,
    collect: (_file, rows) => findings.push(...rows),
    finish: () => findings,
  };
}

function measure(file, parsed, CATALOG) {
  const findings = [];
  const report = (line, message) => findings.push({ file, line, message });
  const catalogIdConsts = new Set();
  walk(parsed.program, (node) => {
    if (
      node.type === 'VariableDeclarator' && node.id.type === 'Identifier'
      && node.init && node.init.type === 'Literal' && typeof node.init.value === 'string'
      && CATALOG.has(node.init.value)
    ) catalogIdConsts.add(node.id.name);
  });

  /**
   * Whether `text` names `id` as a WHOLE token.
   *
   * A plain `includes` matched `executions.submit` inside the column name
   * `executions.submitted_by` and reported a SQL column as a mis-named tool. A false
   * positive here is not harmless: the "fix" is to rewrite a correct string, and a
   * checker that cries wolf is one people start overriding. So the id must not be
   * flanked by a character that would make it part of a longer identifier.
   */
  function namesTool(text, id) {
    const identifier = /[A-Za-z0-9_.]/;
    let from = 0;
    for (;;) {
      const at = text.indexOf(id, from);
      if (at < 0) return false;
      const before = at > 0 ? text[at - 1] : '';
      const after = text[at + id.length] ?? '';
      if (!identifier.test(before) && !identifier.test(after)) return true;
      from = at + 1;
    }
  }

  /** Check one string's TEXT (comments are excluded by construction — this is a literal). */
  function check(node, text) {
    if (!text.includes(' ')) return; // a bare identifier/constant, not prose for a model
    for (const id of CATALOG) {
      if (!namesTool(text, id)) continue;
      if (text.includes(advertisedName(id))) continue; // names both — fine
      report(parsed.lineOf(node.start), 'Use the advertised name ' + advertisedName(id));
      return;
    }
  }

  const cooked = (quasi) => quasi.value.cooked ?? quasi.value.raw;
  walk(parsed.program, (node) => {
    if (node.type === 'Literal' && typeof node.value === 'string') check(node, node.value);
    else if (node.type === 'TemplateLiteral' && node.expressions.length === 0) check(node, cooked(node.quasis[0]));
    else if (node.type === 'TemplateLiteral') {
      // Static spans first — a hand-typed id between substitutions is still a hand-typed id.
      const prose = cooked(node.quasis[0]) + node.quasis.slice(1).map(cooked).join(' ');
      check(node, prose);
      // Then the substitutions: a prose template that interpolates a CATALOG-ID constant
      // is the same defect wearing a variable. `${SIGNOFF_TOOL_NAME}` — an advertised
      // name — is not in that set and passes.
      if (prose.includes(' ')) {
        for (const expression of node.expressions) {
          if (expression.type !== 'Identifier' || !catalogIdConsts.has(expression.name)) continue;
          report(parsed.lineOf(expression.start), 'Interpolate the advertised tool name for ' + expression.name);
        }
      }
    }
  });
  return findings;
}

export const promptRule = {
  measure,
  id: 'check:prompt-tools', scope: 'repo', whole: true, targets: [...roots, ...tracks, client],
  accepts: file => isSource(file) || migration(file) || file === client,
  ready: texts => texts.has(CATALOG_FILE), prepare,
};
