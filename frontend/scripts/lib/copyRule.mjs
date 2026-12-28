const EN = 'frontend/src/i18n/messages/en.json';
const BASELINE = 'frontend/scripts/public-copy-absolutes.baseline.json';
export const PUBLIC_NAMESPACES = [
  'marketing', 'marketingNav', 'marketingTrust', 'marketingDeck', 'honestMarketing',
  'home', 'features', 'featuresPage', 'compare', 'pricing', 'product', 'about',
  'evermind', 'method', 'methodology', 'agents', 'openSource', 'burnrateMarketing',
  'routeMarketing', 'newsletter', 'blog', 'realize', 'bookDemo', 'aiBrief',
];

/**
 * Namespaces public routes read that carry navigation / chrome / tier labels, not
 * claim copy. Anything a public route reads that is in neither list fails the check.
 */
export const NON_COPY_NAMESPACES = ['nav', 'common', 'planBadge'];

/** Route roots under src/app whose pages are the signed-out marketing surface. */
const PUBLIC_ROUTE_ROOTS = [
  'page.tsx', 'about', 'compare', 'features', 'pricing', 'product', 'evermind', 'method',
  'agents', 'open-source', 'blog', 'realize', 'book-demo', '[burnrateDomain]',
];

const ABSOLUTE = /(?:\b(?:every|always|never|zero|entire|guarantee[ds]?|unlimited)\b|100\s?%)/gi;

/** The distinct absolutes in a sentence, lowercased, sorted. */
function absolutesIn(value) {
  return [...new Set([...value.matchAll(ABSOLUTE)].map((m) => m[0].toLowerCase().replace(/\s+/g, '')))].sort();
}

function flatten(node, prefix) {
  if (node === null || typeof node !== 'object') return [[prefix, node]];
  return Object.entries(node).flatMap(([k, v]) => flatten(v, `${prefix}.${k}`));
}


const app = 'frontend/src/app/';
const route = file => file.startsWith(app) && PUBLIC_ROUTE_ROOTS.includes(file.slice(app.length).split('/')[0])
  && /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file);

function publicCopy(texts) {
  const en = JSON.parse(texts.get(EN));
  const baseline = JSON.parse(texts.get(BASELINE));

  const hits = new Map(); // key -> { value, words }
  for (const namespace of PUBLIC_NAMESPACES) {
    if (!(namespace in en)) continue;
    for (const [key, value] of flatten(en[namespace], namespace)) {
      if (typeof value !== 'string') continue;
      const words = absolutesIn(value);
      if (words.length > 0) hits.set(key, { value, words });
    }
  }

  const failures = [];
  for (const [key, { value, words }] of hits) {
    const entry = baseline[key];
    if (!entry) {
      failures.push(
        `[new-absolute] ${key} uses ${words.map((w) => `"${w}"`).join(', ')}\n` +
        '    Scope it to what is true in all five locales, or (idiomatic/descriptive use only) add it to scripts/public-copy-absolutes.baseline.json with its words and a justification.',
      );
      continue;
    }
    const recorded = [...(entry.words ?? [])].map((w) => String(w).toLowerCase()).sort();
    if (recorded.join('|') !== words.join('|')) {
      failures.push(
        `[changed-absolute] ${key} now matches [${words.join(', ')}] but the baseline approved [${recorded.join(', ')}]. ` +
        'A different absolute is a new absolute: scope it, or re-justify it in the baseline.',
      );
    }
    if (typeof entry.why !== 'string' || entry.why.trim() === '') failures.push(`[baseline] ${key} has no justification.`);
  }
  for (const key of Object.keys(baseline)) {
    if (!hits.has(key)) failures.push(`[stale-baseline] ${key} no longer matches — remove it from public-copy-absolutes.baseline.json.`);
  }

  // Namespace completeness: every namespace a public route reads is scanned or known to carry no claim copy.
  const NAMESPACE_CALL = /\b(?:useTranslations|getTranslations)\(\s*(?:\{\s*namespace:\s*)?['"`]([A-Za-z0-9_]+)(?:\.[A-Za-z0-9_.]+)?['"`]/g;
  const known = new Set([...PUBLIC_NAMESPACES, ...NON_COPY_NAMESPACES]);
  const unlisted = new Map();
  for (const file of texts.keys()) {
    if (!route(file)) continue;
      const text = texts.get(file);
      for (const m of text.matchAll(NAMESPACE_CALL)) {
        if (!known.has(m[1])) unlisted.set(m[1], file);
      }
  }
  for (const [namespace, file] of unlisted) {
    failures.push(
      `[unscanned-namespace] ${file} reads catalog namespace "${namespace}", which is not in PUBLIC_NAMESPACES. ` +
      'Add it there (so its absolutes are checked) or to NON_COPY_NAMESPACES if it carries no claim copy.',
    );
  }
  return failures.map(message => ({ file: EN, line: 1, message }));
}

export const copyRule = {
  id: 'check:public-copy-absolutes', scope: 'repo', targets: ['frontend/src', BASELINE], whole: true,
  accepts: file => route(file) || file === EN || file === BASELINE,
  support: path => path === EN || path === BASELINE,
  ready: texts => texts.has(EN) && texts.has(BASELINE), run: publicCopy,
};
