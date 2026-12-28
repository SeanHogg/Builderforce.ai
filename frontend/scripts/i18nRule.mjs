import { stripComments } from '../../packages/agent-tools/src/scan/stripComments.mjs';

const catalogFile = 'frontend/src/i18n/messages/en.json';
export const i18nRule = {
  id: 'check:i18n-keys', scope: 'repo', targets: ['frontend/src'],
  support: path => path === catalogFile,
  accepts: path => path === catalogFile || (path.startsWith('frontend/src/') && /\.tsx?$/.test(path)),
  ready: texts => texts.has(catalogFile),
  run(texts) {
    return checkKeys(texts, JSON.parse(texts.get(catalogFile)));
  },
};

function checkKeys(texts, catalog) {
  /** The node at a dotted path, or `undefined`. Messages are strings; a `raw` may be any node. */
  function lookup(path) {
    let node = catalog;
    for (const part of path.split('.')) {
      if (!node || typeof node !== 'object' || !(part in node)) return undefined;
      node = node[part];
    }
    return node;
  }

  /**
   * `const t = useTranslations('ns')`, and the server's `await getTranslations('ns')`.
   *
   * A namespace-less `useTranslations()` is matched too and binds the ROOT, which
   * is correct rather than a special case: keys are then written absolute.
   */
  const BINDING = /(?:const|let)\s+(\w+)\s*=\s*(?:await\s+)?(?:useTranslations|getTranslations)\(\s*(?:'([^']*)')?\s*\)/g;

  const productionTs = (name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name);

  const missing = [];

  for (const [file, content] of texts) {
    if (!file.startsWith('frontend/src/') || !productionTs(file)) continue;
    const text = stripComments(content);

    /**
     * A file may bind the same name twice — two components in one module, each
     * with `const t = …`. Which binding a given call site sees needs a scope
     * analysis this guard deliberately does not do, so a name collects EVERY
     * namespace it is bound to and a key that resolves under any of them passes.
     * That direction of error is the safe one: it can miss, it cannot cry wolf.
     */
    const namespaces = new Map();
    for (const [, name, ns] of text.matchAll(BINDING)) {
      if (!namespaces.has(name)) namespaces.set(name, new Set());
      namespaces.get(name).add(ns ?? '');
    }
    if (namespaces.size === 0) continue;

    for (const [name, bound] of namespaces) {
      // `t('key')`, `t.rich('key')`, `t.raw('key')`, `t.markup('key')`. `t.has()`
      // is an existence PROBE — asking about a key that may legitimately not
      // exist is the whole point of it — so it is not a render and not checked.
      const call = new RegExp(`\\b${name}(\\.rich|\\.raw|\\.markup|\\.has)?\\(\\s*'([^']*)'\\s*([),])`, 'g');
      for (const match of text.matchAll(call)) {
        const [, method = '', key] = match;
        if (method === '.has') continue;
        // A key assembled at runtime — `t('cause.' + name)` — cannot be resolved
        // here. The registry-backed lists in `messages.test.ts` are where those
        // are proven, by enumerating the registry that supplies the suffix.
        if (match[3] === ')' && key.endsWith('.')) continue;

        const resolved = [...bound].some((ns) => {
          const node = lookup(ns ? `${ns}.${key}` : key);
          return method === '.raw' ? node !== undefined : typeof node === 'string';
        });
        if (resolved) continue;

        const line = text.slice(0, match.index).split('\n').length;
        const shown = [...bound].map((ns) => (ns ? `${ns}.${key}` : key)).join(' | ');
        missing.push({ file, line, message: 'Missing translation ' + shown });
      }

      /**
       * A key finished at RUNTIME — t(`campaigns.blocker.${b}`). The suffix is
       * unknowable here, but the prefix is not: it has to name an object in the
       * catalog, and when it does not, every value of the suffix renders a raw
       * key. Checking the prefix costs nothing and cannot cry wolf. Checking the
       * suffixes belongs to `messages.test.ts`, which enumerates the registry
       * that supplies them — the growth page shipped `campaigns.blocker.name`
       * with no such enumeration and rendered the dotted path to readers.
       */
      const dynamic = new RegExp(
        '\\b' + name + '(?:\\.rich|\\.raw|\\.markup)?\\(\\s*`([^`$]*)\\$\\{',
        'g',
      );
      for (const match of text.matchAll(dynamic)) {
        // t(`${x}.label`) has no static prefix to resolve.
        if (!match[1].includes('.')) continue;
        const path = match[1].slice(0, match[1].lastIndexOf('.'));
        const resolved = [...bound].some((ns) => {
          const node = lookup(ns ? `${ns}.${path}` : path);
          return typeof node === 'object' && node !== null;
        });
        if (resolved) continue;

        const line = text.slice(0, match.index).split('\n').length;
        const shown = [...bound].map((ns) => (ns ? `${ns}.${path}` : path)).join(' | ');
        missing.push({ file, line, message: 'Missing translation ' + shown + '.<runtime suffix> — namespace missing' });
      }
    }
  }
  return missing;
}
