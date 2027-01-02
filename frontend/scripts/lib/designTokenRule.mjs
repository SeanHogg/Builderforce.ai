import { stripComments } from '../../../packages/agent-tools/src/scan/stripComments.mjs';
import { isTestSourceName } from '../../../scripts/lib/moduleNames.mjs';

/**
 * Token PREFIXES supplied by a host we do not control, so they are referenced
 * here but declared elsewhere. Every entry needs a reason.
 */
const EXTERNAL_PREFIXES = new Map([
  ['--vscode-', 'Injected by the VS Code webview host into the extension surfaces.'],
]);

/** `--x: value` in CSS, `'--x': value` in an inline-style object, and the
 *  computed-key form React needs for a dynamic property: `['--x' as string]:`. */
const DECLARATION = /(--[a-zA-Z0-9_-]+)["']?(?:\s+as\s+string)?["']?\s*\]?\s*:/g;
/** A `var()` reference, capturing the token and whatever fallback follows. */
const REFERENCE = /var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,([^;}\n]*))?\)/g;

const JSDOC_LINE = /^\s*(\/\/|\*)\s.*$/gm;

const sharedTokens = 'packages/design-system/src/tokens.css';
const source = file => file.startsWith('frontend/src/') && /\.(tsx?|css)$/.test(file);

export const designTokenRule = {
  id: 'check:design-tokens', scope: 'repo', targets: ['frontend/src', sharedTokens], whole: true,
  accepts: file => source(file) || file === sharedTokens,
  ready: texts => texts.has(sharedTokens),
  run(texts) {
    const files = [...texts.keys()].filter(source);
    const declared = new Set();

    for (const file of [...files, sharedTokens]) {
      const text = texts.get(file);
      for (const match of text.matchAll(DECLARATION)) declared.add(match[1]);
    }

    /** A fallback chain that ends in a real token is fine: `var(--a, var(--b))`. */
    const resolvesToToken = (fallback) =>
      Boolean(fallback) && (fallback.match(/--[a-zA-Z0-9_-]+/g) ?? []).some((t) => declared.has(t));

    const violations = [];

    for (const file of files) {
      // A `var()` a test quotes from another package's sheet styles nothing here.
      if (isTestSourceName(file)) continue;
      // Strip comments so documentation like `var(--token)` is not read as code.
      const text = stripComments(texts.get(file)).replace(JSDOC_LINE, '');

      for (const match of text.matchAll(REFERENCE)) {
        const [, token, fallback] = match;
        if (declared.has(token)) continue;
        if ([...EXTERNAL_PREFIXES.keys()].some((p) => token.startsWith(p))) continue;
        if (resolvesToToken(fallback)) continue;

        const line = text.slice(0, match.index).split('\n').length;
        const kind = fallback === undefined ? 'renders nothing' : `locked to one theme (${fallback.trim()})`;
        violations.push({ file, line, message: `var(${token}) — ${kind}` });
      }
    }

    /* ---------------------------------------------------------------------------
     * Check 2: every static `ui-*` class must name a declared `.ui-*` rule.
     *
     * Only STATIC class strings are checkable — the primitives build their own
     * names (`ui-button--${variant}`), so any string carrying an interpolation is
     * skipped rather than guessed at. That is the right split: the primitives are
     * the source of truth, and this check polices everyone who hand-writes what the
     * primitives emit.
     * ------------------------------------------------------------------------- */

    /** A `.ui-x` selector in CSS. Declares the class. */
    const UI_CLASS_RULE = /\.(ui-[a-zA-Z0-9_-]+)/g;
    /** `className="…"`, `className={'…'}` and the backtick form. */
    const CLASS_ATTR =
      /className\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*(?:"([^"]*)"|'([^']*)'|`([^`]*)`)\s*\})/g;

    const declaredClasses = new Set();
    for (const file of files) {
      if (!file.endsWith('.css')) continue;
      for (const match of texts.get(file).matchAll(UI_CLASS_RULE)) {
        declaredClasses.add(match[1]);
      }
    }

    for (const file of files) {
      if (file.endsWith('.css')) continue;
      const text = stripComments(texts.get(file)).replace(JSDOC_LINE, '');

      for (const match of text.matchAll(CLASS_ATTR)) {
        const raw = match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5];
        // A template with an interpolation cannot be resolved statically.
        if (raw === undefined || raw.includes('${')) continue;

        for (const cls of raw.split(/\s+/).filter(Boolean)) {
          if (!cls.startsWith('ui-') || declaredClasses.has(cls)) continue;
          const line = text.slice(0, match.index).split('\n').length;
          violations.push({ file, line, message: `.${cls} — class has no CSS rule, so it does nothing` });
        }
      }
    }
    return violations;
  },
};
