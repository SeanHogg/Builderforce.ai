import { stripComments } from '../../../packages/agent-tools/src/scan/stripComments.mjs';

const prefix = 'frontend/src/';
const mapFile = prefix + 'lib/canvas/boundedContexts.ts';
const source = path => path.startsWith(prefix) && /\.tsx?$/.test(path);
function glossary(texts) {
  const violations = [];
  const mapSource = texts.get(mapFile).replace(/\r\n/g, '\n');

  // The map is data, but this guard must not import TypeScript — parse the two
  // literal blocks it needs. Deliberately narrow: a shape this cannot read is a
  // shape the map should not have grown.
  const backendIds = [...(mapSource.match(/export const BACKEND_CONTEXTS = \[([\s\S]*?)\] as const;/)?.[1] ?? '')
    .matchAll(/'([a-zA-Z][\w-]*)'/g)].map((m) => m[1]);

  const contextsBlock = mapSource.match(/export const FRONTEND_CONTEXTS[\s\S]*?\n\] as const;/)?.[0] ?? '';
  const contexts = [];
  for (const chunk of contextsBlock.split(/\n  \{\n/).slice(1)) {
    const id = chunk.match(/id: '([^']+)'/)?.[1];
    if (!id) continue;
    const terms = [...(chunk.match(/terms: \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const roots = [...(chunk.match(/roots: \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const relations = [...chunk.matchAll(/with: '([^']+)',\s*\n\s*kind: '([^']+)',\s*\n\s*why: '([^']*)'/g)]
      .map((m) => ({ with: m[1], kind: m[2], why: m[3] }));
    contexts.push({ id, terms, roots, relations });
  }

  if (contexts.length === 0) violations.push('the context map parsed to zero contexts — the shape this guard reads has changed');

  const known = new Set([...contexts.map((c) => c.id), ...backendIds]);

  for (const context of contexts) {
    if (context.relations.length === 0) {
      violations.push(`context '${context.id}' declares no relationship — a context map needs both sides`);
    }
    for (const relation of context.relations) {
      if (!known.has(relation.with)) {
        violations.push(`context '${context.id}' names unknown context '${relation.with}'`);
      }
      if (!relation.why || relation.why.length < 20) {
        violations.push(`context '${context.id}' -> '${relation.with}' has no stated reason`);
      }
    }
    for (const root of context.roots) {
      if (![...texts.keys()].some(path => path === prefix + root || path.startsWith(prefix + root.replace(/\/$/, '') + '/'))) {
        violations.push(`context '${context.id}' declares root '${root}', which does not exist`);
      }
    }
    if (context.terms.length === 0) {
      violations.push(`context '${context.id}' owns no vocabulary`);
    }
  }

  // ── the tree ─────────────────────────────────────────────────────────────────
  const files = [...texts.keys()].filter(source);

  const terms = [...new Set(contexts.flatMap((c) => c.terms))];

  /**
   * Only COMPOUND terms are casing-checked.
   *
   * `Model`, `Run`, `Route` and `Voice` are ubiquitous language AND ordinary
   * English, so a lowercase `route` is a local variable, not drift — flagging it
   * would make this guard noise and noise is how a guard gets disabled. A compound
   * like `CanvasBoard` has no such excuse: `canvasboard` or `canvas_board` in this
   * tree IS the language coming apart, since nothing else spells it that way.
   */
  const isCompound = (term) => (term.match(/[A-Z]/g) ?? []).length > 1;

  /** Casing variants that mean the same term and are therefore drift. */
  const variantsOf = (term) => [
    term.toLowerCase(),
    term.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase(),
    term.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase(),
  ].filter((variant) => variant !== term.toLowerCase() || variant !== term);

  for (const file of files) {
    const rel = file.slice(prefix.length);
    if (rel === 'lib/canvas/boundedContexts.ts' || /\.test\.tsx?$/.test(rel)) continue;
    const source = texts.get(file);
    // Comments are prose, and prose hyphenates. `check-prompt-tool-names.mjs` is
    // literal-only for the same reason: a doc comment writing "the canvas-object
    // shape" is English, not the language coming apart. Only CODE is checked.
    const code = stripComments(source);

    for (const term of terms) {
      if (!isCompound(term)) continue;
      for (const variant of new Set(variantsOf(term))) {
        // Identifier boundaries only: `canvasboard` inside `mycanvasboardx` is not
        // this term, and a CSS class or a URL slug is not the language either.
        const pattern = new RegExp(`(?<![\\w$'"\`/-])${variant}(?![\\w$'"\`/-])`);
        if (pattern.test(code)) {
          violations.push(`${rel}: spells '${term}' as '${variant}'`);
        }
      }
    }

    // Rule 4 — commands never reach the transport.
    if (/broadcastableCanvasChange\s*\(\s*(?:command|cmd)\b/.test(source)
      || /broadcast\w*\s*\([^)]*\bCanvasCommand\b/.test(source)) {
      violations.push(`${rel}: broadcasts a CanvasCommand — only a CanvasEvent may cross the wire`);
    }
  }
  return violations.map(message => {
    const file = prefix + message.split(':')[0];
    return { file: texts.has(file) ? file : mapFile, line: 1, message };
  });
}

const contractDir = 'packages/creation-canvas-contract/src';
const contract = path => path.startsWith(contractDir + '/') && /^[^/]+\.ts$/.test(path.slice(contractDir.length + 1));
const catalog = locale => prefix + 'i18n/messages/' + locale + '.json';
const LOCALES = ['en', 'zh', 'es', 'fr', 'de'];
const catalogs = LOCALES.map(catalog);

function checkLabels(texts) {
  const sources = [...texts.keys()].filter(contract);
  function declaredKinds() {
    const kinds = new Set();
    for (const name of sources) {
      const text = texts.get(name);
      for (const match of text.matchAll(/export const [A-Z_]*OBJECT_KINDS\s*=\s*\[([\s\S]*?)\]\s*as const/g)) {
        // Comments inside the array are prose about the kinds, and prose contains
        // apostrophes and quoted words — stripping them first is what stops
        // "the `scene3d` SURFACE" from being read as a kind.
        const body = match[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
        for (const [, kind] of body.matchAll(/'([a-zA-Z][\w-]*)'/g)) kinds.add(kind);
      }
    }
    return kinds;
  }

  /**
   * The kinds a read path accepts but no surface offers — never palette entries.
   *
   * Found by scanning every contract source rather than one named file, for the same reason
   * `declaredKinds()` does: the block used to live in `index.ts`, moved to `objectKinds.ts`
   * when the entry point became a barrel, and a guard reading a fixed filename would have
   * gone quietly blind at that move. Missing entirely is a hard failure, not an empty set.
   */
  function renamedAwayKinds() {
    for (const name of sources) {
      const text = texts.get(name).replace(/\r\n/g, '\n');
      const block = text.match(/export const RENAMED_OBJECT_KINDS[^=]*=\s*\{([\s\S]*?)\n\}/);
      if (!block) continue;
      const body = block[1].replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      return new Set([...body.matchAll(/^\s*([a-zA-Z][\w-]*)\s*:/gm)].map(([, key]) => key));
    }
    return null;
  }
  const kinds = declaredKinds();
  const renamed = renamedAwayKinds();
  if (!kinds.size || !renamed) return [{ file: contractDir, line: 1, message: 'Canvas kinds or legacy aliases could not be parsed.' }];
  const findings = [];
  for (const file of catalogs) {
    const messages = JSON.parse(texts.get(file));
    for (const kind of [...kinds].sort()) {
      if (renamed.has(kind)) continue;
      const label = messages?.creationCanvas?.object?.[kind];
      if (typeof label !== 'string' || !label.trim()) findings.push({ file, line: 1, message: 'Missing canvas label for ' + kind });
      // The object picker prints this line under the label; without it the row shows the raw key.
      const description = messages?.creationCanvas?.objectDescription?.[kind];
      if (typeof description !== 'string' || !description.trim()) findings.push({ file, line: 1, message: 'Missing canvas description for ' + kind });
    }
  }
  return findings;
}

export const canvasRules = [
  {
    id: 'check:canvas-glossary', scope: 'repo', targets: ['frontend/src'], whole: true,
    accepts: source, ready: texts => texts.has(mapFile), run: glossary,
  },
  {
    id: 'check:canvas-kind-labels', scope: 'repo', targets: [contractDir, ...catalogs], whole: true,
    accepts: path => contract(path) || catalogs.includes(path), support: path => catalogs.includes(path),
    ready: texts => catalogs.every(file => texts.has(file)) && [...texts.keys()].some(contract), run: checkLabels,
  },
];
