/**
 * The own-model ref guard's rules (`scripts/check-own-model-ref.mjs`), pure so its test pins them.
 *
 * The ref grammar has ONE home, `packages/model-artifact` (docs/specs/own-model.md §2): the
 * prefixes `tenant_model:` and `project_evermind:` were spelled separately in the gateway, the
 * Brain, the VSIX and the run policy, and drifted. A source file elsewhere imports
 * `TENANT_MODEL_PREFIX` / `PROJECT_EVERMIND_PREFIX` / `parseModelRef` / `isOwnModelRef` instead.
 *
 * What counts as a spelling: the bare prefix as a LITERAL — followed by a closing quote or
 * backtick, or a regex `|` / `/` / `)` — or a template that interpolates straight after it
 * (`tenant_model:${slug}`: a ref built by hand), in code, after comments are blanked. The ref is
 * built with `formatTenantModelRef` / the package's helpers instead (OWN-G012). A longer string
 * whose next segment is a WORD is a different string and is left alone: the
 * `project_evermind:head:${…}` cache namespaces are keys, not model refs. A cache key that
 * needs the bare word builds it from its own namespace constant (`head.ts` `PROJECT_EVERMIND_CACHE_NS`).
 */
import { stripComments } from './stripComments.mjs';

export const OWNER_DIR = 'packages/model-artifact/';

const PREFIXES = ['project_evermind:', 'tenant_model:'];

/** A literal prefix: the token followed by a string or regex terminator, or by a template interpolation. */
const SPELLING = new RegExp(`(?:${PREFIXES.join('|')})(?=['"\`|/)]|\\$\\{)`, 'g');

const EXTS = /\.(?:[cm]?[jt]sx?)$/;

/** Files the rule governs: code outside the owner, not tests, migrations, docs, locale bundles or build output. */
export function isGoverned(rel) {
  if (!EXTS.test(rel)) return false;
  if (rel.startsWith(OWNER_DIR)) return false;
  if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(rel) || /\.testUtil\.[cm]?[jt]sx?$/.test(rel)) return false;
  if (/(?:^|\/)(?:migrations|i18n|locales|docs|dist|out|node_modules|__tests__|fixtures)\//.test(rel)) return false;
  if (rel.includes('media/webview') || rel.endsWith('.map')) return false; // bundled webview output
  if (rel.startsWith('scripts/') && rel.includes('ownModelRef')) return false;
  return !rel.startsWith('.builderforce/');
}

/**
 * Every own-model ref spelled outside the owner.
 *
 * @param {{ files: string[], read: (rel: string) => string | null }} input
 * @returns {{ file: string, line: number, spelling: string }[]}
 */
export function ownModelRefProblems({ files, read }) {
  const problems = [];
  for (const rel of files) {
    if (!isGoverned(rel)) continue;
    const text = read(rel);
    if (text == null) continue;
    const code = stripComments(text);
    for (const match of code.matchAll(SPELLING)) {
      const line = code.slice(0, match.index).split('\n').length;
      problems.push({ file: rel, line, spelling: match[0] });
    }
  }
  return problems;
}
