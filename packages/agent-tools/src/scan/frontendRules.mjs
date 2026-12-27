import { registerRules } from './registry.mjs';
import { stripComments } from './stripComments.mjs';

const NATIVE = /\bwindow\.(confirm|prompt|alert)\s*\(|(?<![\w.$])alert\s*\(/;
const RAW = /\b(localStorage|sessionStorage)\./;
const FAULT_LITERAL = /\bfault(?:Message|Text)\(\s*[^,()]*(?:\([^()]*\)[^,()]*)*,\s*(['"`])(?!\1)/g;
/** An `instanceof Error` ternary whose else arm is a non-empty literal. */
const TERNARY_LITERAL = /\binstanceof\s+Error\s*\?[^:;]*?:\s*(['"`])(?!\1)/g;
/** `faultMessage(` / `faultText(` with ONE argument (one level of nested parens) — no fallback. */
const FAULT_BARE = /\bfault(?:Message|Text)\(\s*[^,()]*(?:\([^()]*\)[^,()]*)*\)/g;

/** A file that renders or is a hook: `.tsx`, or a `.ts` importing from `react`. */
const isComponentFile = (rel, code) => /\.tsx$/.test(rel) || /\bfrom\s+['"]react['"]/.test(code);

/**
 * Component files where a bare call is genuinely not a surface a person reads —
 * each entry `'path/under/src.tsx': 'reason'`. Empty: no such site exists.
 */
const BARE_ALLOWED = new Map([]);

export const frontendRules = registerRules([
  {
    id: 'check:native-dialogs', scope: 'repo', message: 'Use useConfirm, useToast or InlineNameForm instead of native dialogs.',
    lines: (file, code) => file === 'lib/canvasTestData.ts' ? [] : matchingLines(code, NATIVE),
  },
  {
    id: 'check:raw-storage', scope: 'repo', message: 'Use the browser storage adapter in @/lib/storage.',
    lines: (file, code) => file === 'lib/storage.ts' ? [] : matchingLines(code, RAW),
  },
  {
    id: 'check:error-fallbacks', scope: 'repo', message: 'Use useErrorMessage or toolErrorMessage for the fallback.',
    lines(file, code) {
      const patterns = [FAULT_LITERAL, TERNARY_LITERAL];
      if (isComponentFile(file, code) && !BARE_ALLOWED.has(file)) patterns.push(FAULT_BARE);
      return patterns.flatMap(p => Array.from(code.matchAll(p), m => code.slice(0, m.index).split('\n').length));
    },
  },
]);

function matchingLines(code, pattern) {
  return code.split('\n').flatMap((line, i) => pattern.test(line) ? [i + 1] : []);
}

/** All selected guards see the same comment-masked text and source locations. */
export function frontendFindings(file, text, rules = frontendRules) {
  if (!file.startsWith('frontend/src/') || !/\.tsx?$/.test(file) || /\.test\.tsx?$/.test(file)) return [];
  const code = stripComments(text);
  const relative = file.slice('frontend/src/'.length);
  return rules.flatMap(rule => rule.lines(relative, code).map(line => ({
    analyzer: 'guard', ruleId: rule.id, severity: 'error', file, line, message: rule.message, snippet: '',
  })));
}
