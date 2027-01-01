import { dependencyRule } from './declaredDependenciesRule.mjs';
import { closureRule } from './closureRule.mjs';
import { destinationsRule } from './destinationsRule.mjs';
import { methodologyRule } from './methodologyRule.mjs';
import { layoutRule } from './layoutRule.mjs';
import { retiredNamesRule } from './retiredNamesRule.mjs';
import { copyRule } from './copyRule.mjs';
import { primitiveRule } from './primitiveRule.mjs';
import { canvasRules } from './canvasRules.mjs';
import { architectureRule } from './architectureRule.mjs';
import { layeringRule } from './layeringRule.mjs';
import { rootRoutesRule } from './rootRoutesRule.mjs';
import { transportRule } from './transportRule.mjs';
import { designScaleRule } from './designScaleRule.mjs';
import { collectionRule } from './collectionRule.mjs';
import { clientBoundaryRule } from './clientBoundaryRule.mjs';
import { designTokenRule } from './designTokenRule.mjs';
import { iconBarRule } from './iconBarRule.mjs';
import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';
import { findHardcodedStrings, isGuardedPath } from '../../../packages/agent-tools/src/run-delta/rules/support/uiLiterals.mjs';

const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.json', '.css', '.md', '.mdx']);
const WRONG = /BuilderForce\.ai/;

/** The registered legal name of the operating entity — exact, never a pattern. */
const LEGAL_DBA = 'Fix Faster LLC dba BuilderForce.ai';

/** API legal documents (repo-relative, forward slashes): they hold the DBA by design. */
const LEGAL_DOCUMENT_FILES = new Set([
  'api/src/application/legal/defaultLegalDocuments.ts',
  'api/src/application/legal/defaultLegalDocuments.test.ts',
  'api/src/application/legal/legalDocsService.ts',
]);

function subjects(selectorList) {
  return selectorList
    .split(',')
    .map((branch) => branch.trim().split(/\s+|(?=>)|(?<=>)/).filter(Boolean).pop() ?? '')
    .map((subject) => subject.replace(/^[>+~]\s*/, '').trim())
    .filter(Boolean);
}

/**
 * Class names a compound selector requires, so `.slide-panel-index:has(> .x)`
 * and `.slide-panel-index` compare equal on the part that names the element.
 * A pseudo-class narrows a selector; it never moves it to a different element.
 */
function classesOf(compound) {
  return new Set((compound.replace(/:[a-z-]+\([^)]*\)/gi, '').match(/\.[A-Za-z0-9_-]+/g) ?? []));
}


function inspectContainers(_file, css, report) {
  const declaredBy = new Map();
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const [, selectorList, body] = match;
    const named = body.match(/container-name:\s*([A-Za-z0-9_-]+)/);
    const shorthand = body.match(/\bcontainer:\s*([A-Za-z0-9_-]+)/);
    const name = named?.[1] ?? shorthand?.[1];
    if (!name || selectorList.includes('@')) continue;
    for (const subject of subjects(selectorList)) {
      if (!declaredBy.has(name)) declaredBy.set(name, []);
      declaredBy.get(name).push({ subject, classes: classesOf(subject) });
    }
  }
  if (declaredBy.size === 0) return;

  // Every rule inside a named `@container` block, checked against the selectors
  // that declare that name. Block bodies are matched by scanning braces rather
  // than by regex — a nested rule is the whole point of an at-rule.
  for (const open of css.matchAll(/@container\s+([A-Za-z0-9_-]+)\s*\([^)]*\)\s*\{/g)) {
    const name = open[1];
    const declarations = declaredBy.get(name);
    if (!declarations) continue;
    let depth = 1;
    let i = open.index + open[0].length;
    const start = i;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') depth -= 1;
      i += 1;
    }
    const block = css.slice(start, i - 1);
    for (const rule of block.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
      for (const subject of subjects(rule[1])) {
        const wanted = classesOf(subject);
        if (wanted.size === 0) continue;
        const self = declarations.find((d) => d.classes.size > 0
          && [...d.classes].every((cls) => wanted.has(cls)));
        if (self) report(css.slice(0, open.index).split('\n').length, 'Container query targets itself (' + name + ', ' + subject + ').');
      }
    }
  }
}

const src = ['frontend/src'];
const strings = sourceRule('check:hardcoded-strings', src, path => path.startsWith('frontend/src/') && isGuardedPath(path), (file, text, report) => {
  for (const f of findHardcodedStrings(text)) {
    report(f.ln, 'Translate this ' + f.kind + ' through next-intl.', file.slice('frontend/src/'.length) + '#' + f.kind + ':' + f.text);
  }
});

export const frontendSourceRules = [
  designTokenRule,
  dependencyRule,
  closureRule,
  destinationsRule,
  methodologyRule,
  layoutRule,
  copyRule,
  retiredNamesRule,
  primitiveRule,
  iconBarRule,
  ...canvasRules,
  architectureRule,
  layeringRule,
  transportRule,
  rootRoutesRule,
  designScaleRule,
  collectionRule,
  clientBoundaryRule,
  { ...strings, ratchet: {
    name: 'check-hardcoded-strings', baseline: 'frontend/scripts/.hardcoded-strings-baseline.txt', decisions: {},
    unit: 'hard-coded user-facing strings',
    header: 'Hard-coded user-facing strings in frontend/src, carried as debt. Shrink-only.',
    fixHint: 'Route the string through next-intl (useTranslations/getTranslations, reuse common.*) and add it to all five catalogs src/i18n/messages/{en,zh,es,fr,de}.json.',
  } },
  sourceRule('check:container-queries', src, path => path.startsWith('frontend/src/') && path.endsWith('.css'), inspectContainers),
  sourceRule('check:wordmark', ['frontend/src', 'api/src', 'clients'], path =>
    /^(?:frontend|api|clients\/[^/]+)\/src\//.test(path) && EXTENSIONS.has(path.slice(path.lastIndexOf('.'))) && !LEGAL_DOCUMENT_FILES.has(path),
  (_file, text, report) => {
    text.split('\n').forEach((line, index) => {
      if (WRONG.test(line.split(LEGAL_DBA).join(''))) report(index + 1, 'Use the Builderforce.ai wordmark.');
    });
  }),
];
