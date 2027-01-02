import { codeText } from './codeText.mjs';

/** What one module takes from others and offers, read from its text by `codeText`, where a specifier is a run of `\x01`. */

// A statement starts a line, or follows one on the same line.
const FROM = /(?<=^|[;}])[ \t]*(import|export)(?![\w$])\s*(type(?=[\s{*])(?!\s+from\b)\s*)?((?:[\w$]+(?:\s*,)?\s*)?(?:\*\s*(?:as\s+(?:[\w$]+|['"]\x01+['"])\s*)?|\{[^{}]*\}\s*)?)from\s*['"](\x01+)['"]/gmd;
const BARE = /(?<=^|[;}])[ \t]*import\s*['"](\x01+)['"]/gmd;
const LAZY = /(?<![\w$.])(?:import|require)\s*\(\s*(['"`])(\x01+)\1/gd;
const DECLARED = /(?<=^|[;}])[ \t]*export\s+(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(const\s+enum|const|let|var|function\*?|class|enum|namespace|interface|type)\s+([\w$]+)/gm;
const DEFAULT = /(?<=^|[;}])[ \t]*export\s+default\s+(interface\b)?/gm;
const UNPACKED = /(?<=^|[;}])[ \t]*export\s+(?:const|let|var)\s*(?=[{[])/gm;
const LISTED = /(?<=^|[;}])[ \t]*export\s+(type\s*)?(\{[^}]*\})(?!\s*from\b)/gm;
const LOCAL_TYPE = /^(?:declare\s+)?(?:interface|type)\s+([\w$]+)/gm;
const LOCAL_VALUE = /^(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:const\s+enum|const|let|var|function\*?|class|enum|namespace)\s+([\w$]+)/gm;
const OPENS = '({[';
const CLOSES = ')}]';

/**
 * The bracket at `open` of a code text: `end`, the index after the one that closes it (-1 when none does), the `commas` of its
 * own level, and `flat`, its text without what stands in brackets inside it.
 */
function bracketAt(text, open) {
  const commas = [];
  const flat = [];
  const brackets = /[()[\]{},]/g;
  brackets.lastIndex = open;
  let depth = 0;
  let from = open + 1;
  for (let found = brackets.exec(text); found; found = brackets.exec(text)) {
    const [mark] = found;
    if (OPENS.includes(mark)) {
      if (depth === 1) flat.push(text.slice(from, found.index));
      depth += 1;
    } else if (CLOSES.includes(mark)) {
      depth -= 1;
      if (depth === 0) return { end: found.index + 1, commas, flat: flat.join('') + text.slice(from, found.index) };
      if (depth === 1) from = found.index + 1;
    } else if (depth === 1) commas.push(found.index);
  }
  return { end: -1, commas, flat: '' };
}

/** The names `{ a, b: c = 1, ...d }` or `[a, [b]]` declares, where the bracket opens at `open`. */
function unpackedNames(text, open) {
  const names = [];
  const { end, commas } = bracketAt(text, open);
  if (end < 0) return names;
  const key = /\s*(?:\.\.\.\s*)?(?:(?:[\w$]+|['"]\x01*['"])\s*:\s*)?/y;
  const element = /\s*(?:\.\.\.\s*)?/y;
  const name = /[\w$]+/y;
  for (const before of [open, ...commas]) {
    const lead = text[open] === '{' ? key : element;
    lead.lastIndex = before + 1;
    lead.test(text);
    const at = lead.lastIndex;
    name.lastIndex = at;
    if (OPENS.includes(text[at])) names.push(...unpackedNames(text, at));
    else if (at < end - 1) names.push(...(name.exec(text) ?? []));
  }
  return names;
}

/** The names a module gives `dynamic` of `next/dynamic`, its default export. */
function dynamicNames(text, reaches) {
  const names = reaches.filter(({ specifier }) => specifier === 'next/dynamic')
    .flatMap(({ names: taken }) => (taken ?? []).filter(([there]) => there === 'default').map(([, here]) => here));
  // A file that only ever calls `dynamic`, and neither imports nor declares it, is a piece of a module: it is the same one.
  const other = /(?<![\w$.])function\s+dynamic\b|(?<![\w$.])dynamic\b(?!\s*[<(])/;
  return names.length || other.test(text) ? names : ['dynamic'];
}

/** `text` with the first argument of each `dynamic(…, { ssr: false })` blank: the one thing the compiler takes out on the server. */
function onServer(text, reaches) {
  if (!/\bssr\s*:\s*false\b/.test(text)) return text;
  const names = dynamicNames(text, reaches).map((name) => name.replaceAll('$', '\\$'));
  if (names.length === 0) return text;
  const out = [];
  let done = 0;
  for (const call of text.matchAll(new RegExp(`(?<![\\w$.])(?<!function\\s+)(?:${names.join('|')})\\s*(?:<[^()]*>)?\\s*\\(`, 'g'))) {
    const open = call.index + call[0].length - 1;
    const { end, commas: [comma] } = bracketAt(text, open);
    if (open < done || end < 0 || comma === undefined) continue;
    const options = text.indexOf('{', comma);
    if (options < 0 || text.slice(comma + 1, options).trim() || !/\bssr\s*:\s*false\b/.test(bracketAt(text, options).flat)) continue;
    out.push(text.slice(done, open + 1), ' '.repeat(comma - open - 1));
    done = comma;
  }
  out.push(text.slice(done));
  return out.join('');
}

/** `{ a, b as c, type D }` and its default form, as `[name in the module, name here]`: the values of it, and the types. */
function namesOf(clause, keyword, typeOnly) {
  const values = [];
  const types = [];
  const [before, inside = ''] = clause.split('{');
  for (const part of inside.replace('}', '').split(',').map((one) => one.trim()).filter(Boolean)) {
    const [there, here = there] = part.replace(/^type\s+(?!as\b)/, '').split(/\s+as\s+/);
    (typeOnly || /^type\s+(?!as\b)/.test(part) ? types : values).push([there, here]);
  }
  const whole = before.replace(',', '').trim();
  if (whole && keyword === 'import') (typeOnly ? types : values).push(['default', whole]);
  return { values, types };
}

/**
 * `reaches`: the modules it takes something from on the server. `own`: each name it offers itself, true for a value and false
 * for a type. `typeStars`: the modules it passes on the types of (`export type * from`).
 */
export function readModule(source) {
  const text = codeText(source);
  const reaches = [];
  const typeStars = [];
  const own = new Map();
  const offer = (name, isValue) => own.set(name, isValue || own.get(name) === true); // a name can be both
  const values = new Set([...text.matchAll(LOCAL_VALUE)].map(([, name]) => name));
  const localTypes = new Set([...text.matchAll(LOCAL_TYPE)].map(([, name]) => name).filter((name) => !values.has(name)));
  for (const match of text.matchAll(FROM)) {
    const [, keyword, typeOnly, clause] = match;
    const specifier = source.slice(...match.indices[4]);
    const again = keyword === 'export';
    if (clause.includes('*')) {
      const space = again ? /\*\s*as\s+([\w$]+)/.exec(clause)?.[1] : undefined;
      if (!typeOnly) reaches.push({ specifier, names: null, again, space });
      else if (space) offer(space, false);
      else if (again) typeStars.push(specifier);
      continue;
    }
    const named = namesOf(clause, keyword, typeOnly);
    for (const [, here] of named.types) if (again) offer(here, false); else localTypes.add(here);
    if (named.values.length > 0) reaches.push({ specifier, names: named.values, again });
  }
  const whole = (match, group) => reaches.push({ specifier: source.slice(...match.indices[group]), names: null, again: false });
  for (const match of text.matchAll(BARE)) whole(match, 1);
  for (const match of onServer(text, reaches).matchAll(LAZY)) whole(match, 2);
  for (const [, kind, name] of text.matchAll(DECLARED)) offer(name, kind !== 'interface' && kind !== 'type');
  for (const [, type] of text.matchAll(DEFAULT)) offer('default', !type);
  for (const match of text.matchAll(UNPACKED)) for (const name of unpackedNames(text, match.index + match[0].length)) offer(name, true);
  for (const [, typeOnly, list] of text.matchAll(LISTED)) {
    const named = namesOf(list, 'export', typeOnly);
    for (const [there, here] of named.values) offer(here, !localTypes.has(there));
    for (const [, here] of named.types) offer(here, false);
  }
  return { reaches, own, typeStars };
}
