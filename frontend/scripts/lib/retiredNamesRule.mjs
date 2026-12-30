/**
 * Retired product names must not come back in copy people read. Evermind, Synapse, Spawn and
 * (our) WebContainers were renamed to BuilderForce Models / Memory, BuilderForce Desktop, the
 * Roblox builder in BuilderForce Desktop, and BuilderForce Runtime. Identifiers, URLs and code
 * keep the old spelling for compatibility, so only copy is scanned: message catalogs and the blog.
 */
import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';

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

const targets = ['frontend/src/i18n/messages', 'clients/vscode', 'clients/chrome/_locales', BLOG];

function accepts(file) {
  return /^(?:frontend\/src\/i18n\/messages\/[^/]+|clients\/vscode\/(?:package\.nls[^/]*|l10n\/[^/]+)|clients\/chrome\/_locales\/[^/]+\/messages)\.json$/.test(file)
    || (file.startsWith(BLOG + '/') && /^[^/]+\.md$/.test(file.slice(BLOG.length + 1)));
}

export const retiredNamesRule = sourceRule('check:retired-names', targets, accepts, (file, text, report) => {
  const blog = file.startsWith(BLOG + '/');
  let entries;
  try {
    entries = blog ? blogLines(text) : strings(JSON.parse(text), '', file.includes('/l10n/'));
  } catch (error) {
    report(1, 'Invalid catalog JSON: ' + error.message);
    return;
  }
  for (const { where, text } of entries) {
    if (ALLOWED_PATHS.has(where)) continue;
    const copy = text.replace(NOT_COPY, ' ');
    for (const [pattern, replacement] of RETIRED) {
      const hit = copy.match(pattern);
      if (hit) report(blog ? Number(where) : 1, `${where}: "${hit[0]}" is retired, use ${replacement}`);
    }
  }
});
