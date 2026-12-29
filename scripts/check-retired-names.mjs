#!/usr/bin/env node
/**
 * Retired product names must not come back in copy people read. Evermind, Synapse, Spawn and
 * (our) WebContainers were renamed to BuilderForce Models / Memory, BuilderForce Desktop, the
 * Roblox builder in BuilderForce Desktop, and BuilderForce Runtime. Identifiers, URLs and code
 * keep the old spelling for compatibility, so only copy is scanned: message catalogs and the blog.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BLOG = 'frontend/src/content/blog';

/** What each retired name became. "StackBlitz WebContainers" is the competitor; a "Spawn point" is a game term. */
const RETIRED = [
  [/\bEverminds?\b/, 'BuilderForce Models (the model) or BuilderForce Memory (recall and facts)'],
  [/\bSynapse\b/, 'BuilderForce Desktop'],
  [/\bSpawn\b(?!-Punkt| (?:point|another|an?|one)\b)/, 'BuilderForce Desktop, or "the Roblox builder"'],
  [/(?<!StackBlitz[ -])\bWebContainers?\b/, 'BuilderForce Runtime'],
];

/** The one allowed mention: the download page says what the app used to be called. */
const ALLOWED_PATHS = new Set(['download.app.formerly']);

/** Code spans, link targets, URLs, tags and {placeholders} are not copy. */
const NOT_COPY = /`[^`]+`|\]\([^)]*\)|https?:\/\/\S+|<[^>]+>|"href":\s*"[^"]*"|\{\w+\}/g;

const listed = (dir, pattern) => readdirSync(join(ROOT, dir)).filter((name) => pattern.test(name)).map((name) => `${dir}/${name}`);

const catalogs = [
  ...listed('frontend/src/i18n/messages', /\.json$/),
  ...listed('clients/vscode', /^package\.nls.*\.json$/),
  ...listed('clients/vscode/l10n', /\.json$/),
  ...readdirSync(join(ROOT, 'clients/chrome/_locales')).map((locale) => `clients/chrome/_locales/${locale}/messages.json`),
];

/** Every string in a catalog with its path. Editor bundles key on the English sentence, so their keys are copy too. */
function* strings(value, path, keysAreCopy) {
  if (typeof value === 'string') yield { where: path, text: value };
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (keysAreCopy) yield { where: `key ${key.slice(0, 60)}`, text: key };
      yield* strings(child, path ? `${path}.${key}` : key, keysAreCopy);
    }
  }
}

/** Blog lines outside code fences. `bf-*` fences are drawn as figures, so their text is copy. */
function* blogLines(source) {
  let inCode = false;
  let fenced = false;
  for (const [index, line] of source.split('\n').entries()) {
    const fence = line.match(/^\s*(?:```|~~~)(\S*)/);
    if (fence) {
      fenced = !fenced;
      inCode = fenced && !fence[1].startsWith('bf-');
    } else if (!inCode) yield { where: String(index + 1), text: line };
  }
}

const findings = [];
const scan = (file, entries) => {
  for (const { where, text } of entries) {
    if (ALLOWED_PATHS.has(where)) continue;
    const copy = text.replace(NOT_COPY, ' ');
    for (const [pattern, replacement] of RETIRED) {
      const hit = copy.match(pattern);
      if (hit) findings.push(`${file}:${where}: "${hit[0]}" is retired, use ${replacement}`);
    }
  }
};

for (const file of catalogs) scan(file, strings(JSON.parse(readFileSync(join(ROOT, file), 'utf8')), '', file.includes('/l10n/')));
for (const file of listed(BLOG, /\.md$/)) scan(file, blogLines(readFileSync(join(ROOT, file), 'utf8')));

if (findings.length) {
  console.error(`check:retired-names: ${findings.length} finding(s)\n${findings.join('\n')}`);
  process.exit(1);
}
console.log('check:retired-names: ok');
