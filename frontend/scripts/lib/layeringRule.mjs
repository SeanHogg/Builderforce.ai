import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';

const FORBIDDEN = {
  domain: [
    { test: (s) => /^@\/domains\/[^/]+\/(application|infrastructure|presentation)\//.test(s), why: 'domain may not depend on an outer layer' },
    { test: (s) => /^@\/(components|app)\//.test(s), why: 'domain may not depend on presentation' },
  ],
  application: [
    { test: (s) => /^@\/domains\/[^/]+\/presentation\//.test(s), why: 'application may not depend on presentation' },
    { test: (s) => /^@\/(components|app)\//.test(s), why: 'application may not depend on presentation' },
  ],
  infrastructure: [
    { test: (s) => /^@\/domains\/[^/]+\/presentation\//.test(s), why: 'infrastructure may not depend on presentation' },
    { test: (s) => /^@\/(components|app)\//.test(s), why: 'infrastructure may not depend on presentation' },
  ],
  /**
   * PRESENTATION is the outermost layer, so nothing points outward from it and
   * the list is empty — but the layer is DECLARED, for two reasons.
   *
   * It has to be counted. `useSharedCanvasRoom` landed as the first presentation
   * module and this guard reported the same total as the day before, which is a
   * ratchet quietly not watching a folder somebody is filling.
   *
   * And one rule genuinely applies, enforced below rather than here because it
   * needs to know which context the file is in: a context's presentation may
   * reach its OWN infrastructure (that is the composition root — a hook wiring a
   * gateway into a use case is exactly right), but not ANOTHER context's, which
   * would be a component talking to a foreign vendor client with the owning
   * context's application layer bypassed.
   */
  presentation: [],
  /** Not a domain layer — see "`src/lib/` — ONE rule" above. */
  lib: [
    { test: (s) => /^@\/(components|app)\//.test(s), why: 'lib may not depend on presentation' },
  ],
};

const LAYERS = Object.keys(FORBIDDEN);

/**
 * The one rule that depends on WHERE the file is, not just which layer it is in.
 *
 * `@/domains/a/presentation/x.ts` importing `@/domains/a/infrastructure/y.ts` is
 * the composition root and correct. Importing `@/domains/b/infrastructure/y.ts`
 * is a component reaching around context b's application layer to talk to its
 * vendor client, which is how a second, undocumented integration path appears.
 */
function crossContextInfrastructure(context, specifier) {
  const match = /^@\/domains\/([^/]+)\/infrastructure\//.exec(specifier);
  return match && match[1] !== context
    ? `may not depend on the ${match[1]} context's infrastructure — go through its application layer`
    : null;
}

/** Every `from '…'` specifier in a RUNTIME import (i.e. not `import type`). */
function runtimeImports(text) {
  const specifiers = [];
  const pattern = /(?:^|\n)\s*(?:import|export)\s+([^;]*?)\bfrom\s+['"]([^'"]+)['"]/g;
  for (const match of text.matchAll(pattern)) {
    const clause = match[1] ?? '';
    // `import type { X } from` and `export type { X } from` are erased.
    if (/^\s*type\b/.test(clause)) continue;
    specifiers.push({ specifier: match[2], clause });
  }
  return specifiers;
}

/** The layer a file belongs to: `domains/<context>/<layer>/…`, or `lib` for `lib/…`. */
function layerOf(relPath) {
  if (relPath.startsWith('lib/')) return 'lib';
  const match = relPath.match(/^domains\/[^/]+\/([^/]+)\//);
  return match && LAYERS.includes(match[1]) ? match[1] : null;
}

/** The bounded context a file belongs to — `domains/<context>/…`. */
function contextOf(relPath) {
  return relPath.match(/^domains\/([^/]+)\//)?.[1] ?? null;
}


const accepts = file => /^frontend\/src\/(?:domains|lib)\/.+\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file);
const rule = sourceRule('check:frontend-layering', ['frontend/src'], accepts, (file, text, report) => {
  const relPath = file.slice('frontend/src/'.length);
  const layer = layerOf(relPath);
  if (!layer) return;
  const context = contextOf(relPath);
  for (const { specifier } of runtimeImports(text)) {
    const reason = FORBIDDEN[layer].find(r => r.test(specifier))?.why ?? (context && crossContextInfrastructure(context, specifier));
    if (reason) report(text.slice(0, text.indexOf(specifier)).split('\n').length, reason + ' (' + specifier + ')', relPath);
  }
});

export const layeringRule = { ...rule, ratchet: {
  name: 'check-layering', baseline: 'frontend/scripts/.layering-baseline.txt', decisions: {}, strict: true,
  unit: 'files', header: 'Frontend domain boundary violations.', fixHint: 'Move this dependency to the appropriate layer.',
} };
